import { describe, expect, it } from "vitest";
import { exportPayloadLargestCount, formatExportPayloadMessage, formatMegabytes, isExportPayloadDetails, measureExportPayload } from "@/lib/theme/export/payloadUsage";

const MB = 1024 * 1024;

describe("measureExportPayload", () => {
  it("같은 크기의 이미지가 여러 경로에 쓰이면 경로마다 더한다", () => {
    const usage = measureExportPayload([
      { path: "a/xxhdpi/bg.png", bytes: 5 * MB },
      { path: "a/sw600dp/bg.png", bytes: 5 * MB },
    ]);

    expect(usage.totalBytes).toBe(10 * MB);
  });

  it("큰 순서로 정렬하고 같은 크기는 경로 이름순으로 둔다", () => {
    const usage = measureExportPayload([
      { path: "b.png", bytes: 1 },
      { path: "z.png", bytes: 9 },
      { path: "a.png", bytes: 9 },
    ]);

    expect(usage.largest.map((entry) => entry.path)).toEqual(["a.png", "z.png", "b.png"]);
  });

  it("상위 항목 수만 남기되 합계는 전체를 센다", () => {
    const entries = Array.from({ length: exportPayloadLargestCount + 4 }, (_, index) => ({ path: `f-${index}.png`, bytes: 10 + index }));

    const usage = measureExportPayload(entries);

    expect(usage.largest).toHaveLength(exportPayloadLargestCount);
    expect(usage.totalBytes).toBe(entries.reduce((sum, entry) => sum + entry.bytes, 0));
  });

  it("항목이 없으면 0이다", () => {
    expect(measureExportPayload([])).toEqual({ totalBytes: 0, largest: [] });
  });
});

describe("isExportPayloadDetails", () => {
  const valid = { totalBytes: 10, maxBytes: 5, largest: [{ path: "a.png", bytes: 3 }] };

  it("서버 계약 형태를 통과시킨다", () => {
    expect(isExportPayloadDetails(valid)).toBe(true);
  });

  it.each([
    ["null", null],
    ["숫자 필드 누락", { maxBytes: 5, largest: [] }],
    ["문자열 크기", { ...valid, totalBytes: "10" }],
    ["음수", { ...valid, maxBytes: -1 }],
    ["NaN", { ...valid, totalBytes: Number.NaN }],
    ["largest가 배열이 아님", { ...valid, largest: "x" }],
    ["largest 항목에 path 없음", { ...valid, largest: [{ bytes: 1 }] }],
  ])("외부 입력이 어긋나면 거부한다: %s", (_name, value) => {
    expect(isExportPayloadDetails(value)).toBe(false);
  });
});

describe("formatExportPayloadMessage", () => {
  const labels: Record<string, string> = {
    "x/xxhdpi/bg.png": "메인 배경 이미지",
    "x/sw600dp/bg.png": "메인 배경 이미지",
    "x/xxhdpi/chat.png": "채팅방 배경 이미지",
  };
  const labelForPath = (path: string) => labels[path];

  it("합계와 한도를 MB로 보여 준다", () => {
    const message = formatExportPayloadMessage({ totalBytes: 59.73 * MB, maxBytes: 50 * MB, largest: [] }, labelForPath);

    expect(message).toContain("59.7MB");
    expect(message).toContain("50.0MB");
  });

  it("같은 슬롯의 여러 경로는 합쳐서 경로 수와 함께 보여 준다", () => {
    const message = formatExportPayloadMessage(
      {
        totalBytes: 60 * MB,
        maxBytes: 50 * MB,
        largest: [
          { path: "x/xxhdpi/bg.png", bytes: 5 * MB },
          { path: "x/sw600dp/bg.png", bytes: 5 * MB },
          { path: "x/xxhdpi/chat.png", bytes: 4 * MB },
        ],
      },
      labelForPath,
    );

    expect(message).toContain("메인 배경 이미지 10.0MB(2개 경로)");
    expect(message).toContain("채팅방 배경 이미지 4.0MB");
    // 합계가 큰 슬롯이 먼저 나온다.
    expect(message.indexOf("메인 배경 이미지")).toBeLessThan(message.indexOf("채팅방 배경 이미지"));
  });

  it("슬롯 이름을 모르는 경로는 파일 이름으로 보여 준다", () => {
    const message = formatExportPayloadMessage({ totalBytes: 60 * MB, maxBytes: 50 * MB, largest: [{ path: "src/main/theme/drawable-xxhdpi/unknown.png", bytes: 2 * MB }] }, () => undefined);

    expect(message).toContain("unknown.png 2.0MB");
  });

  it("상위 3개 슬롯만 보여 준다", () => {
    const message = formatExportPayloadMessage(
      {
        totalBytes: 60 * MB,
        maxBytes: 50 * MB,
        largest: ["a", "b", "c", "d"].map((name, index) => ({ path: `${name}.png`, bytes: (9 - index) * MB })),
      },
      (path) => path,
    );

    expect(message).toContain("a.png");
    expect(message).toContain("c.png");
    expect(message).not.toContain("d.png");
  });

  it("같은 이미지가 여러 경로에서 각각 계산된다는 설명을 넣는다", () => {
    expect(formatExportPayloadMessage({ totalBytes: 60 * MB, maxBytes: 50 * MB, largest: [] }, () => undefined)).toContain("각각 계산됩니다");
  });
});

describe("formatMegabytes", () => {
  it("소수 첫째 자리까지 MB로 바꾼다", () => {
    expect(formatMegabytes(1.5 * MB)).toBe("1.5MB");
    expect(formatMegabytes(0)).toBe("0.0MB");
  });
});
