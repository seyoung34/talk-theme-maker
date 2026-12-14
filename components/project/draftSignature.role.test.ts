import { describe, expect, it } from "vitest";
import { createRoleDraftSignature, createRoleEditorSignature, createRoleEditorSignatureCached, createSignatureCache } from "@/components/project/draftSignature";
import { autoMainPaletteCandidateId } from "@/lib/theme/autoColor";
import { createEmptyRoleDraft, type RoleDraft } from "@/lib/theme/role/projection";
import type { EditorSystemTemplateMetadata } from "@/lib/theme/project/draft";

const file = (name: string, size = 3) => new File([new Uint8Array(size)], name, { type: "image/png", lastModified: 1_700_000_000_000 });

function withUpload(draft: RoleDraft, role: "chat_background", id: string, source: "user" | "template" = "user"): RoleDraft {
  return { ...draft, uploads: { ...draft.uploads, [role]: [{ id, file: file(`${id}.png`), source }] } };
}

describe("createRoleDraftSignature", () => {
  it("같은 내용이면 키 삽입 순서가 달라도 같은 서명이다", () => {
    const a = { ...createEmptyRoleDraft(), colors: { main_title_color: "#111111", chat_background_color: "#222222" } };
    const b = { ...createEmptyRoleDraft(), colors: { chat_background_color: "#222222", main_title_color: "#111111" } };
    expect(createRoleDraftSignature(a)).toBe(createRoleDraftSignature(b));
  });

  it("색·업로드·선택·말풍선·숨겨진 role 값 변경을 변경으로 잡는다", () => {
    const base = createEmptyRoleDraft();
    const signature = createRoleDraftSignature(base);
    expect(createRoleDraftSignature({ ...base, colors: { main_title_color: "#111111" } })).not.toBe(signature);
    expect(createRoleDraftSignature(withUpload(base, "chat_background", "chat_background:upload:1"))).not.toBe(signature);
    expect(createRoleDraftSignature({ ...base, selections: { chat_background: "chat_background:base" } })).not.toBe(signature);
    expect(createRoleDraftSignature({ ...base, bubble: { ...base.bubble, flipX: { bubble_me_1: true } } })).not.toBe(signature);
    // 한쪽 플랫폼에만 있는 role(예: Android 전용 main_header_color)도 서명에 들어간다.
    expect(createRoleDraftSignature({ ...base, colors: { main_header_color: "#334455" } })).not.toBe(signature);
    expect(createRoleDraftSignature({ ...base, shadow: { main_title_color: { role: "main_title_color", value: "#FF000000" } as never } })).not.toBe(signature);
  });

  it("업로드 교체·삭제를 변경으로 잡고, 원격 템플릿 로딩(source: template)은 변경으로 세지 않는다", () => {
    const one = withUpload(createEmptyRoleDraft(), "chat_background", "chat_background:upload:1");
    const replaced = withUpload(createEmptyRoleDraft(), "chat_background", "chat_background:edited:2");
    expect(createRoleDraftSignature(replaced)).not.toBe(createRoleDraftSignature(one));
    expect(createRoleDraftSignature(createEmptyRoleDraft())).not.toBe(createRoleDraftSignature(one));
    expect(createRoleDraftSignature(withUpload(createEmptyRoleDraft(), "chat_background", "remote", "template"))).toBe(createRoleDraftSignature(createEmptyRoleDraft()));
  });

  it("자동 팔레트가 쓴 색은 변경으로 세지 않고, 선택이 수동으로 바뀌면 그 색이 서명에 들어간다", () => {
    const base = { ...createEmptyRoleDraft(), selections: { main_title_color: autoMainPaletteCandidateId } };
    const auto = { ...base, colors: { main_title_color: "#111111" } };
    expect(createRoleDraftSignature(auto)).toBe(createRoleDraftSignature(base));
    const manual = { ...auto, selections: { main_title_color: "main_title_color:base" } };
    expect(createRoleDraftSignature(manual)).not.toBe(createRoleDraftSignature(base));
  });

  it("활성 플랫폼은 서명에 들어가지 않는다 — 시그니처는 정본만의 함수다", () => {
    // 같은 정본이면 어느 플랫폼 뷰에서 계산했든 같다(입력에 플랫폼이 없다).
    const draft = { ...createEmptyRoleDraft(), colors: { main_title_color: "#111111" } };
    expect(createRoleDraftSignature(draft)).toBe(createRoleDraftSignature(structuredClone(draft)));
  });

  it("관리자 메타데이터 서명을 슬롯 키 판과 같은 방식으로 합친다", () => {
    const draft = createEmptyRoleDraft();
    const metadata = { title: "a", description: "", tags: "", status: "draft" as const, visibility: "private" as const, pricingType: "free" as const, priceAmount: "", creditCost: "" };
    expect(createRoleEditorSignature(draft, null)).toBe(`${createRoleDraftSignature(draft)}|`);
    expect(createRoleEditorSignature(draft, metadata)).not.toBe(createRoleEditorSignature(draft, { ...metadata, title: "b" }));
  });
});

