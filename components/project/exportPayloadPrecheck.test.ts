// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { assertAndroidExportPayloadWithinLimit, createExportPathLabeler, readPayloadTooLargeError } from "@/components/project/exportClient";
import { getAndroidSlotExportPaths, type AndroidExportFile } from "@/lib/theme/android/export";
import { ExportPayloadTooLargeError, exportPayloadTooLargeMessage } from "@/lib/theme/export/payloadUsage";
import { androidThemeSlots, type ThemeAssetSlot } from "@/lib/theme/templates";

const MB = 1024 * 1024;

function findSlot(id: string): ThemeAssetSlot {
  const slot = androidThemeSlots.find((candidate) => candidate.id === id);
  if (!slot) throw new Error(`slot not found: ${id}`);
  return slot;
}

/** 같은 blob을 슬롯의 모든 출력 경로에 싣는다. 비래스터 슬롯이 실제로 이렇게 나간다. */
function sharedBlobFiles(slot: ThemeAssetSlot, bytes: number): AndroidExportFile[] {
  const blob = new Blob([new Uint8Array(bytes)], { type: "image/png" });
  return getAndroidSlotExportPaths(slot).map((path) => ({ path, blob }));
}

function catchPayloadError(run: () => void) {
  try {
    run();
  } catch (caught) {
    return caught as ExportPayloadTooLargeError;
  }
  throw new Error("던지지 않았습니다.");
}

describe("assertAndroidExportPayloadWithinLimit", () => {
  const slots = androidThemeSlots;
  const mainBackground = findSlot("android-main-background");
  const chatBackground = findSlot("android-chat-background");

  it("실제 업로드는 한도 이하여도 경로마다 더한 합계가 넘으면 거부한다", () => {
    // 업로드되는 바이트는 20MB + 6MB = 26MB지만 서버는 경로(xxhdpi, sw600dp)마다 세서 52MB다.
    const files = [...sharedBlobFiles(mainBackground, 20 * MB), ...sharedBlobFiles(chatBackground, 6 * MB)];

    expect(() => assertAndroidExportPayloadWithinLimit(files, slots)).toThrow(ExportPayloadTooLargeError);
  });

  it("한도 이하면 통과한다", () => {
    const files = [...sharedBlobFiles(mainBackground, 10 * MB), ...sharedBlobFiles(chatBackground, 5 * MB)];

    expect(() => assertAndroidExportPayloadWithinLimit(files, slots)).not.toThrow();
  });

  it("serverAsset과 catalogAsset은 브라우저에 바이트가 없어 세지 않는다", () => {
    const files: AndroidExportFile[] = [
      { path: "src/main/theme/drawable-xxhdpi/a.png", serverAsset: "/template-assets/basic/android/a.png" },
      { path: "src/main/theme/drawable-xxhdpi/b.png", catalogAsset: { assetId: "id", revision: 1, variantKey: "v" } as never, resourceRole: "main_background" },
    ];

    expect(() => assertAndroidExportPayloadWithinLimit(files, slots)).not.toThrow();
  });

  it("던지는 오류에 합계·한도를 담고 슬롯 이름과 비율로 안내한다", () => {
    const files = [...sharedBlobFiles(mainBackground, 20 * MB), ...sharedBlobFiles(chatBackground, 6 * MB)];

    const error = catchPayloadError(() => assertAndroidExportPayloadWithinLimit(files, slots));

    expect(error.details?.totalBytes).toBe(52 * MB);
    expect(error.details?.maxBytes).toBe(50 * MB);
    // 사용자에게는 슬롯 이름과 비율만 보인다. 메인 배경은 40MB / 52MB = 77%, 52MB를 50MB로 줄이려면 약 4%.
    expect(error.message).toContain(`• ${mainBackground.label} · 전체의 77%`);
    expect(error.message).toContain(`• ${chatBackground.label} · 전체의 23%`);
    expect(error.message).toContain("약 4% 줄인 뒤");
    expect(error.message).not.toMatch(/경로|MB/);
  });

  it("한도와 정확히 같은 합계는 통과한다", () => {
    const files = sharedBlobFiles(mainBackground, 25 * MB);

    expect(() => assertAndroidExportPayloadWithinLimit(files, slots)).not.toThrow();
  });

  it("실제 매니페스트 규모(출력 경로 64개 초과)에서도 경로를 자르지 않고 슬롯 비율을 정확히 센다", () => {
    // 이미지 슬롯의 모든 출력 경로를 1KB로 채우고, 한 슬롯만 크게 만든다. 경로 수가 64를 넘으므로 고정 개수로
    // 자르면 슬롯의 일부 경로가 빠져 비율이 틀어진다.
    const imageSlots = slots.filter((slot) => slot.kind !== "color" && getAndroidSlotExportPaths(slot).length > 0);
    const launcherIcon = findSlot("android-launcher-icon");
    const files = imageSlots.flatMap((slot) => sharedBlobFiles(slot, slot.id === launcherIcon.id ? 12 * MB : slot.id === mainBackground.id ? 20 * MB : 1024));
    const pathCount = imageSlots.reduce((sum, slot) => sum + getAndroidSlotExportPaths(slot).length, 0);
    expect(pathCount).toBeGreaterThan(64);

    const error = catchPayloadError(() => assertAndroidExportPayloadWithinLimit(files, slots));

    expect(error.details?.entries).toHaveLength(pathCount);
    // 런처 아이콘은 5경로 × 12MB = 60MB, 메인 배경은 2경로 × 20MB = 40MB. 나머지는 합쳐 수백 KB다.
    expect(error.message).toContain(`• ${launcherIcon.label} · 전체의 60%`);
    expect(error.message).toContain(`• ${mainBackground.label} · 전체의 40%`);
    expect(error.message.indexOf(launcherIcon.label)).toBeLessThan(error.message.indexOf(mainBackground.label));
  });
});

