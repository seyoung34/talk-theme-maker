import { describe, expect, it } from "vitest";
import fixture from "@/lib/theme/engineResult/fixtures/fake-provider-result.json";
import { engineManifestLimits, listBubbleMaterialPaths, listSlotAssetPaths, parseEngineResultManifest, themeExpectedEngineSlots } from "@/lib/theme/engineResult/manifest";

// 픽스처: factory-v2의 가짜 이미지 제공자로 끝낸 작업이 `GET /api/engine/jobs/:id/manifest`로 내주는 매니페스트
// (factory-v2 PR #1, `integration/step-0-1-result-contract` 0eba4c8). 슬롯 id는 이 저장소의 `lib/theme/manifest`와 같은 이름이다.
// 테스트가 JSON을 일부러 망가뜨리므로 느슨한 타입을 쓴다.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = Record<string, any>;
const sample = () => structuredClone(fixture) as unknown as Loose;

/** 지금 앱의 슬롯 목록으로 만든 결과. 픽스처는 섹션 제목 슬롯이 생기기 전 형태로 둔다. */
function withIosSectionTitle(value: Loose) {
  const android = value.slots.android.find((slot: { role: string }) => slot.role === "main_section_title_color");
  value.slots.ios.push({ ...android, slotId: "ios-main-section-title-color", platform: "ios" });
  return value;
}

function issuesOf(value: unknown, expected = themeExpectedEngineSlots()) {
  const result = parseEngineResultManifest(value, expected);
  return result.ok ? [] : result.issues;
}

