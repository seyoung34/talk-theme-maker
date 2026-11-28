import { describe, expect, it } from "vitest";
import { formatExportPayloadMessage, isExportPayloadDetails, measureExportPayload } from "@/lib/theme/export/payloadUsage";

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

    expect(usage.entries.map((entry) => entry.path)).toEqual(["a.png", "z.png", "b.png"]);
  });

  it("항목을 자르지 않는다. 슬롯 단위로 합치기 전에 일부를 버리면 비율이 틀어진다", () => {
    // 매니페스트는 최대 300개 파일이다. 실제 Android 매니페스트도 출력 경로가 82개라 고정 개수로 자르면 모자란다.
    const entries = Array.from({ length: 300 }, (_, index) => ({ path: `f-${index}.png`, bytes: 10 + index }));

    const usage = measureExportPayload(entries);

    expect(usage.entries).toHaveLength(300);
    expect(usage.totalBytes).toBe(entries.reduce((sum, entry) => sum + entry.bytes, 0));
  });

  it("입력 배열을 바꾸지 않는다", () => {
    const input = [
      { path: "b.png", bytes: 1 },
      { path: "a.png", bytes: 9 },
    ];

    measureExportPayload(input);

    expect(input.map((entry) => entry.path)).toEqual(["b.png", "a.png"]);
  });

  it("항목이 없으면 0이다", () => {
    expect(measureExportPayload([])).toEqual({ totalBytes: 0, entries: [] });
  });
});

describe("isExportPayloadDetails", () => {
  const valid = { totalBytes: 10, maxBytes: 5, entries: [{ path: "a.png", bytes: 3 }] };

  it("서버 계약 형태를 통과시킨다", () => {
    expect(isExportPayloadDetails(valid)).toBe(true);
  });

  it.each([
    ["null", null],
    ["숫자 필드 누락", { maxBytes: 5, entries: [] }],
    ["문자열 크기", { ...valid, totalBytes: "10" }],
    ["음수", { ...valid, maxBytes: -1 }],
    ["NaN", { ...valid, totalBytes: Number.NaN }],
    ["entries가 배열이 아님", { ...valid, entries: "x" }],
    ["entries 항목에 path 없음", { ...valid, entries: [{ bytes: 1 }] }],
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
  const details = {
    totalBytes: 60 * MB,
    maxBytes: 50 * MB,
    entries: [
      { path: "x/xxhdpi/bg.png", bytes: 24 * MB },
      { path: "x/sw600dp/bg.png", bytes: 24 * MB },
      { path: "x/xxhdpi/chat.png", bytes: 12 * MB },
    ],
  };

  it("사용자가 모르는 내부 용어와 서버 기준 숫자를 보여 주지 않는다", () => {
    const message = formatExportPayloadMessage(details, labelForPath);

    // 경로 수, 해상도 폴더, MB 단위, 한도 숫자는 사용자가 이해하거나 행동할 수 없는 정보다.
    expect(message).not.toMatch(/경로|dpi|sw600|MB|50|한도|각각 계산/);
  });

  it("같은 슬롯의 여러 경로를 합쳐 전체에서 차지하는 비율로 보여 준다", () => {
    const message = formatExportPayloadMessage(details, labelForPath);

    // 메인 배경은 24 + 24 = 48MB로 전체 60MB의 80%, 채팅방 배경은 20%.
    expect(message).toContain("• 메인 배경 이미지 · 전체의 80%");
    expect(message).toContain("• 채팅방 배경 이미지 · 전체의 20%");
    // 합계가 큰 슬롯이 먼저 나온다.
    expect(message.indexOf("메인 배경 이미지")).toBeLessThan(message.indexOf("채팅방 배경 이미지"));
  });

  it("얼마나 줄이면 되는지를 한도를 넘은 비율로 알려 준다", () => {
    // 60MB를 50MB로: (60-50)/60 = 16.7% → 올려서 17%.
    expect(formatExportPayloadMessage(details, labelForPath)).toContain("약 17% 줄인 뒤");
  });

  it("줄이는 비율은 100%를 넘지 않고 최소 1%다", () => {
    expect(formatExportPayloadMessage({ totalBytes: 50 * MB + 1, maxBytes: 50 * MB, entries: [] }, () => undefined)).toContain("약 1% 줄인 뒤");
    expect(formatExportPayloadMessage({ totalBytes: 5000 * MB, maxBytes: 50 * MB, entries: [] }, () => undefined)).toContain("약 99% 줄인 뒤");
  });

  it("슬롯 이름을 모르는 경로는 파일 이름으로 보여 준다", () => {
    const message = formatExportPayloadMessage(
      { totalBytes: 60 * MB, maxBytes: 50 * MB, entries: [{ path: "src/main/theme/drawable-xxhdpi/unknown.png", bytes: 30 * MB }] },
      () => undefined,
    );

    expect(message).toContain("• unknown.png · 전체의 50%");
  });

  it("상위 3개 이미지만 보여 준다", () => {
    const message = formatExportPayloadMessage(
      {
        totalBytes: 60 * MB,
        maxBytes: 50 * MB,
        entries: ["a", "b", "c", "d"].map((name, index) => ({ path: `${name}.png`, bytes: (9 - index) * MB })),
      },
      (path) => path,
    );

    expect(message).toContain("a.png");
    expect(message).toContain("c.png");
    expect(message).not.toContain("d.png");
  });

  it("목록이 있으면 제목·목록·행동 안내가 줄을 나눠 나온다", () => {
    const lines = formatExportPayloadMessage(details, labelForPath).split("\n");

    expect(lines[0]).toBe("이미지 용량이 너무 커서 내보낼 수 없어요.");
    expect(lines[1]).toBe("용량을 많이 차지하는 이미지");
    expect(lines.at(-1)).toContain("다시 시도해 주세요.");
  });

  it("합계가 0이면 비율을 계산하지 않고 일반 안내만 보여 준다", () => {
    const message = formatExportPayloadMessage({ totalBytes: 0, maxBytes: 50 * MB, entries: [] }, () => undefined);

    expect(message).toBe("이미지 용량이 너무 커서 내보낼 수 없어요.\n이미지 크기를 줄이거나 올린 이미지 수를 줄인 뒤 다시 시도해 주세요.");
  });
});
