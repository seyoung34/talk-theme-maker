import { describe, expect, it } from "vitest";
import fixture from "@/lib/theme/engineResult/fixtures/fake-provider-result.json";
import { themeColorContrast } from "@/lib/theme/color";
import { parseEngineResultManifest } from "../manifest";
import { composeInputFromManifest } from "./composeInput";
import { darkBubbleFill, darkFillMinimumSeparation, darkTonalOutline } from "./darkFill";
import { createPlannedConfigs, type ComposePlan } from "./planned";

const character = new File(["art"], "cat.png", { type: "image/png" });
const plan: ComposePlan = { archetype: "corner-companion", palette: ["#4a2f6b", "#ffffff", "#ffcc00"], bubbleBorder: "none" };
const fills = (value: ComposePlan) => { const { me, you } = createPlannedConfigs(value, character).configs; return { me: me.fill, you: you.fill }; };

describe("다크 말풍선 채움색", () => {
  it("어떤 원색과 어두운 배경에서도 1.8:1 이상 벌어지고 흰 글자가 읽힌다", () => {
    for (const surface of ["#000000", "#0a0c14", "#181a20", "#201838", "#2b2b3b", "#33415c", "#4a4a4a", "#555566"])
      for (const source of ["#000000", "#ffffff", "#181a20", "#4a2f6b", "#ffcc00", "#ff2020", "#20d060", "#2040ff", "#808080"])
        for (const side of ["me", "you"] as const) {
          const fill = darkBubbleFill(source, side, surface);
          expect(themeColorContrast(fill, surface), `${source} on ${surface}: ${fill}`).toBeGreaterThanOrEqual(darkFillMinimumSeparation);
          expect(themeColorContrast(fill, "#ffffff"), `${source} on ${surface}: ${fill}`).toBeGreaterThanOrEqual(4.5);
        }
  });

  it("이미 알맞은 색은 바꾸지 않는다", () => {
    const fill = darkBubbleFill("#4a2f6b", "me", "#181a20");
    expect(darkBubbleFill(fill, "me", "#181a20")).toBe(fill);
  });

  it("다크 배경이 있을 때만 보정하고, 밝은 테마는 그대로다", () => {
    expect(fills(plan)).toEqual(fills({ ...plan, darkChatSurface: undefined }));
    expect(fills(plan).me).toBe("#4a2f6b");
    const dark = fills({ ...plan, darkChatSurface: "#181a20" });
    expect(themeColorContrast(dark.me, "#181a20")).toBeGreaterThanOrEqual(1.8);
    expect(themeColorContrast(dark.you, "#181a20")).toBeGreaterThanOrEqual(1.8);
  });

  it("엔진이 보낸 채움색과 외곽선은 그대로 쓴다", () => {
    const seeded = { ...plan, darkChatSurface: "#181a20", fills: { me: "#191b21", you: "#fefefe" }, outline: "#00ff00" };
    expect(fills(seeded)).toEqual({ me: "#191b21", you: "#fefefe" });
    expect(createPlannedConfigs({ ...seeded, bubbleBorder: "palette" }, character).configs.me.borderColor).toBe("#00ff00");
  });

  it("다크의 옅은 외곽선은 채움색보다 밝다", () => {
    const { me } = createPlannedConfigs({ ...plan, bubbleBorder: "tonal", darkChatSurface: "#181a20" }, character).configs;
    expect(me.borderColor).toBe(darkTonalOutline(me.fill));
    expect(themeColorContrast(me.borderColor, me.fill)).toBeGreaterThanOrEqual(1.5);
  });

  it("매니페스트에서 채팅방 색과 시드를 합성 입력으로 옮긴다", () => {
    const read = (mode: string, colorIntent?: unknown) => {
      const parsed = parseEngineResultManifest({ ...structuredClone(fixture), plan: { ...fixture.plan, mode }, ...(colorIntent ? { colorIntent } : {}) });
      if (!parsed.ok) throw new Error(parsed.issues.join("\n"));
      return composeInputFromManifest(parsed.manifest)!.plan;
    };
    for (const key of ["darkChatSurface", "fills", "outline"]) expect(read("light")).not.toHaveProperty(key);
    expect(read("dark").darkChatSurface).toMatch(/^#[0-9a-f]{6}$/i);
    expect(read("dark", { schema: 1, seeds: { chatSurface: "#101020", bubbleMe: "#334466", outline: "#8899aa" } })).toMatchObject({ darkChatSurface: "#101020", fills: { me: "#334466" }, outline: "#8899aa" });
  });
});

describe("6자리 hex가 아닌 입력", () => {
  it.each(["#fff", "pink", "", "#80ff0000", "#gggggg"])("%j을 원색이나 배경으로 넣어도 끝나고 읽히는 색을 준다", (value) => {
    for (const side of ["me", "you"] as const) {
      expect(darkBubbleFill(value, side, "#181a20")).toBe(darkBubbleFill("#ffffff", side, "#181a20"));
      expect(darkBubbleFill("#4a2f6b", side, value)).toBe(darkBubbleFill("#4a2f6b", side, "#181a20"));
    }
  });
});