/** 이 PR 이전 구현(`createRoleEditorSignature`)이 만든 문자열을 그대로 박아 둔 값. 서명 형식이 바뀌면 저장된 기준선과 어긋난다. */
const goldenMetadata: EditorSystemTemplateMetadata = { title: "a", description: "d", tags: "t", status: "draft", visibility: "private", pricingType: "free", priceAmount: "", creditCost: "" };

function goldenDraft(): RoleDraft {
  return {
    ...createEmptyRoleDraft(),
    themeMode: "dark",
    setBy: { main_title_color: "operator" },
    colors: { main_title_color: "#111111", chat_background_color: "#222222", main_header_color: "#333333" },
    selections: { main_title_color: "main_title_color:base", chat_background_color: autoMainPaletteCandidateId },
    uploads: {
      chat_background: [
        { id: "chat_background:upload:1", source: "user", bubbleGeometryByRole: { bubble_me_1: { stretch: { x: 1, y: 2 }, contentInsets: { top: 1, right: 2, bottom: 3, left: 4 } } } },
        { id: "remote", source: "template" },
      ],
    },
    remoteUploadRefs: { tab_background_image: [{ id: "a", catalog: { revision: 3, variantKey: "v" } } as never, { id: "b" } as never] },
    bubble: {
      geometry: { bubble_me_1: { stretch: { x: 5, y: 6 }, contentInsets: { top: 1, right: 1, bottom: 1, left: 1 } } },
      flipX: { bubble_me_2: true },
      designs: { bubble_me_1: { id: "d" } as never },
      decorationSources: { deco: new File(["x"], "deco.png", { lastModified: 5 }) },
      legacy: { bubble_you_1: { platform: "ios", insets: { top: 1, right: 2, bottom: 3, left: 4 } as never } },
    },
    shadow: { main_title_color: { role: "main_title_color", value: "#FF000000" } as never },
  };
}

const GOLDEN_FULL = "{\"bubbleDecorationSources\":{\"deco\":\"deco.png:1:5\"},\"bubbleDesigns\":{\"bubble_me_1\":{\"id\":\"d\"}},\"bubbleFlipX\":{\"bubble_me_2\":true},\"bubbleGeometry\":{\"bubble_me_1\":{\"contentInsets\":{\"bottom\":1,\"left\":1,\"right\":1,\"top\":1},\"stretch\":{\"x\":5,\"y\":6}}},\"bubbleLegacy\":{\"bubble_you_1\":{\"insets\":{\"bottom\":3,\"left\":4,\"right\":2,\"top\":1},\"platform\":\"ios\"}},\"colors\":{\"main_header_color\":\"#333333\",\"main_title_color\":\"#111111\"},\"remoteUploadRefs\":{\"tab_background_image\":[\"a:3:v\",\"b\"]},\"selections\":{\"chat_background_color\":\"auto-color:main-palette-v2\",\"main_title_color\":\"main_title_color:base\"},\"setBy\":{\"main_title_color\":\"operator\"},\"shadow\":{\"main_title_color\":{\"role\":\"main_title_color\",\"value\":\"#FF000000\"}},\"themeMode\":\"dark\",\"uploads\":{\"chat_background\":[\"chat_background:upload:1:{\\\"bubble_me_1\\\":{\\\"contentInsets\\\":{\\\"bottom\\\":3,\\\"left\\\":4,\\\"right\\\":2,\\\"top\\\":1},\\\"stretch\\\":{\\\"x\\\":1,\\\"y\\\":2}}}\"]}}|{\"creditCost\":\"\",\"description\":\"d\",\"priceAmount\":\"\",\"pricingType\":\"free\",\"status\":\"draft\",\"tags\":\"t\",\"title\":\"a\",\"visibility\":\"private\"}";
const GOLDEN_EMPTY = "{\"bubbleDecorationSources\":{},\"bubbleDesigns\":{},\"bubbleFlipX\":{},\"bubbleGeometry\":{},\"bubbleLegacy\":{},\"colors\":{},\"remoteUploadRefs\":{},\"selections\":{},\"setBy\":{},\"shadow\":{},\"uploads\":{}}|";