describe("createExportPathLabeler", () => {
  it("슬롯의 모든 출력 경로를 같은 이름으로 연결한다", () => {
    const slot = findSlot("android-main-background");
    const labelForPath = createExportPathLabeler(androidThemeSlots);

    for (const path of getAndroidSlotExportPaths(slot)) expect(labelForPath(path)).toBe(slot.label);
    expect(labelForPath("src/main/theme/values/colors.xml")).toBeUndefined();
  });
});

describe("readPayloadTooLargeError", () => {
  const slot = findSlot("android-main-background");
  const [path] = getAndroidSlotExportPaths(slot);
  const details = { totalBytes: 60 * MB, maxBytes: 50 * MB, entries: [{ path, bytes: 30 * MB }] };

  it("서버 상세가 계약 형태면 사전 검사와 같은 오류와 문구를 만든다", () => {
    const error = readPayloadTooLargeError({ status: 413 }, { details }, androidThemeSlots);

    expect(error).toBeInstanceOf(ExportPayloadTooLargeError);
    expect(error?.message).toContain(`• ${slot.label} · 전체의 50%`);
    expect(error?.message).toContain("약 17% 줄인 뒤");
    expect(error?.details).toEqual(details);
  });

  it("상세가 없어도 413이면 같은 오류로 만들어 같은 방식으로 표시되게 한다", () => {
    // `content-length` 초과나 프록시가 만든 413은 JSON 본문이 없거나 상세가 없다.
    const withMessage = readPayloadTooLargeError({ status: 413 }, { error: "서버 문구", reason: "payload_too_large" }, androidThemeSlots);
    const withoutBody = readPayloadTooLargeError({ status: 413 }, null, androidThemeSlots);

    expect(withMessage).toBeInstanceOf(ExportPayloadTooLargeError);
    expect(withMessage?.message).toBe("서버 문구");
    expect(withMessage?.details).toBeUndefined();
    expect(withoutBody).toBeInstanceOf(ExportPayloadTooLargeError);
    expect(withoutBody?.message).toBe(exportPayloadTooLargeMessage);
  });

  it("상태 코드가 달라도 용량 초과 reason이면 같은 오류로 만든다", () => {
    expect(readPayloadTooLargeError({ status: 400 }, { reason: "export_payload_too_large", error: "x" }, androidThemeSlots)).toBeInstanceOf(ExportPayloadTooLargeError);
    expect(readPayloadTooLargeError({ status: 500 }, { reason: "payload_too_large" }, androidThemeSlots)).toBeInstanceOf(ExportPayloadTooLargeError);
  });

  it("상세 형식이 어긋난 413은 상세를 버리고 서버 문구로 간다", () => {
    const error = readPayloadTooLargeError({ status: 413 }, { error: "서버 문구", details: { totalBytes: "many" } }, androidThemeSlots);

    expect(error).toBeInstanceOf(ExportPayloadTooLargeError);
    expect(error?.message).toBe("서버 문구");
    expect(error?.details).toBeUndefined();
  });

  it.each([
    ["다른 오류 응답", { status: 500 }, { error: "서버 오류", reason: "android_export_failed" }],
    ["본문 없는 500", { status: 500 }, null],
    ["다른 reason", { status: 400 }, { reason: "invalid_manifest" }],
  ])("용량 초과가 아니면 undefined를 돌려 일반 오류 처리로 넘어가게 한다: %s", (_name, response, body) => {
    expect(readPayloadTooLargeError(response, body, androidThemeSlots)).toBeUndefined();
  });
});
