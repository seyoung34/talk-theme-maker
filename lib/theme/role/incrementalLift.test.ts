import { describe, expect, it } from "vitest";
import { createEmptyThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";
import { liftDraftIncremental, type LiftCache } from "@/lib/theme/role/incrementalLift";
import { liftDraftFromPlatform, projectDraftToPlatform, type RoleDraft } from "@/lib/theme/role/projection";
import { roleToSlot, rolesVisibleOn } from "@/lib/theme/role/registry";
import type { BubbleGeometry, ThemePlatform } from "@/lib/theme/types";

/** 테스트마다 같은 시퀀스를 재현하기 위한 시드 난수(mulberry32). */
function createRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function slotsOf(platform: ThemePlatform) {
  return [...rolesVisibleOn(platform)].map((role) => roleToSlot(role, platform)!).filter(Boolean);
}

const geometryOf = (n: number): BubbleGeometry => ({ stretch: { x: n, y: n + 1 }, contentInsets: { top: n, right: n, bottom: n, left: n } });

type Edit = (draft: ThemeDraft, random: () => number, platform: ThemePlatform) => ThemeDraft;

function pick<T>(items: readonly T[], random: () => number): T {
  return items[Math.floor(random() * items.length)]!;
}

/** 리듀서처럼 바뀐 bucket만 새 객체로 만들고 나머지 bucket 참조는 그대로 둔다. */
const edits: Edit[] = [
  (draft, random, platform) => {
    const slot = pick(slotsOf(platform).filter((entry) => entry.kind === "color"), random);
    return { ...draft, colors: { ...draft.colors, [slot.id]: `#FF${Math.floor(random() * 0xffffff).toString(16).padStart(6, "0")}` } };
  },
  (draft, random, platform) => {
    const slot = pick(slotsOf(platform).filter((entry) => entry.kind === "color"), random);
    const colors = { ...draft.colors };
    delete colors[slot.id];
    return { ...draft, colors };
  },
  (draft, random, platform) => {
    const slot = pick(slotsOf(platform), random);
    return { ...draft, candidateSelections: { ...draft.candidateSelections, [slot.id]: random() < 0.5 ? `${slot.id}:base` : `${slot.id}:upload:${Math.floor(random() * 5)}` } };
  },
  (draft, random, platform) => {
    const slot = pick(slotsOf(platform).filter((entry) => entry.kind !== "color"), random);
    const entries = Array.from({ length: 1 + Math.floor(random() * 2) }, (_, index) => ({ id: `${slot.id}:upload:${Math.floor(random() * 5)}-${index}`, source: "user" as const }));
    return { ...draft, uploads: { ...draft.uploads, [slot.id]: entries } };
  },
  (draft, random, platform) => {
    const slot = pick(slotsOf(platform).filter((entry) => entry.kind !== "color"), random);
    const uploads = { ...draft.uploads };
    delete uploads[slot.id];
    return { ...draft, uploads };
  },
  (draft, random, platform) => {
    const slot = pick(slotsOf(platform).filter((entry) => entry.kind !== "color"), random);
    return { ...draft, remoteUploadRefs: { ...draft.remoteUploadRefs, [slot.id]: [{ id: `${slot.id}:upload:remote-${Math.floor(random() * 3)}` }] as never } };
  },
  (draft, random, platform) => {
    const slot = pick(slotsOf(platform).filter((entry) => entry.kind !== "color"), random);
    const remoteUploadRefs = { ...draft.remoteUploadRefs };
    delete remoteUploadRefs[slot.id];
    return { ...draft, remoteUploadRefs };
  },
  (draft, random, platform) => {
    const slot = pick(slotsOf(platform), random);
    return { ...draft, bubbleGeometry: { ...draft.bubbleGeometry, [slot.id]: geometryOf(Math.floor(random() * 20)) } };
  },
  (draft, random, platform) => {
    const slot = pick(slotsOf(platform), random);
    const bubbleGeometry = { ...draft.bubbleGeometry };
    delete bubbleGeometry[slot.id];
    return { ...draft, bubbleGeometry };
  },
  (draft, random, platform) => {
    const slot = pick(slotsOf(platform), random);
    return { ...draft, bubbleFlipX: { ...draft.bubbleFlipX, [slot.id]: random() < 0.7 } };
  },
  // geometry 없이 남는 옛 말풍선 편집값: geometry가 있는 role이면 lift가 무시해야 한다.
  (draft, random, platform) => {
    const slot = pick(slotsOf(platform), random);
    return { ...draft, bubbleMarkers: { ...draft.bubbleMarkers, [slot.id]: { left: 1, right: 2, top: 3, bottom: 4 } as never } };
  },
  (draft, random, platform) => {
    const slot = pick(slotsOf(platform), random);
    return { ...draft, bubbleInsets: { ...draft.bubbleInsets, [slot.id]: { top: Math.floor(random() * 9), right: 1, bottom: 2, left: 3 } as never } };
  },
  (draft, random, platform) => {
    const slot = pick(slotsOf(platform), random);
    return { ...draft, bubbleStretch: { ...draft.bubbleStretch, [slot.id]: { x: Math.floor(random() * 9), y: 2 } as never } };
  },
  (draft, random, platform) => {
    const slot = pick(slotsOf(platform), random);
    const bubbleMarkers = { ...draft.bubbleMarkers };
    delete bubbleMarkers[slot.id];
    return { ...draft, bubbleMarkers };
  },
  (draft, random) => ({ ...draft, bubbleDesigns: random() < 0.5 ? {} : { bubble_me_1: { id: `design-${Math.floor(random() * 4)}` } as never } }),
  (draft, random) => ({ ...draft, bubbleDecorationSources: random() < 0.5 ? {} : { [`deco-${Math.floor(random() * 3)}`]: new File(["x"], "deco.png") } }),
  (draft, random) => ({ ...draft, themeMode: pick(["light", "dark", undefined] as const, random) }),
  (draft, random) => ({ ...draft, setBy: random() < 0.3 ? undefined : { main_background_color: pick(["auto", "operator"] as const, random) } }),
  // 어느 플랫폼 슬롯도 아닌 키: unmapped로만 보고되고 결과에 값이 새면 안 된다.
  (draft, random) => ({ ...draft, colors: { ...draft.colors, [`unknown_slot_${Math.floor(random() * 3)}`]: "#FF000000" } }),
  // 같은 내용을 새 객체로 다시 만든 bucket(참조만 바뀜)도 결과를 바꾸면 안 된다.
  (draft) => ({ ...draft, colors: { ...draft.colors }, uploads: { ...draft.uploads } }),
  // bucket은 하나도 바뀌지 않았는데 draft 객체만 새로 만들어진 경우.
  (draft) => ({ ...draft }),
];

/** 숨겨진(반대 플랫폼 전용) role 값을 미리 채운 seed. 활성 플랫폼 편집이 이 값을 건드리지 않아야 한다. */
function createSeed(): RoleDraft {
  const seed = liftDraftFromPlatform(createEmptyThemeDraft(), "android").draft;
  const androidOnly = [...rolesVisibleOn("android")].filter((role) => !rolesVisibleOn("ios").has(role));
  const iosOnly = [...rolesVisibleOn("ios")].filter((role) => !rolesVisibleOn("android").has(role));
  for (const role of [...androidOnly, ...iosOnly]) {
    const slot = roleToSlot(role, rolesVisibleOn("android").has(role) ? "android" : "ios")!;
    if (slot.kind === "color") seed.colors[role] = "#FF123456";
    else seed.uploads[role] = [{ id: `${role}:upload:seed`, source: "user" }];
    seed.selections[role] = `${role}:base`;
  }
  seed.bubble.legacy = { bubble_me_1: { platform: "android", insets: { top: 1, right: 2, bottom: 3, left: 4 } as never } };
  seed.shadow = { main_background_color: { role: "main_background_color", value: "#FF999999" } as never };
  return seed;
}

describe("liftDraftIncremental", () => {
  it("무작위 편집 시퀀스 200회 동안 결과가 liftDraftFromPlatform과 deep-equal이다", () => {
    for (const platform of ["android", "ios"] as const) {
      const random = createRandom(platform === "android" ? 20260101 : 20260202);
      const seed = createSeed();
      let draft = projectDraftToPlatform(seed, platform).draft;
      let cache: LiftCache | undefined;
      let reused = 0;
      for (let step = 0; step < 200; step += 1) {
        draft = pick(edits, random)(draft, random, platform);
        const previous = cache;
        cache = liftDraftIncremental(cache, draft, platform, seed);
        const expected = liftDraftFromPlatform(draft, platform, seed).draft;
        expect(cache.output, `${platform} step ${step}`).toEqual(expected);
        if (previous && cache.output === previous.output) reused += 1;
      }
      // 증분이 실제로 켜졌는지(전부 전체 lift로 떨어지지 않았는지) 확인한다.
      expect(reused).toBeGreaterThan(0);
    }
  });

  it("seed 없이(base 없음) 시작해도 전체 lift와 같다", () => {
    const random = createRandom(7);
    let draft = createEmptyThemeDraft();
    let cache: LiftCache | undefined;
    for (let step = 0; step < 200; step += 1) {
      draft = pick(edits, random)(draft, random, "android");
      cache = liftDraftIncremental(cache, draft, "android", undefined);
      expect(cache.output).toEqual(liftDraftFromPlatform(draft, "android").draft);
    }
  });

  it("편집 중간에 플랫폼 전환·seed 교체가 끼어도 전체 lift와 같다", () => {
    const random = createRandom(99);
    let platform: ThemePlatform = "android";
    let seed: RoleDraft | undefined = createSeed();
    let draft = projectDraftToPlatform(seed, platform).draft;
    let cache: LiftCache | undefined;
    for (let step = 0; step < 200; step += 1) {
      if (step % 17 === 16) {
        // `switchPlatform`과 같다: 지금 뷰를 정본에 반영하고 다음 플랫폼으로 투영한다. seed가 새 정본이 된다.
        const next: ThemePlatform = platform === "android" ? "ios" : "android";
        seed = liftDraftFromPlatform(draft, platform, seed).draft;
        draft = projectDraftToPlatform(seed, next).draft;
        platform = next;
      } else if (step % 41 === 40) {
        seed = createSeed();
      } else {
        draft = pick(edits, random)(draft, random, platform);
      }
      cache = liftDraftIncremental(cache, draft, platform, seed);
      expect(cache.output, `step ${step} ${platform}`).toEqual(liftDraftFromPlatform(draft, platform, seed).draft);
    }
  });

  it("R3: 플랫폼 전환 뒤에도 숨겨진 반대 플랫폼 role이 보존된다", () => {
    const androidOnly = [...rolesVisibleOn("android")].filter((role) => !rolesVisibleOn("ios").has(role));
    const colorRole = androidOnly.find((role) => roleToSlot(role, "android")!.kind === "color")!;
    const androidSlot = roleToSlot(colorRole, "android")!;

    // Android에서 숨겨질 role에 값을 두고 시작한다.
    let draft: ThemeDraft = { ...createEmptyThemeDraft(), colors: { [androidSlot.id]: "#FFABCDEF" } };
    let seed: RoleDraft | undefined = liftDraftFromPlatform(draft, "android").draft;
    let cache = liftDraftIncremental(undefined, draft, "android", undefined);
    expect(cache.output.colors[colorRole]).toBe("#FFABCDEF");

    // iOS로 전환: 뷰는 투영, seed는 전환 시점 정본. 그 위에서 iOS 편집을 여러 번 한다.
    draft = projectDraftToPlatform(seed, "ios").draft;
    expect(Object.values(draft.colors)).not.toContain("#FFABCDEF");
    cache = liftDraftIncremental(cache, draft, "ios", seed);
    const iosColor = slotsOf("ios").find((slot) => slot.kind === "color")!;
    for (let index = 0; index < 5; index += 1) {
      draft = { ...draft, colors: { ...draft.colors, [iosColor.id]: `#FF00000${index}` } };
      cache = liftDraftIncremental(cache, draft, "ios", seed);
      expect(cache.output.colors[colorRole]).toBe("#FFABCDEF");
      expect(cache.output).toEqual(liftDraftFromPlatform(draft, "ios", seed).draft);
    }

    // 다시 Android로 돌아오면 숨겨져 있던 값이 그대로 보인다.
    seed = cache.output;
    draft = projectDraftToPlatform(seed, "android").draft;
    cache = liftDraftIncremental(cache, draft, "android", seed);
    expect(draft.colors[androidSlot.id]).toBe("#FFABCDEF");
    expect(cache.output).toEqual(liftDraftFromPlatform(draft, "android", seed).draft);
  });

  it("바뀐 bucket만 새로 만들고 나머지 bucket 참조는 이전 결과를 쓴다", () => {
    const seed = createSeed();
    const base = projectDraftToPlatform(seed, "android").draft;
    const first = liftDraftIncremental(undefined, base, "android", seed);
    const colorSlot = slotsOf("android").find((slot) => slot.kind === "color")!;
    const edited = liftDraftIncremental(first, { ...base, colors: { ...base.colors, [colorSlot.id]: "#FF010203" } }, "android", seed);

    expect(edited.output).not.toBe(first.output);
    expect(edited.output.colors).not.toBe(first.output.colors);
    expect(edited.output.uploads).toBe(first.output.uploads);
    expect(edited.output.selections).toBe(first.output.selections);
    expect(edited.output.bubble.geometry).toBe(first.output.bubble.geometry);
    expect(edited.output.shadow).toBe(first.output.shadow);
  });

  it("bucket 참조가 모두 같으면 같은 output 참조를 돌려준다", () => {
    const seed = createSeed();
    const base = projectDraftToPlatform(seed, "ios").draft;
    const first = liftDraftIncremental(undefined, base, "ios", seed);
    expect(liftDraftIncremental(first, base, "ios", seed)).toBe(first);
    expect(liftDraftIncremental(first, { ...base }, "ios", seed).output).toBe(first.output);
  });

  it("platform이나 seed 참조가 바뀌면 전체 lift한다", () => {
    const seed = createSeed();
    const base = projectDraftToPlatform(seed, "android").draft;
    const first = liftDraftIncremental(undefined, base, "android", seed);
    const sameSeedCopy = structuredClone(seed);
    const bySeed = liftDraftIncremental(first, base, "android", sameSeedCopy);
    expect(bySeed.output.colors).not.toBe(first.output.colors);
    expect(bySeed.output).toEqual(first.output);
    const byPlatform = liftDraftIncremental(first, base, "ios", seed);
    expect(byPlatform.output).toEqual(liftDraftFromPlatform(base, "ios", seed).draft);
  });
});
