import { describe, expect, it } from "vitest";
import { assertAndroidExportPayloadWithinLimit, createExportPathLabeler, readPayloadTooLargeError } from "@/components/project/exportClient";
import { getAndroidSlotExportPaths, type AndroidExportFile } from "@/lib/theme/android/export";
import { ExportPayloadTooLargeError } from "@/lib/theme/export/payloadUsage";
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

  it("던지는 오류에 합계·한도·가장 큰 항목을 담고 슬롯 이름으로 안내한다", () => {
    const files = [...sharedBlobFiles(mainBackground, 20 * MB), ...sharedBlobFiles(chatBackground, 6 * MB)];

    const error = (() => {
      try {
        assertAndroidExportPayloadWithinLimit(files, slots);
      } catch (caught) {
        return caught as ExportPayloadTooLargeError;
      }
      throw new Error("던지지 않았습니다.");
    })();

    expect(error.details.totalBytes).toBe(52 * MB);
    expect(error.details.maxBytes).toBe(50 * MB);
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
  it("서버 상세가 계약 형태면 사전 검사와 같은 오류와 문구를 만든다", () => {
    const slot = findSlot("android-main-background");
    const [path] = getAndroidSlotExportPaths(slot);

    const error = readPayloadTooLargeError({ details: { totalBytes: 60 * MB, maxBytes: 50 * MB, largest: [{ path, bytes: 30 * MB }] } }, androidThemeSlots);

    expect(error).toBeInstanceOf(ExportPayloadTooLargeError);
    expect(error?.message).toContain(`• ${slot.label} · 전체의 50%`);
    expect(error?.message).toContain("약 17% 줄인 뒤");
  });

  it.each([
    ["상세 없음", {}],
    ["null 본문", null],
    ["형식이 다른 상세", { details: { totalBytes: "many" } }],
  ])("상세를 쓸 수 없으면 undefined를 돌려 서버 문구로 넘어가게 한다: %s", (_name, body) => {
    expect(readPayloadTooLargeError(body, androidThemeSlots)).toBeUndefined();
  });
});