describe("createRoleEditorSignatureCached", () => {
  it("캐시 없는 판과 이전 구현이 만든 문자열을 그대로 만든다(골든)", () => {
    expect(createRoleEditorSignature(goldenDraft(), goldenMetadata)).toBe(GOLDEN_FULL);
    expect(createRoleEditorSignatureCached(goldenDraft(), goldenMetadata, createSignatureCache())).toBe(GOLDEN_FULL);
    expect(createRoleEditorSignature(createEmptyRoleDraft(), null)).toBe(GOLDEN_EMPTY);
    expect(createRoleEditorSignatureCached(createEmptyRoleDraft(), null, createSignatureCache())).toBe(GOLDEN_EMPTY);
  });

  it("무작위 편집 시퀀스 동안 매 단계 캐시 없는 서명과 같다", () => {
    let state = 12345;
    const random = () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    };
    const pickOf = <T,>(items: readonly T[]) => items[Math.floor(random() * items.length)]!;
    const roles = ["main_title_color", "chat_background_color", "main_header_color", "main_background_color"] as const;
    const edits: ((draft: RoleDraft) => RoleDraft)[] = [
      (d) => ({ ...d, colors: { ...d.colors, [pickOf(roles)]: `#FF${Math.floor(random() * 0xffffff).toString(16).padStart(6, "0")}` } }),
      (d) => ({ ...d, colors: Object.fromEntries(Object.entries(d.colors).filter(() => random() < 0.8)) }),
      (d) => ({ ...d, selections: { ...d.selections, [pickOf(roles)]: pickOf(["x:base", autoMainPaletteCandidateId, "x:upload:2"]) } }),
      (d) => ({ ...d, uploads: { ...d.uploads, chat_background: [{ id: `chat_background:upload:${Math.floor(random() * 4)}`, source: pickOf(["user", "template"] as const) }] } }),
      (d) => ({ ...d, remoteUploadRefs: { ...d.remoteUploadRefs, tab_background_image: [{ id: `r${Math.floor(random() * 3)}`, catalog: random() < 0.5 ? ({ revision: 2, variantKey: "k" } as never) : undefined } as never] } }),
      (d) => ({ ...d, bubble: { ...d.bubble, geometry: random() < 0.5 ? {} : { bubble_me_1: { stretch: { x: Math.floor(random() * 9), y: 1 }, contentInsets: { top: 1, right: 1, bottom: 1, left: 1 } } } } }),
      (d) => ({ ...d, bubble: { ...d.bubble, flipX: random() < 0.5 ? {} : { bubble_me_1: true } } }),
      (d) => ({ ...d, bubble: { ...d.bubble, legacy: random() < 0.5 ? undefined : { bubble_you_1: { platform: "ios", insets: { top: Math.floor(random() * 5), right: 1, bottom: 1, left: 1 } as never } } } }),
      (d) => ({ ...d, bubble: { ...d.bubble, designs: random() < 0.5 ? {} : { bubble_me_1: { id: "d" } as never } } }),
      (d) => ({ ...d, bubble: { ...d.bubble, decorationSources: random() < 0.5 ? {} : { deco: new File(["x"], "deco.png", { lastModified: Math.floor(random() * 3) }) } } }),
      (d) => ({ ...d, shadow: random() < 0.5 ? undefined : { main_title_color: { role: "main_title_color", value: "#FF000000" } as never } }),
      (d) => ({ ...d, themeMode: pickOf(["light", "dark", undefined] as const) }),
      (d) => ({ ...d, setBy: random() < 0.5 ? undefined : { main_title_color: pickOf(["auto", "operator"] as const) } }),
      (d) => ({ ...d, colors: { ...d.colors } }),
      (d) => ({ ...d }),
    ];
    const cache = createSignatureCache();
    let draft = createEmptyRoleDraft();
    let metadata = null as EditorSystemTemplateMetadata | null;
    for (let step = 0; step < 300; step += 1) {
      if (step % 23 === 22) metadata = metadata ? { ...metadata, title: `t${step}` } : goldenMetadata;
      else draft = pickOf(edits)(draft);
      expect(createRoleEditorSignatureCached(draft, metadata, cache), `step ${step}`).toBe(createRoleEditorSignature(draft, metadata));
    }
  });

  it("바뀌지 않은 bucket은 다시 직렬화하지 않고, 바뀐 bucket만 다시 직렬화한다", () => {
    const cache = createSignatureCache();
    const draft = goldenDraft();
    createRoleEditorSignatureCached(draft, null, cache);
    const before = new Map(cache.buckets);

    createRoleEditorSignatureCached({ ...draft, colors: { ...draft.colors, main_title_color: "#999999" } }, null, cache);
    const changed = [...cache.buckets].filter(([name, entry]) => before.get(name) !== entry).map(([name]) => name);
    expect(changed).toEqual(["colors"]);

    // 선택이 바뀌면 그에 기대는 색 서명도 다시 계산한다.
    const afterColors = new Map(cache.buckets);
    const current = { ...draft, colors: { ...draft.colors, main_title_color: "#999999" } };
    createRoleEditorSignatureCached({ ...current, selections: { ...current.selections, main_title_color: autoMainPaletteCandidateId } }, null, cache);
    const changedAgain = [...cache.buckets].filter(([name, entry]) => afterColors.get(name) !== entry).map(([name]) => name).sort();
    expect(changedAgain).toEqual(["colors", "selections"]);
  });
});