describe("parseEngineResultManifest", () => {
  it("accepts optional background candidates and checks their asset references", () => {
    const value = sample();
    const asset = value.assets.find((entry: { kind: string }) => entry.kind === "background");
    value.plan.backgroundDefault = "background-1";
    value.backgroundCandidates = [
      { id: "background-1", source: "code", status: "ready", assetPath: asset.path },
      { id: "background-2", source: "ai", status: "failed", mode: "dark" },
    ];
    const parsed = parseEngineResultManifest(value);
    expect(parsed.ok && parsed.manifest.backgroundCandidates).toEqual(value.backgroundCandidates);
    expect(parsed.ok && parsed.manifest.plan.backgroundDefault).toBe("background-1");
    value.backgroundCandidates[0].assetPath = "../escape.png";
    expect(issuesOf(value).join()).toContain("assetPath");
    value.backgroundCandidates[0].assetPath = "missing.png";
    expect(issuesOf(value).join()).toContain("assets에 없는 경로");
  });
  it("accepts a manifest the engine produced for the real app slot list", () => {
    const result = parseEngineResultManifest(sample());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.manifest.slots.ios).toHaveLength(79);
    expect(result.manifest.slots.android).toHaveLength(89);
    expect(result.manifest.bubbles.mode).toBe("separated");
  });

  it("returns a copy without keys the contract does not know", () => {
    const value = sample();
    value.extra = "x";
    value.plan.operatorNote = "비공개";
    value.bubbles.adjust = { bodyWidth: 100, decorationImage: { name: "a", dataUrl: "data:image/png;base64,AAAA" } };
    value.slots.ios[0].secret = 1;
    const result = parseEngineResultManifest(value);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.manifest).not.toHaveProperty("extra");
    expect(result.manifest.plan).not.toHaveProperty("operatorNote");
    expect(result.manifest.bubbles.adjust).toEqual({ bodyWidth: 100 });
    expect(result.manifest.slots.ios[0]).not.toHaveProperty("secret");
  });

  it("rejects values that are not a manifest or another version", () => {
    for (const bad of [null, "x", 3, [], {}]) expect(issuesOf(bad).length).toBeGreaterThan(0);
    const v2 = sample(); v2.version = 2;
    expect(issuesOf(v2).join()).toContain("version");
  });

  describe("slot list of the app manifest", () => {
    it("rejects an arbitrary slot id", () => {
      const value = sample(); value.slots.ios[0].slotId = "made-up-slot";
      expect(issuesOf(value).join("\n")).toContain("ios에 없는 슬롯 id: made-up-slot");
    });

    it("rejects an id of the other platform, a different role and a different kind", () => {
      const other = sample(); other.slots.ios[0].slotId = other.slots.android[0].slotId;
      expect(issuesOf(other).join("\n")).toContain("ios에 없는 슬롯 id");
      const role = sample(); role.slots.ios[0].role = "profile_image_2";
      expect(issuesOf(role).join("\n")).toContain("역할은");
      const color = sample(); const index = color.slots.ios.findIndex((slot: { status: string }) => slot.status === "color");
      color.slots.ios[index] = { ...color.slots.ios[index], status: "app-default", kind: "image" };
      expect(issuesOf(color).join("\n")).toContain("종류는 color이어야");
    });

    it("fills a missing colour slot with the app default on both platforms", () => {
      const value = sample();
      for (const platform of ["ios", "android"]) value.slots[platform] = value.slots[platform].filter((slot: { status: string }) => slot.status !== "color");
      const result = parseEngineResultManifest(value);
      if (!result.ok) throw new Error(result.issues.join("\n"));
      for (const platform of ["ios", "android"] as const) {
        expect(result.manifest.slots[platform]).toHaveLength(fixture.slots[platform].length);
        const filled = result.manifest.slots[platform].find((slot) => slot.role === "chat_background_color");
        expect(filled).toMatchObject({ slotId: `${platform}-chat-background-color`, platform, kind: "color", status: "app-default" });
      }
      // 서버가 정리한 매니페스트를 브라우저가 다시 읽어도 같다.
      expect(parseEngineResultManifest(structuredClone(result.manifest))).toEqual(result);
    });

    it("rejects a missing image slot", () => {
      const value = sample();
      const index = value.slots.ios.findIndex((slot: { kind: string }) => slot.kind === "image");
      expect(index).toBeGreaterThanOrEqual(0);
      value.slots.ios.splice(index, 1);
      expect(issuesOf(value).join("\n")).toContain("빠진 ios 슬롯 1개");
    });

    it("accepts results made before the iOS section title slot existed, and results that have it", () => {
      const older = sample();
      expect(older.slots.ios.some((slot: { slotId: string }) => slot.slotId === "ios-main-section-title-color")).toBe(false);
      expect(issuesOf(older)).toEqual([]);

      const newer = withIosSectionTitle(sample());
      const result = parseEngineResultManifest(newer);
      expect(result.ok && result.manifest.slots.ios).toHaveLength(80);
    });

    it("still rejects an unknown id in an older result", () => {
      const unknown = sample();
      unknown.slots.ios.push({ ...withIosSectionTitle(sample()).slots.ios.at(-1), slotId: "ios-main-section-title-colour" });
      expect(issuesOf(unknown).join("\n")).toContain("ios에 없는 슬롯 id: ios-main-section-title-colour");
    });

    it("rejects a slot listed under the other platform", () => {
      const value = sample(); value.slots.android.push({ ...value.slots.ios[0] });
      expect(issuesOf(value).join("\n")).toContain("다른 플랫폼");
    });
  });

  describe("four bubbles as material", () => {
    it("needs each of the four roles exactly once on each platform", () => {
      const missing = sample();
      missing.slots.android = missing.slots.android.filter((slot: { role: string }) => slot.role !== "bubble_you_2");
      expect(issuesOf(missing).join("\n")).toContain("android에는 말풍선 4종");
      const twice = sample();
      const bubble = twice.slots.android.find((slot: { role: string }) => slot.role === "bubble_me_1");
      twice.slots.android.push({ ...bubble, slotId: "android-again" });
      expect(issuesOf(twice).join("\n")).toContain("android에는 말풍선 4종");
    });

    it("refuses a bubble slot that is delivered as a file or has the wrong bubble role", () => {
      const asFile = sample();
      const index = asFile.slots.ios.findIndex((slot: { role: string }) => slot.role === "bubble_me_1");
      asFile.slots.ios[index] = { ...asFile.slots.ios[index], status: "app-default", fileName: undefined, bubbleRole: undefined };
      expect(issuesOf(asFile).join("\n")).toContain("bubble-material이어야");
      const wrong = sample();
      wrong.slots.ios[index].bubbleRole = "bubble_you_2";
      expect(issuesOf(wrong).join("\n")).toContain("역할이 맞지 않습니다");
    });
  });

  describe("references and shapes", () => {
    it("rejects a path the assets do not list, a duplicate asset and a duplicate slot id", () => {
      const slotOrphan = sample();
      const kit = slotOrphan.slots.ios.find((slot: { status: string }) => slot.status === "kit");
      kit.assetPath = "kit/kit-9/other.png";
      expect(issuesOf(slotOrphan).join("\n")).toContain("assets에 없는 경로");
      const bubbleOrphan = sample(); bubbleOrphan.bubbles.characterPath = "processed/none.png";
      expect(issuesOf(bubbleOrphan).join("\n")).toContain("bubbles.characterPath");
      const twice = sample(); twice.assets.push({ ...twice.assets[0] });
      expect(issuesOf(twice).join("\n")).toContain("중복된 에셋 경로");
      const sameId = sample(); sameId.slots.ios.push({ ...sameId.slots.ios[0] });
      expect(issuesOf(sameId).join("\n")).toContain("중복된 슬롯 id");
    });

    it("rejects unsafe paths, file names, hashes and colors", () => {
      for (const path of ["", "/abs.png", "../x.png", "a/../x.png", "a//b.png", "a\\b.png", "C:/x.png", "a/./b.png"]) {
        const value = sample(); value.assets[0].path = path;
        expect(issuesOf(value).length, path).toBeGreaterThan(0);
      }
      const name = sample(); name.slots.ios.find((slot: { status: string }) => slot.status === "kit").fileName = "../x.png";
      expect(issuesOf(name).join("\n")).toContain("파일 이름");
      const hash = sample(); hash.assets[0].sha256 = "ABC";
      expect(issuesOf(hash).join("\n")).toContain("sha-256");
      const hex = sample(); hex.slots.ios.find((slot: { status: string }) => slot.status === "color").hex = "pink";
      expect(issuesOf(hex).join("\n")).toContain("#rrggbb");
      const alpha = sample(); alpha.slots.ios.find((slot: { status: string }) => slot.status === "color").alpha = 2;
      expect(issuesOf(alpha).join("\n")).toContain("0..1");
    });

    it("needs a size for a png and a png behind an image slot", () => {
      const noSize = sample(); delete noSize.assets[0].width;
      expect(issuesOf(noSize).join("\n")).toContain("width와 height");
      const json = sample();
      const asset = json.assets.find((item: { path: string }) => item.path === json.slots.ios.find((slot: { status: string }) => slot.status === "kit").assetPath);
      asset.mediaType = "application/json"; delete asset.width; delete asset.height;
      expect(issuesOf(json).join("\n")).toContain("png여야");
    });

    it("needs a character for separated bubbles and the artwork for integrated ones", () => {
      const separated = sample(); delete separated.bubbles.characterPath;
      expect(issuesOf(separated).join("\n")).toContain("캐릭터 이미지");
      const integrated = sample(); integrated.bubbles.mode = "integrated"; integrated.plan.generationMode = "integrated";
      expect(issuesOf(integrated).join("\n")).toContain("일체형 그림");

      const roles = ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"];
      const withArt = sample();
      withArt.bubbles.mode = "integrated";
      withArt.assets.push({ path: "processed/integrated-1.png", kind: "integrated", mediaType: "image/png", bytes: 3, sha256: "a".repeat(64), width: 2, height: 2 });
      const bubbles = roles.map((role) => {
        withArt.assets.push({ path: `r/${role}.png`, kind: "integrated", mediaType: "image/png", bytes: 3, sha256: "b".repeat(64), width: 2, height: 2 });
        withArt.assets.push({ path: `r/${role}.json`, kind: "integrated", mediaType: "application/json", bytes: 3, sha256: "c".repeat(64) });
        return { role, path: `r/${role}.png`, geometryPath: `r/${role}.json` };
      });
      withArt.bubbles.integrated = { assetPath: "processed/integrated-1.png", bubbles };
      const ok = parseEngineResultManifest(withArt);
      expect(ok.ok).toBe(true);
      if (ok.ok) expect(listBubbleMaterialPaths(ok.manifest)).toContain("r/bubble_you_2.json");
      withArt.bubbles.integrated.bubbles[1].role = "bubble_me_1";
      expect(issuesOf(withArt).join("\n")).toContain("역할이 서로 달라야");
    });
  });

  it("lists slot files once per platform and the bubble material separately", () => {
    const result = parseEngineResultManifest(sample());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const ios = listSlotAssetPaths(result.manifest, "ios");
    expect(new Set(ios).size).toBe(ios.length);
    expect(ios.every((path) => result.manifest.assets.some((asset) => asset.path === path))).toBe(true);
    // 말풍선 재료는 슬롯 파일 목록에 섞이지 않는다.
    expect(ios).not.toContain(result.manifest.bubbles.characterPath);
    expect(listBubbleMaterialPaths(result.manifest)).toEqual([result.manifest.bubbles.characterPath, result.manifest.bubbles.partnerPath]);
  });

  describe("input size limits", () => {
    const limits = engineManifestLimits;
    const size = (issues: string[]) => issues.join("\n").length;

    it("keeps the real fixture and the app slot list well inside the limits", () => {
      const value = sample();
      expect(Math.max(value.slots.ios.length, value.slots.android.length)).toBeLessThan(limits.slotsPerPlatform);
      expect(value.assets.length).toBeLessThan(limits.assets);
      expect(parseEngineResultManifest(value).ok).toBe(true);
    });

    it("rejects an oversized slot or asset array without reading its elements", () => {
      const slots = sample();
      slots.slots.ios = Array.from({ length: limits.slotsPerPlatform + 1 }, () => slots.slots.ios[0]);
      const slotIssues = issuesOf(slots);
      expect(slotIssues.join("\n")).toContain("slots.ios: 원소는");
      // 원소를 읽었다면 중복 슬롯 id 진단이 쏟아진다
      expect(slotIssues.some((issue) => issue.includes("중복"))).toBe(false);

      const assets = sample();
      assets.assets = Array.from({ length: limits.assets + 1 }, () => assets.assets[0]);
      const assetIssues = issuesOf(assets);
      expect(assetIssues.join("\n")).toContain("assets: 원소는");
      expect(assetIssues.some((issue) => issue.includes("중복"))).toBe(false);
    });

    it("rejects oversized palette and integrated bubble arrays", () => {
      const palette = sample(); palette.plan.palette = Array.from({ length: limits.palette + 1 }, () => "#ffffff");
      expect(issuesOf(palette).join("\n")).toContain("plan.palette: 원소는");
      const integrated = sample();
      integrated.bubbles.integrated = { assetPath: "a.png", bubbles: Array.from({ length: 5000 }, () => ({ role: "bubble_me_1", path: "a.png", geometryPath: "a.json" })) };
      const issues = issuesOf(integrated);
      expect(issues.join("\n")).toContain("bubbles.integrated.bubbles: 원소는");
      expect(issues.length).toBeLessThan(5);
    });

    it("rejects oversized strings and does not echo them in the diagnostics", () => {
      const huge = "가".repeat(100_000);
      const cases: [string, (value: Loose) => void][] = [
        ["slotId", (value) => { value.slots.ios[0].slotId = huge; }],
        ["role", (value) => { value.slots.ios[0].role = huge; }],
        ["label", (value) => { value.slots.ios[0].label = huge; }],
        ["section", (value) => { value.slots.ios[0].section = huge; }],
        ["assetPath", (value) => { value.slots.ios.find((slot: { status: string }) => slot.status === "kit").assetPath = huge; }],
        ["asset path", (value) => { value.assets[0].path = huge; }],
        ["assetId", (value) => { value.assets[0].assetId = huge; }],
        ["sha256", (value) => { value.assets[0].sha256 = huge; }],
        ["jobId", (value) => { value.jobId = huge; }],
        ["createdAt", (value) => { value.createdAt = huge; }],
        ["version", (value) => { value.version = huge; }],
        ["titleKo", (value) => { value.plan.titleKo = huge; }],
        ["palette entry", (value) => { value.plan.palette = [huge]; }],
        ["hex", (value) => { value.slots.ios.find((slot: { status: string }) => slot.status === "color").hex = huge; }],
        ["fileName", (value) => { value.slots.ios.find((slot: { status: string }) => slot.status === "kit").fileName = huge; }],
        ["enum", (value) => { value.slots.ios[0].status = huge; }],
      ];
      for (const [name, mutate] of cases) {
        const value = sample(); mutate(value);
        const issues = issuesOf(value);
        expect(issues.length, name).toBeGreaterThan(0);
        expect(size(issues), name).toBeLessThan(2000);
      }
    });

    it("bounds the diagnostics when every element of a maximum-size manifest is wrong", () => {
      const value = sample();
      const slot = value.slots.ios[0];
      value.slots.ios = Array.from({ length: limits.slotsPerPlatform }, (_, index) => ({ ...slot, slotId: `made-up-${index}`, label: 3 }));
      value.slots.android = value.slots.ios.map((item: object) => ({ ...item }));
      value.assets = Array.from({ length: limits.assets }, () => ({ path: "../x" }));
      const issues = issuesOf(value);
      expect(issues.length).toBeLessThanOrEqual(31);
      expect(size(issues)).toBeLessThan(6000);
    });
  });

  it("stops collecting after a bounded number of issues", () => {
    const value = sample(); value.slots.ios = value.slots.ios.map((slot: object) => ({ ...slot, slotId: `x-${Math.random()}` }));
    expect(issuesOf(value).length).toBeLessThanOrEqual(31);
  });
});

it("preserves optional plan extensions and ignores invalid optional values", () => {
  const raw = sample();
  raw.plan.mode = "dark";
  raw.plan.artStyleKo = "paper";
  const parsed = parseEngineResultManifest(raw);
  expect(parsed.ok && parsed.manifest.plan).toMatchObject({ mode: "dark" });
  // The engine can put hidden style wording here, so it must never reach the browser.
  expect(JSON.stringify(parsed)).not.toContain("artStyleKo");
  raw.plan.mode = 12;
  const legacy = parseEngineResultManifest(raw);
  expect(legacy.ok).toBe(true);
  if (legacy.ok) expect(legacy.manifest.plan.mode).toBeUndefined();
});
