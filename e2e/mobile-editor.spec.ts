import { expect, test } from "./fixtures/test";
import { expectAutosaveSaved } from "./fixtures/editor";
import { createSolidPng } from "./fixtures/image";

/**
 * 감사 보고서 시나리오 10 — 모바일 환경 편집.
 *
 * 모바일 편집기는 데스크톱과 다른 레이아웃(`MobileEditActionBar` + `MobileEditSheet`)을 쓴다.
 * 같은 스펙을 뷰포트만 바꿔 돌리면 선택자가 어긋나므로 별도 프로젝트로 분리했다.
 * 여기서는 좁은 화면에서 편집 진입과 시트 조작이 가능한지까지만 본다. 상세 편집 흐름은
 * 데스크톱 스펙이 담당한다.
 */
test.describe("모바일 편집기", () => {
  test("접힌 시트에서만 문서가 움직이고 프리뷰는 제자리에 남는다", async ({ page }) => {
    await page.goto("/edit");
    const preview = page.locator("[data-editor-preview-area]");
    await expect(preview).toBeVisible();
    // 진입 애니메이션이 끝난 뒤 스크롤 전후의 좌표를 비교한다.
    await preview.evaluate(async (element) => {
      await Promise.all(element.closest("[data-editor-entry]")!.getAnimations({ subtree: true })
        .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)));
    });
    const top = (await preview.boundingBox())!.y;
    await page.evaluate(() => window.scrollTo(0, 100));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(100);
    expect((await preview.boundingBox())!.y).toBeCloseTo(top, 0);
    await page.getByRole("button", { name: "편집 패널 펼치기" }).click();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await page.setViewportSize({ width: 740, height: 390 });
    await page.evaluate(() => window.scrollTo(0, 100));
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.getByRole("button", { name: "편집 패널 접기" }).click();
    await page.evaluate(() => window.scrollTo(0, 100));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(100);
  });

  test("비로그인 사용자에게 AI 입력을 보여주고 요청 시 로그인을 안내한다", async ({ page }) => {
    let jobs = 0;
    await page.route("**/api/ai/jobs", async (route) => { jobs += 1; await route.abort(); });
    await page.goto("/template?tab=ai");
    const input = page.getByRole("textbox", { name: "테마 컨셉" });
    await expect(input).toBeVisible();
    await input.fill("따뜻한 고양이 테마");
    await page.getByRole("button", { name: "AI로 테마 만들기" }).click();
    await expect(page.getByRole("dialog", { name: "로그인이 필요해요" })).toBeVisible();
    expect(jobs).toBe(0);
    await page.getByRole("button", { name: "취소" }).click();
    await expect(input).toHaveValue("따뜻한 고양이 테마");
    await page.getByRole("button", { name: "AI로 테마 만들기" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "로그인" }).click();
    await expect(page).toHaveURL(/\/login\?returnTo=%2Ftemplate/);
  });
  test("AI 패널을 접으면 섹션 레일이 보이고, 고른 섹션의 편집으로 이어진다", async ({ page }) => {
    test.skip(process.env.NEXT_PUBLIC_AI_SETTINGS_ENABLED?.trim() !== "1" || process.env.NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED?.trim() !== "1", "AI 진입을 켠 빌드에서만 실행한다.");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/edit");
    const ai = page.getByRole("button", { name: "AI 열기" }).first();
    await expect(ai.locator("svg.lucide-sparkles")).toBeVisible();
    expect(await ai.evaluate((element: HTMLElement) => Math.min(element.offsetWidth, element.offsetHeight))).toBeGreaterThanOrEqual(44);
    await ai.click();
    const rail = page.getByRole("navigation", { name: "화면 선택" });
    await expect(rail).toHaveCount(0);
    await page.getByRole("button", { name: "편집 패널 접기" }).click();
    const chatroom = rail.getByRole("button", { name: "채팅방", exact: true });
    await expect(chatroom).toBeVisible();
    await expect.poll(async () => { const box = (await chatroom.boundingBox())!; return box.y + box.height; }).toBeLessThanOrEqual(844 - 12);
    if (process.env.PHONE_TRANSITION_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.PHONE_TRANSITION_SCREENSHOT_DIR}/mobile-ai-collapsed.png` });
    // 끌어올리는 동안에는 레일 대신 이어질 AI 패널이 보이고, 도로 내리면 레일이 돌아온다.
    const grip = page.getByRole("button", { name: "편집 패널 펼치기" });
    await grip.hover(); // 시트가 멈출 때까지 기다린다.
    const handle = (await grip.boundingBox())!;
    await page.mouse.down();
    await page.mouse.move(handle.x + handle.width / 2, handle.y - 200, { steps: 5 });
    await expect(rail).toHaveCount(0);
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2, { steps: 5 });
    await page.mouse.up();
    await chatroom.click();
    await expect(chatroom).toHaveAttribute("aria-current", "page");
    await page.getByRole("button", { name: "편집 패널 펼치기" }).click();
    await expect(rail).toBeVisible();
    await expect(page.getByRole("button", { name: "말풍선", exact: true })).toBeVisible();
  });
  test("AI 생성 대기 중에 요청 말풍선과 상태 박스가 떨어져 있고, 폰 그림자가 시트 위에서 잘리지 않는다", async ({ page }) => {
    test.skip(process.env.NEXT_PUBLIC_AI_SETTINGS_ENABLED?.trim() !== "1" || process.env.NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED?.trim() !== "1", "AI 진입을 켠 빌드에서만 실행한다.");
    await page.route("**/api/session", (route) => route.fulfill({ json: { user: { id: "admin-e2e", email: "admin@example.test" }, isAdmin: true } }));
    await page.route("**/api/ai/config**", (route) => route.fulfill({ json: { canRevise: true, engineConfigured: true, engineHost: null, billing: null } }));
    await page.route("**/api/ai/consent", (route) => route.fulfill({ json: { consented: true, version: "e2e" } }));
    await page.route("**/api/ai/jobs", (route) => route.fulfill({ json: { jobId: "job-e2e", created: true } }));
    await page.route("**/api/ai/jobs/job-e2e**", (route) => route.fulfill({ json: { id: "job-e2e", status: "queued", done: false, steps: [], issues: [] } }));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/edit");
    await page.getByRole("button", { name: "AI 열기" }).first().click();
    await page.getByRole("textbox", { name: "테마 컨셉" }).fill("삐뚤빼뚤한 손그림 일러스트 느낌의 강아지 테마");
    await page.getByRole("button", { name: "생성 요청" }).click();
    const progress = page.getByRole("region", { name: "생성 진행 상태" });
    await expect(progress).toBeVisible();
    // 시트가 움직이는 중이라 위치는 한 번에 읽는다.
    const gaps = await page.locator(".tt-ai-drawer-mobile").evaluate((drawer) => {
      const box = (selector: string) => drawer.querySelector(selector)!.getBoundingClientRect();
      const [pinned, bubble, progress] = [box(":scope > [role=status]"), box(".tt-ai-request-bubble"), box(".tt-ai-agent")];
      return [bubble.top - pinned.bottom, progress.top - bubble.bottom];
    });
    expect(Math.min(...gaps)).toBeGreaterThan(11);
    // 폰 아래 끝은 미리보기 상자의 끝과 같다. 그 사이의 어떤 상자도 그림자를 자르면 안 된다.
    const clipping = await page.locator("[data-preview-frame]:visible").evaluate((frame) => {
      const found: string[] = [];
      for (let node = frame.parentElement; node && !node.hasAttribute("data-editor-preview-area"); node = node.parentElement) {
        if (getComputedStyle(node).overflowY !== "visible") found.push(node.className);
      }
      return found;
    });
    expect(clipping).toEqual([]);
    if (process.env.PHONE_TRANSITION_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.PHONE_TRANSITION_SCREENSHOT_DIR}/mobile-ai-waiting.png` });
  });
  test("full 시트에서 한 번에 프리뷰로 돌아간다", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/edit");
    const handle = page.getByRole("button", { name: "편집 패널 펼치기" });
    await expect(handle).toBeVisible();
    const box = await handle.boundingBox();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await page.mouse.move(box!.x + box!.width / 2, 140, { steps: 15 });
    await page.mouse.up();
    await expect(page.getByRole("button", { name: "프리뷰 보기", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "편집 패널 접기" }).click();
    await expect(page.getByRole("button", { name: "편집 패널 펼치기" })).toBeVisible();
  });
  test("합성 레시피를 다시 편집하지 않고 새 말풍선으로 시작한다", async ({ page }) => {
    await page.goto("/edit");
    await expect(page.getByRole("button", { name: "편집 종료" })).toBeVisible();
    await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open("kakaotalk-theme-maker");
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const spec = { version: 1, familyId: "engine-test", presetVersion: "bubble-builder-v1", side: "me", createdAt: 1, updatedAt: 1,
        design: { side: "me", preset: "rounded", radius: 20, fill: "#ffffff", borderColor: "#000000", borderWidth: 1, textColor: "#000000", syncTextColorOnApply: true, decorations: [], variants: { first: { canvasWidth: 200 } } } };
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("user-templates", "readwrite");
        tx.objectStore("user-templates").put({ id: "engine-test", name: "합성 테스트", templateId: "basic", platform: "android", createdAt: 1, updatedAt: 1, colors: {}, uploads: {}, candidateSelections: {}, bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {} }, bubbleDesigns: { bubble_me_1: spec }, bubbleDecorationSources: {} });
        tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
      });
      db.close();
      localStorage.setItem("kakaotalk-theme-maker:editor-session:user:v1", JSON.stringify({ templateId: "basic", platform: "android", userTemplateId: "engine-test", editMode: "user" }));
    });
    await page.goto("/edit");
    await expect(page.getByRole("button", { name: "편집 종료" })).toBeVisible();
    await page.getByRole("button", { name: "편집 패널 펼치기" }).click();
    await page.getByRole("button", { name: "채팅방", exact: true }).click();
    await page.getByRole("button", { name: "말풍선", exact: true }).click();
    // 미리 묻지 않고 빌더를 연다. 적용하면 교체된다는 사실만 알리고, 적용하지 않으면 기존 말풍선이 남는다.
    await page.getByRole("button", { name: "나만의 말풍선 만들기" }).click();
    await expect(page.getByRole("heading", { name: "나만의 말풍선 만들기" })).toBeVisible();
    await expect(page.getByText("적용하면 지금 말풍선을 교체해요").first()).toBeVisible();
    await page.getByRole("button", { name: "닫기", exact: true }).click();
    await expect(page.getByRole("heading", { name: "나만의 말풍선 만들기" })).toBeHidden();

    // 저장본(`user-templates`)은 편집과 무관하게 그대로라 근거가 되지 않는다. 자동 맞춤이 덮지 않는 색을 하나 바꿔 자동 저장된 현재 초안을 읽는다.
    await page.evaluate(() => (window as unknown as { __editorDebug: { setColorByRole: (role: string, value: string) => boolean } }).__editorDebug.setColorByRole("chat_send_button_color", "#123456"));
    const readDraft = () => page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open("kakaotalk-theme-maker"); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
      const record = await new Promise<{ draft: { colors: Record<string, string>; uploads: Record<string, unknown[]>; bubbleDesigns: Record<string, { familyId: string }> } } | undefined>((resolve, reject) => { const r = db.transaction("editor-autosave-drafts").objectStore("editor-autosave-drafts").get("editor-autosave:user"); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
      db.close();
      if (!record) return null;
      const { colors, uploads, bubbleDesigns } = record.draft;
      return { edited: Object.values(colors).includes("#123456"), uploads: Object.values(uploads).flat().length, designs: Object.values(bubbleDesigns).map((design) => design.familyId) };
    });
    await expect.poll(readDraft, { timeout: 20_000 }).toEqual({ edited: true, uploads: 0, designs: ["engine-test"] });
  });
  for (const width of [320, 412]) {
    test(`${width}px 색상 팝오버가 화면 안에 열리고 Escape로 닫힌다`, async ({ page }) => {
      await page.setViewportSize({ width, height: 740 });
      await page.goto("/edit");
      await page.getByRole("button", { name: "편집 패널 펼치기" }).click();
      await page.getByRole("button", { name: "색상", exact: true }).click();
      const trigger = page.getByRole("button", { name: /색상 선택 열기/ }).first();
      await trigger.click();
      const picker = page.getByRole("dialog", { name: /색상 선택/ });
      await expect(picker).toBeVisible();
      await expect(picker).toHaveAttribute("aria-modal", "false");
      const bounds = await picker.boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
      await page.keyboard.press("Escape");
      await expect(picker).toBeHidden();
      await expect(trigger).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("button", { name: "편집 패널 펼치기" })).toBeVisible();
    });
  }

  for (const [width, height] of [[390, 844], [360, 800], [390, 667]]) {
  test(`${width}x${height} 접힌 시트가 탭을 자르지 않는다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/edit");
    const tab = page.getByRole("button", { name: "친구·메인", exact: true });
    await expect(tab).toBeVisible();
    const bounds = await tab.boundingBox();
    expect(bounds!.height).toBeGreaterThanOrEqual(52);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(height - 12);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  }

  test("좁은 화면에서 편집기가 열리고 핵심 동작이 가려지지 않는다", async ({ page }) => {
    await page.goto("/edit");

    await expect(page.getByRole("button", { name: "편집 종료" })).toBeVisible();
    await page.getByRole("button", { name: "편집 메뉴" }).click();
    await expect(page.getByRole("button", { name: "내 템플릿으로 저장", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "다운로드", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");

    // 편집 시트는 섹션 선택 상태로 접혀 시작한다.
    await expect(page.getByRole("button", { name: "친구·메인", exact: true })).toBeVisible();
  });

  test.describe("플랫폼 토글(토글·읽기 플래그를 켠 빌드)", () => {
    test.skip(
      process.env.NEXT_PUBLIC_PLATFORM_TOGGLE_ENABLED?.trim() !== "1" || process.env.NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED?.trim() !== "1",
      "NEXT_PUBLIC_PLATFORM_TOGGLE_ENABLED=1, NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED=1 빌드에서만 실행한다.",
    );

    test("관리자 세션은 헤더 토글로 전환하고, 시트를 올려도 토글을 유지한다", async ({ page }) => {
      await page.route("**/api/session", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ user: { email: "admin@example.test" }, isAdmin: true }) }));
      await page.goto("/edit");
      await page.getByRole("button", { name: "편집 메뉴" }).click();
      const toggle = page.getByRole("group", { name: "편집 플랫폼" });
      const ios = toggle.getByRole("button", { name: "iOS" });
      const android = toggle.getByRole("button", { name: "Android" });
      await expect(android).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator('[data-preview-frame="android"]:visible')).toHaveCount(1);
      await ios.click();
      await expect(ios).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator('[data-preview-frame="ios"]:visible')).toHaveCount(1);
      await expectAutosaveSaved(page);

      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "편집 패널 펼치기" }).click();
      await page.getByRole("button", { name: "편집 메뉴" }).click();
      await expect(toggle).toBeVisible();

      await page.reload();
      await page.getByRole("button", { name: "편집 메뉴" }).click();
      await expect(page.getByRole("group", { name: "편집 플랫폼" }).getByRole("button", { name: "iOS" })).toHaveAttribute("aria-pressed", "true");
    });

    test("비로그인 사용자도 플랫폼 토글을 사용한다", async ({ page }) => {
      await page.goto("/edit");
      await expect(page.getByRole("button", { name: "편집 종료" })).toBeVisible();
      await page.getByRole("button", { name: "편집 메뉴" }).click();
      await expect(page.getByRole("group", { name: "편집 플랫폼" })).toBeVisible();
      await expect(page.locator('[data-preview-frame="android"]:visible')).toHaveCount(1);
    });
  });

  test("편집 시트를 펼쳐 슬롯 이미지를 올릴 수 있다", async ({ page }) => {
    await page.goto("/edit");
    await expect(page.getByRole("button", { name: "편집 종료" })).toBeVisible();

    await page.getByRole("button", { name: "편집 패널 펼치기" }).click();
    await expect(page.getByRole("button", { name: "배경", exact: true })).toBeVisible();

    // 모바일 패널은 색상/이미지를 탭으로 나눈다. 업로드 입력은 이미지 쪽에만 있다.
    await page.getByRole("button", { name: "이미지", exact: true }).click();
    await expect(page.locator('input[type="file"]')).toHaveCount(1);

    await page.locator('input[type="file"]').setInputFiles({
      name: "e2e-mobile.png",
      mimeType: "image/png",
      buffer: createSolidPng(16, 16, [90, 200, 140]),
    });

    // 모바일 패널은 파일명을 노출하지 않는다. 선택된 업로드는 지울 수 없으므로 삭제 버튼 없이 선택 상태만 보인다.
    await expect(page.getByRole("button", { name: "업로드 이미지", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "업로드 이미지 삭제" })).toHaveCount(0);
    await expectAutosaveSaved(page);
  });

  test("말풍선 빌더는 미리보기와 편집 패널을 분리하고 컴팩트한 보기 조절을 제공한다", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto("/edit");
    await expect(page.getByRole("button", { name: "편집 종료" })).toBeVisible();

    await page.getByRole("button", { name: "편집 패널 펼치기" }).click();
    await page.getByRole("button", { name: "채팅방", exact: true }).click();
    await page.getByRole("button", { name: "말풍선", exact: true }).click();
    await page.getByRole("button", { name: "나만의 말풍선 만들기" }).click();

    await expect(page.getByRole("heading", { name: "나만의 말풍선 만들기" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "꾸미기" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText("말풍선 글자색")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "확대" })).toBeVisible();
    await expect(page.getByRole("button", { name: "축소" })).toBeVisible();
    const fitButton = page.getByRole("button", { name: "화면에 맞추기" });
    await expect(fitButton).toBeVisible();
    await expect(fitButton).toBeEnabled();
    await expect(page.getByRole("button", { name: /설정 영역 (넓히기|줄이기)/ })).toHaveCount(0);

    const preview = page.getByTestId("bubble-builder-preview-region");
    const controls = page.getByTestId("bubble-builder-controls-scroll");
    await expect(preview).toBeVisible();
    await expect(controls).toBeVisible();
    await expect(controls).toHaveCSS("overflow-y", "auto");

    const layout = await page.evaluate(() => {
      const previewElement = document.querySelector<HTMLElement>('[data-testid="bubble-builder-preview-region"]');
      const controlsElement = document.querySelector<HTMLElement>('[data-testid="bubble-builder-controls-scroll"]');
      if (!previewElement || !controlsElement) return null;
      const previewRect = previewElement.getBoundingClientRect();
      const controlsRect = controlsElement.getBoundingClientRect();
      const previewViewportRect = document.querySelector<HTMLElement>('[data-testid="bubble-builder-preview-viewport"]')?.getBoundingClientRect();
      return {
        previewBottom: previewRect.bottom,
        controlsTop: controlsRect.top,
        controlsBottom: controlsRect.bottom,
        viewportHeight: window.innerHeight,
        documentWidth: document.documentElement.scrollWidth,
        viewportWidth: document.documentElement.clientWidth,
        previewViewportWidth: previewViewportRect?.width ?? 0,
        previewViewportHeight: previewViewportRect?.height ?? 0,
      };
    });
    expect(layout).not.toBeNull();
    expect(layout!.previewBottom).toBeLessThanOrEqual(layout!.controlsTop);
    expect(layout!.controlsBottom).toBeLessThanOrEqual(layout!.viewportHeight + 1);
    expect(layout!.documentWidth).toBeLessThanOrEqual(layout!.viewportWidth + 1);
    expect(Math.abs(layout!.previewViewportWidth - layout!.previewViewportHeight)).toBeLessThanOrEqual(8);

    const leftHandle = page.getByRole("button", { name: "프레임 크기 조절 (왼쪽)" });
    const rightHandle = page.getByRole("button", { name: "프레임 크기 조절 (오른쪽)" });
    const beforeLeft = await leftHandle.boundingBox();
    const beforeRight = await rightHandle.boundingBox();
    expect(beforeLeft).not.toBeNull();
    expect(beforeRight).not.toBeNull();

    await fitButton.click();
    await expect(fitButton).toBeDisabled();
    const afterLeft = await leftHandle.boundingBox();
    const afterRight = await rightHandle.boundingBox();
    expect(afterLeft).not.toBeNull();
    expect(afterRight).not.toBeNull();
    expect(afterRight!.x - afterLeft!.x).toBeGreaterThan((beforeRight!.x - beforeLeft!.x) * 1.1);

    // 오른쪽 손잡이를 안쪽으로 끌면 오른쪽 경계만 움직이고 반대편인 왼쪽 경계는 고정돼야 한다.
    const rightCenter = { x: afterRight!.x + afterRight!.width / 2, y: afterRight!.y + afterRight!.height / 2 };
    await page.mouse.move(rightCenter.x, rightCenter.y);
    await page.mouse.down();
    await page.mouse.move(rightCenter.x - 28, rightCenter.y, { steps: 4 });
    await page.mouse.up();

    const resizedLeft = await leftHandle.boundingBox();
    const resizedRight = await rightHandle.boundingBox();
    expect(resizedLeft).not.toBeNull();
    expect(resizedRight).not.toBeNull();
    expect(Math.abs(resizedLeft!.x - afterLeft!.x)).toBeLessThanOrEqual(2);
    expect(resizedRight!.x).toBeLessThan(afterRight!.x - 20);

    // 마우스로 빈 편집 영역을 끌어도 프레임 전체는 이동하지 않는다.
    const previewViewport = page.getByTestId("bubble-builder-preview-viewport");
    const previewBox = await previewViewport.boundingBox();
    expect(previewBox).not.toBeNull();
    const frameBeforeBlankDrag = await leftHandle.boundingBox();
    await page.mouse.move(previewBox!.x + 42, previewBox!.y + 42);
    await page.mouse.down();
    await page.mouse.move(previewBox!.x + 72, previewBox!.y + 62, { steps: 4 });
    await page.mouse.up();
    const frameAfterBlankDrag = await leftHandle.boundingBox();
    expect(frameBeforeBlankDrag).not.toBeNull();
    expect(frameAfterBlankDrag).not.toBeNull();
    expect(Math.abs(frameAfterBlankDrag!.x - frameBeforeBlankDrag!.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(frameAfterBlankDrag!.y - frameBeforeBlankDrag!.y)).toBeLessThanOrEqual(1);

    for (const buttonName of ["적용하기", "축소", "확대", "화면에 맞추기"]) {
      const button = page.getByRole("button", { name: buttonName });
      const box = await button.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(layout!.viewportWidth);
    }
  });

  test("랜딩이 320~412px에서 가로 스크롤 없이 CTA를 온전히 보여준다", async ({ page }) => {
    // UX-010: 기기별 최소 폭에서 문서 폭·CTA 경계를 함께 확인한다.
    for (const viewport of [320, 360, 390, 412]) {
      await page.setViewportSize({ width: viewport, height: 844 });
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);

      const cta = page.getByRole("link", { name: /무료로 시작하기/ }).first();
      const box = await cta.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(viewport);
    }
  });

  test("랜딩은 제목·시작 버튼·테마 예시를 첫 화면에 바로 보여 준다", async ({ page }) => {
    await page.goto("/");
    // 오프닝 장식은 데스크톱에서만 덮는다.
    const opening = page.getByTestId("hero-opening");
    await expect(opening).toHaveCount(1);
    await expect(opening).toBeHidden();
    const title = page.getByRole("heading", { level: 1 });
    await expect(title).toBeVisible();

    const mockup = page.getByTestId("hero-mockup");
    const cta = page.getByRole("link", { name: /무료로 시작하기/ }).first();
    await expect(cta).toBeVisible();
    await expect(mockup).toBeVisible();
    await page.waitForFunction(() => {
      const image = document.querySelector('[data-testid="hero-mockup"]');
      return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0;
    });

    const [titleBox, mockupBox, ctaBox] = await Promise.all([
      title.boundingBox(),
      mockup.boundingBox(),
      cta.boundingBox(),
    ]);
    expect(titleBox).not.toBeNull();
    expect(mockupBox).not.toBeNull();
    expect(ctaBox).not.toBeNull();
    expect(mockupBox!.y).toBeGreaterThan(titleBox!.y);
    // The primary action now precedes the mockup so short in-app viewports can reach it.
    expect(ctaBox!.y).toBeGreaterThan(titleBox!.y);
    expect(ctaBox!.y + ctaBox!.height).toBeLessThanOrEqual(mockupBox!.y);
    expect(ctaBox!.y + ctaBox!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  });

  test("모션 감소 설정에서는 랜딩 최종 상태를 바로 보여 준다", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");

    await expect(page.getByTestId("hero-opening")).toBeHidden();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByTestId("hero-mockup")).toBeVisible();
    await expect(page.getByRole("link", { name: /무료로 시작하기/ }).first()).toBeVisible();
  });
});
