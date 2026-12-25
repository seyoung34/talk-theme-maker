import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearAutosaveDraft, readAutosaveDraft, writeAutosaveDraft, type EditorAutosaveInput } from "@/lib/theme/project/autosaveDraft";
import { createEmptyThemeDraft, normalizeThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";
import { normalizeLegacyThemeDraft } from "@/lib/theme/project/legacyOverrides";
import { clearRecoveryDraft, readRecoveryDraft, saveRecoveryDraft } from "@/lib/theme/project/recoveryDraft";
import {
  buildRoleDraftFields,
  createMirrorSignature,
  isRoleDraftReadEnabled,
  readRoleDraftFromRecord,
  resolveRecordDraft,
  roleDraftRecordSchema,
  userTemplateRecordToThemeDraft,
  type RoleDraftSource,
} from "@/lib/theme/role/persistence";
import { liftDraftFromPlatform, type RoleDraft } from "@/lib/theme/role/projection";
import { roleToSlot, type CanonicalRole } from "@/lib/theme/role/registry";
import { themeDatabaseStores, withThemeDatabaseStore } from "@/lib/theme/localDatabase";
import { getUserTemplate, normalizeUserTemplateRecord, saveUserTemplate, type UserTemplateRecord } from "@/lib/theme/userTemplates";
import type { ThemePlatform } from "@/lib/theme/types";

const slotId = (role: CanonicalRole, platform: ThemePlatform) => roleToSlot(role, platform)!.id;

/** 활성 플랫폼 슬롯 키 초안. 색 하나 + 업로드 하나(+ 그 선택). */
function topLevel(platform: ThemePlatform, color = "#FF111111"): ThemeDraft {
  const draft = createEmptyThemeDraft();
  draft.colors[slotId("main_title_color", platform)] = color;
  const bg = slotId("chat_background", platform);
  draft.uploads[bg] = [{ id: `${bg}:upload:1`, file: new File([new Uint8Array(2)], "bg.png", { type: "image/png", lastModified: 7 }), source: "user" }];
  draft.candidateSelections[bg] = `${bg}:upload:1`;
  return draft;
}

/** 반대 플랫폼에만 있는 값을 가진 정본(숨겨진 role). iOS가 활성이면 Android 전용 role이 숨겨진다. */
function roleDraftWithHidden(platform: ThemePlatform): RoleDraft {
  const lifted = liftDraftFromPlatform(topLevel(platform), platform).draft;
  lifted.colors.main_header_color = "#FF334455"; // Android에만 있는 role
  lifted.uploads.splash = [{ id: "splash:upload:9", source: "user" }]; // Android에만 있는 role
  return lifted;
}

function source(platform: ThemePlatform, overrides: Partial<RoleDraftSource> = {}): RoleDraftSource {
  return { platform, templateId: "basic", draft: topLevel(platform), ...overrides };
}

describe("createMirrorSignature", () => {
  it("키 순서·빈 값 표기에 흔들리지 않고 내용이 바뀌면 달라진다", () => {
    const a = topLevel("ios");
    const reordered: ThemeDraft = { ...a, colors: Object.fromEntries(Object.entries(a.colors).reverse()) };
    expect(createMirrorSignature(reordered)).toBe(createMirrorSignature(a));
    const legacyShape: Partial<ThemeDraft> = { ...a };
    for (const key of ["bubbleGeometry", "bubbleFlipX", "bubbleDesigns", "bubbleDecorationSources"] as const) delete legacyShape[key];
    expect(createMirrorSignature(legacyShape as ThemeDraft)).toBe(createMirrorSignature(a));

    const colorChanged = topLevel("ios", "#FF222222");
    expect(createMirrorSignature(colorChanged)).not.toBe(createMirrorSignature(a));
    const idChanged = topLevel("ios");
    const bg = slotId("chat_background", "ios");
    idChanged.uploads[bg]![0]!.id = `${bg}:upload:2`;
    expect(createMirrorSignature(idChanged)).not.toBe(createMirrorSignature(a));
    const fileChanged = topLevel("ios");
    fileChanged.uploads[bg]![0]!.file = new File([new Uint8Array(2)], "other.png", { type: "image/png", lastModified: 7 });
    expect(createMirrorSignature(fileChanged)).not.toBe(createMirrorSignature(a));
  });

  it("만료되는 previewUrl은 서명에 넣지 않는다", () => {
    const a = createEmptyThemeDraft();
    const b = createEmptyThemeDraft();
    const catalog = { selection: { kind: "catalog" as const, assetId: "x", revision: 1, variantKey: "canonical" }, fileName: "a.png", mimeType: "image/png", size: 1, sourceScale: 1 as const, width: 1, height: 1, pngSignatureVerified: true as const };
    a.uploads.s = [{ id: "s:upload:1", catalog: { ...catalog, previewUrl: "https://example.com/a?sig=1" } as never }];
    b.uploads.s = [{ id: "s:upload:1", catalog: catalog as never }];
    expect(createMirrorSignature(a)).toBe(createMirrorSignature(b));
  });
});

describe("mirrorSig: Blob 크기", () => {
  const withFile = (file: File) => {
    const draft = topLevel("ios");
    const bg = slotId("chat_background", "ios");
    draft.uploads[bg]![0]!.file = file;
    return draft;
  };
  const named = (bytes: number) => new File([new Uint8Array(bytes)], "bg.png", { type: "image/png", lastModified: 7 });

  it("이름·type·lastModified가 같고 size만 다른 업로드는 서명이 다르다", () => {
    expect(createMirrorSignature(withFile(named(2)))).not.toBe(createMirrorSignature(withFile(named(3))));
    expect(createMirrorSignature(withFile(named(2)))).toBe(createMirrorSignature(withFile(named(2))));
    // 원본 이미지(imageEdit.originalFile)의 크기도 같다.
    const edited = (originalBytes: number) => {
      const draft = withFile(named(2));
      const bg = slotId("chat_background", "ios");
      draft.uploads[bg]![0]!.imageEdit = { originalName: "o.png", originalSize: 9, originalFile: named(originalBytes), editedAt: 1, state: {} as never };
      return draft;
    };
    expect(createMirrorSignature(edited(4))).not.toBe(createMirrorSignature(edited(5)));
  });

  it("같은 메타에 바이트만 교체한 쓰기를 구버전이 저장하면 불일치로 읽혀 merged가 된다(숨겨진 role 보존)", () => {
    const hidden = roleDraftWithHidden("ios");
    const signed = createMirrorSignature(withFile(named(2)));
    const result = readRoleDraftFromRecord(source("ios", { schema: 2, roleDraft: hidden, mirrorSig: signed, draft: withFile(named(3)) }));
    expect(result).toMatchObject({ ok: true, via: "merged" });
    if (!result.ok) throw new Error();
    expect(result.roleDraft.uploads.chat_background?.[0]?.file?.size).toBe(3); // 활성 플랫폼은 최상위가 이긴다
    expect(result.roleDraft.colors.main_header_color).toBe("#FF334455");
  });

  it("이전 형식(m1)으로 저장된 mirrorSig는 불일치로 읽혀 merged가 되고 데이터를 잃지 않는다", () => {
    const hidden = roleDraftWithHidden("ios");
    const current = topLevel("ios");
    const oldFormatSig = "m1:2akg3wuxmcc:8n"; // 크기를 넣기 전(m1) 형식으로 저장돼 있던 서명
    expect(createMirrorSignature(current)).not.toBe(oldFormatSig);
    expect(createMirrorSignature(current).startsWith("m2:")).toBe(true);
    const result = readRoleDraftFromRecord(source("ios", { schema: 2, roleDraft: hidden, mirrorSig: oldFormatSig, draft: current }));
    expect(result).toMatchObject({ ok: true, via: "merged" });
    if (!result.ok) throw new Error();
    // 활성 플랫폼 값은 그대로 최상위에서 올라오고, 숨겨진 role은 roleDraft 값이 남는다(손실 없음).
    expect(result.roleDraft.colors.main_title_color).toBe("#FF111111");
    expect(result.roleDraft.uploads.chat_background?.[0]?.id).toBe("chat_background:upload:1");
    expect(result.roleDraft.colors.main_header_color).toBe("#FF334455");
    expect(result.roleDraft.uploads.splash?.[0]?.id).toBe("splash:upload:9");
    // 플래그를 켠 에디터가 쓰는 투영도 최상위와 같은 활성 플랫폼 초안을 만든다.
    const resolved = resolveRecordDraft(source("ios", { schema: 2, roleDraft: hidden, mirrorSig: oldFormatSig, draft: current }), { enabled: true });
    if (!resolved.ok) throw new Error();
    expect(resolved.draft.colors).toEqual(current.colors);
    expect(resolved.draft.candidateSelections[slotId("chat_background", "ios")]).toBe(current.candidateSelections[slotId("chat_background", "ios")]);
  });
});

describe("readRoleDraftFromRecord: 경우별 결과", () => {
  // @good-test 2026-11-29 로컬: lib/theme/role/ownedId.ts의 실수를 잡아냈다.
  it("① roleDraft가 없는 v1 레코드: 최상위에서 올린다(반대 플랫폼 role은 비어 있다)", () => {
    const result = readRoleDraftFromRecord(source("ios"));
    expect(result).toMatchObject({ ok: true, via: "lifted" });
    if (!result.ok) throw new Error();
    // 최상위는 에디터가 복원할 때와 같이 옛 슬롯 ID·자동 후보 연결을 먼저 정리한 뒤 올린다.
    expect(result.roleDraft).toEqual(liftDraftFromPlatform(normalizeLegacyThemeDraft("ios", "basic", topLevel("ios")), "ios").draft);
    expect(result.roleDraft.colors.main_header_color).toBeUndefined();
    expect(result.roleDraft.uploads.splash).toBeUndefined();
  });

  it("① schema 1 이하·schema 필드 없음·roleDraft 모양이 깨진 레코드도 같은 방식으로 올린다", () => {
    const hidden = roleDraftWithHidden("ios");
    const cases: Partial<RoleDraftSource>[] = [
      { schema: 1, roleDraft: hidden },
      { schema: undefined, roleDraft: hidden },
      { schema: 2, roleDraft: { schema: 2 } as unknown as RoleDraft },
      { schema: 2, roleDraft: undefined },
    ];
    for (const [index, extra] of cases.entries()) {
      const result = readRoleDraftFromRecord(source("ios", { ...extra, mirrorSig: createMirrorSignature(topLevel("ios")) }));
      expect(result, `case ${index}`).toMatchObject({ ok: true, via: "lifted" });
      if (result.ok) expect(result.roleDraft.colors.main_header_color).toBeUndefined();
    }
  });

  it("② roleDraft가 있고 mirrorSig가 최상위와 같으면 roleDraft를 그대로 쓴다", () => {
    const hidden = roleDraftWithHidden("ios");
    const result = readRoleDraftFromRecord(source("ios", { schema: 2, roleDraft: hidden, mirrorSig: createMirrorSignature(topLevel("ios")) }));
    expect(result).toMatchObject({ ok: true, via: "roleDraft" });
    if (!result.ok) throw new Error();
    expect(result.roleDraft).toBe(hidden);
    expect(result.roleDraft.colors.main_header_color).toBe("#FF334455");
  });

  // @good-test 2026-11-29 로컬: lib/theme/role/persistence.ts의 실수를 잡아냈다.
  it("③ mirrorSig가 다르면(구버전이 최상위만 덮어씀) 활성 플랫폼만 최상위로 갱신하고 숨겨진 role은 roleDraft 값을 보존한다", () => {
    const hidden = roleDraftWithHidden("ios");
    const stale = createMirrorSignature(topLevel("ios", "#FF111111"));
    const overwritten = topLevel("ios", "#FF999999"); // 구버전이 색을 바꿔 저장했다
    const result = readRoleDraftFromRecord(source("ios", { schema: 2, roleDraft: hidden, mirrorSig: stale, draft: overwritten }));
    expect(result).toMatchObject({ ok: true, via: "merged" });
    if (!result.ok) throw new Error();
    expect(result.roleDraft.colors.main_title_color).toBe("#FF999999"); // 활성 플랫폼은 최상위가 이긴다
    expect(result.roleDraft.colors.main_header_color).toBe("#FF334455"); // 숨겨진 role은 보존
    expect(result.roleDraft.uploads.splash?.[0]?.id).toBe("splash:upload:9");
    expect(hidden.colors.main_title_color).toBe("#FF111111"); // 입력은 바뀌지 않는다
  });

  // @good-test 2026-11-29 로컬: lib/theme/role/persistence.ts의 실수를 잡아냈다.
  it("③ 구버전이 최상위에서 값을 지웠으면 활성 플랫폼 role은 지워진 채로 읽는다(숨겨진 role만 남는다)", () => {
    const hidden = roleDraftWithHidden("ios");
    const result = readRoleDraftFromRecord(source("ios", { schema: 2, roleDraft: hidden, mirrorSig: createMirrorSignature(topLevel("ios")), draft: createEmptyThemeDraft() }));
    if (!result.ok) throw new Error();
    expect(result.via).toBe("merged");
    expect(result.roleDraft.colors.main_title_color).toBeUndefined();
    expect(result.roleDraft.uploads.chat_background).toBeUndefined();
    expect(result.roleDraft.colors.main_header_color).toBe("#FF334455");
  });

  it("③ mirrorSig가 없는 schema 2 레코드도 불일치로 본다", () => {
    const result = readRoleDraftFromRecord(source("ios", { schema: 2, roleDraft: roleDraftWithHidden("ios") }));
    expect(result).toMatchObject({ ok: true, via: "merged" });
  });

  it("④ 알 수 없는 더 높은 schema는 읽지 않는다(roleDraft가 있어도, 없어도)", () => {
    const hidden = roleDraftWithHidden("ios");
    expect(readRoleDraftFromRecord(source("ios", { schema: 3, roleDraft: hidden, mirrorSig: createMirrorSignature(topLevel("ios")) }))).toEqual({ ok: false, reason: "unsupported-schema", schema: 3 });
    expect(readRoleDraftFromRecord(source("ios", { schema: 99 }))).toEqual({ ok: false, reason: "unsupported-schema", schema: 99 });
    expect(roleDraftRecordSchema).toBe(2);
  });

  it("활성 플랫폼이 Android일 때는 iOS 전용 role이 숨겨져 보존된다", () => {
    const lifted = liftDraftFromPlatform(topLevel("android"), "android").draft;
    lifted.colors.chat_button_highlighted_foreground_color = "#FF010203"; // iOS에만 있는 role
    const result = readRoleDraftFromRecord(source("android", { schema: 2, roleDraft: lifted, mirrorSig: createMirrorSignature(topLevel("android")) }));
    if (!result.ok) throw new Error();
    expect(result.roleDraft.colors.chat_button_highlighted_foreground_color).toBe("#FF010203");
  });
});

describe("resolveRecordDraft: 기능 플래그", () => {
  const hidden = roleDraftWithHidden("ios");
  const withRole = (extra: Partial<RoleDraftSource> = {}) => source("ios", { schema: 2, roleDraft: hidden, mirrorSig: createMirrorSignature(topLevel("ios")), ...extra });

  it("플래그가 꺼져 있으면 구형 최상위 필드를 같은 객체로 돌려준다(roleDraft·schema를 보지 않는다)", () => {
    for (const record of [withRole(), source("ios"), withRole({ schema: 3 }), withRole({ mirrorSig: "다른 값" })]) {
      const resolved = resolveRecordDraft(record, { enabled: false });
      expect(resolved).toEqual({ ok: true, via: "legacy-fields", draft: record.draft });
      if (resolved.ok) expect(resolved.draft).toBe(record.draft);
    }
  });

  it("플래그가 켜져 있으면 roleDraft를 읽어 활성 플랫폼 슬롯 키 초안으로 투영한다", () => {
    const resolved = resolveRecordDraft(withRole(), { enabled: true });
    if (!resolved.ok) throw new Error();
    expect(resolved.via).toBe("roleDraft");
    expect(resolved.draft).toEqual(normalizeThemeDraft(topLevel("ios")));
    expect(resolved.roleDraft).toBe(hidden); // 숨겨진 role도 정본에는 남아 있다
    expect(Object.values(resolved.draft.colors)).not.toContain("#FF334455"); // 하지만 iOS 초안에는 쓸 곳이 없어 나오지 않는다
  });

  it("정본과 미러 값이 다르면 활성 플랫폼 뷰는 정본을 투영한다", () => {
    const roleDraft = { ...hidden, colors: { ...hidden.colors, main_title_color: "#FFABCDEF" } };
    const resolved = resolveRecordDraft(withRole({ roleDraft }), { enabled: true });
    if (!resolved.ok) throw new Error();
    expect(resolved.draft.colors[slotId("main_title_color", "ios")]).toBe("#FFABCDEF");
  });

  it("플래그가 켜져 있고 알 수 없는 schema면 오류로 돌려준다", () => {
    expect(resolveRecordDraft(withRole({ schema: 3 }), { enabled: true })).toEqual({ ok: false, reason: "unsupported-schema", schema: 3 });
  });

  describe("환경 변수", () => {
    afterEach(() => vi.unstubAllEnvs());

    it("기본은 꺼짐이고 '1'일 때만 켜진다", () => {
      expect(isRoleDraftReadEnabled()).toBe(false);
      vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "0");
      expect(isRoleDraftReadEnabled()).toBe(false);
      vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "true");
      expect(isRoleDraftReadEnabled()).toBe(false);
      vi.stubEnv("NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED", "1");
      expect(isRoleDraftReadEnabled()).toBe(true);
      expect(resolveRecordDraft(withRole({ schema: 3 }))).toMatchObject({ ok: false });
    });

    it("옵션을 주지 않으면 환경 변수를 따른다(꺼짐이면 최상위 그대로)", () => {
      const record = withRole({ schema: 3 });
      const resolved = resolveRecordDraft(record);
      expect(resolved).toMatchObject({ ok: true, via: "legacy-fields" });
      if (resolved.ok) expect(resolved.draft).toBe(record.draft);
    });
  });
});

describe("buildRoleDraftFields", () => {
  it("schema 2, roleDraft, 최상위 서명을 만들고 base의 숨겨진 role을 보존한다", () => {
    const hidden = roleDraftWithHidden("ios");
    const fields = buildRoleDraftFields(topLevel("ios", "#FF555555"), "ios", hidden);
    expect(fields.schema).toBe(2);
    expect(fields.mirrorSig).toBe(createMirrorSignature(topLevel("ios", "#FF555555")));
    expect(fields.roleDraft.colors.main_title_color).toBe("#FF555555");
    expect(fields.roleDraft.colors.main_header_color).toBe("#FF334455");
    expect(buildRoleDraftFields(topLevel("ios"), "ios").roleDraft.colors.main_header_color).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// 저장소 (fake-indexeddb)
// ---------------------------------------------------------------------------

function autosaveInput(platform: ThemePlatform, overrides: Partial<EditorAutosaveInput> = {}): EditorAutosaveInput {
  return {
    mode: "user",
    source: { templateId: "basic", platform, templateName: "기본 테마" },
    editor: { activeSection: "main", activeGroup: "background" },
    draft: topLevel(platform),
    ...overrides,
  };
}

describe("자동 저장 레코드", () => {
  beforeEach(async () => {
    await clearAutosaveDraft("user");
  });

  it("구형 최상위 필드와 version 1을 그대로 쓰고 schema 2·roleDraft·mirrorSig를 덧붙인다", async () => {
    // fake-indexeddb는 File을 size 없는 메타데이터 객체로 낮추므로(실제 브라우저는 보존), 서명 왕복은 File 없는 업로드 항목으로 확인한다.
    const draft = topLevel("ios");
    const bg = slotId("chat_background", "ios");
    draft.uploads[bg] = [{ id: `${bg}:upload:1`, source: "user" }];
    const result = await writeAutosaveDraft(autosaveInput("ios", { draft }), null);
    expect(result.status).toBe("saved");
    const stored = await readAutosaveDraft("user");
    expect(stored?.version).toBe(1);
    expect(stored?.schema).toBe(2);
    expect(stored?.draft.colors[slotId("main_title_color", "ios")]).toBe("#FF111111");
    expect(stored?.roleDraft?.colors.main_title_color).toBe("#FF111111");
    // 저장소를 한 번 거친 최상위 필드의 서명이 쓸 때의 서명과 같다 -> 읽을 때 roleDraft를 그대로 쓴다.
    expect(stored?.mirrorSig).toBe(createMirrorSignature(stored!.draft));
    const read = readRoleDraftFromRecord({ ...stored!, platform: "ios", templateId: "basic" });
    expect(read).toMatchObject({ ok: true, via: "roleDraft" });
  });

  it("정본(roleDraft)을 넘기지 않으면 최상위에서 다시 만들고 호출자가 넘긴 mirrorSig는 쓰지 않는다", async () => {
    const forged = { ...autosaveInput("ios"), schema: 2, mirrorSig: "forged" } as EditorAutosaveInput;
    await writeAutosaveDraft(forged, null);
    const stored = await readAutosaveDraft("user");
    expect(stored?.mirrorSig).not.toBe("forged");
    expect(stored?.roleDraft?.colors.main_title_color).toBe("#FF111111");
  });

  it("편집기가 정본을 넘기면(플래그 켬) 그 정본을 그대로 저장하고 mirrorSig만 최상위에서 만든다 — 숨겨진 role이 이어진다", async () => {
    const hidden = roleDraftWithHidden("ios");
    const written = await writeAutosaveDraft(autosaveInput("ios", { roleDraft: hidden }), null);
    if (written.status !== "saved") throw new Error();
    expect(written.record.roleDraft?.colors.main_header_color).toBe("#FF334455");
    expect(written.record.roleDraft?.uploads.splash?.[0]?.id).toBe("splash:upload:9");
    expect(written.record.mirrorSig).toBe(createMirrorSignature(written.record.draft));
    const stored = (await readAutosaveDraft("user"))!;
    const read = readRoleDraftFromRecord({ ...stored, platform: "ios", templateId: "basic" });
    expect(read).toMatchObject({ ok: true });
    if (read.ok) expect(read.roleDraft.colors.main_header_color).toBe("#FF334455");
  });

  it("초기화한 정본을 넘기면 이전 레코드의 숨겨진 role을 되살리지 않는다(정본이 전부다)", async () => {
    const first = await writeAutosaveDraft(autosaveInput("ios", { roleDraft: roleDraftWithHidden("ios") }), null);
    if (first.status !== "saved") throw new Error();
    // 같은 작업을 이어 쓰는 쓰기(예전 경로는 이전 레코드의 숨겨진 role을 이어받는다)라도, 정본을 넘겼으면 그 정본만 쓴다.
    const reset = await writeAutosaveDraft(autosaveInput("ios", { roleDraft: liftDraftFromPlatform(topLevel("ios"), "ios").draft }), first.record.updatedAt);
    if (reset.status !== "saved") throw new Error();
    expect(reset.record.roleDraft?.colors.main_header_color).toBeUndefined();
    expect(reset.record.roleDraft?.uploads.splash).toBeUndefined();
  });

  it("정본의 업로드에서도 만료되는 previewUrl을 떼어 저장한다", async () => {
    const catalog = { selection: { kind: "catalog" as const, assetId: "x", revision: 1, variantKey: "canonical" }, fileName: "a.png", mimeType: "image/png", size: 1, sourceScale: 1 as const, width: 1, height: 1, pngSignatureVerified: true as const, legacyStoragePath: "p/a.png" };
    const roleDraft = roleDraftWithHidden("ios");
    roleDraft.uploads.splash = [{ id: "splash:upload:9", catalog: { ...catalog, previewUrl: "https://example.com/expiring" } as never, source: "user" }];
    const written = await writeAutosaveDraft(autosaveInput("ios", { roleDraft }), null);
    if (written.status !== "saved") throw new Error();
    expect((written.record.roleDraft?.uploads.splash?.[0]?.catalog as { previewUrl?: string })?.previewUrl).toBeUndefined();
    expect((written.record.roleDraft?.uploads.splash?.[0]?.catalog as { legacyStoragePath?: string })?.legacyStoragePath).toBe("p/a.png");
  });

  it("같은 작업을 이어 쓰면 이전 레코드의 숨겨진 role을 이어받고, 다른 작업으로 교체하면 이어받지 않는다", async () => {
    const first = await writeAutosaveDraft(autosaveInput("ios"), null);
    if (first.status !== "saved") throw new Error();
    // 숨겨진 role이 들어 있는 레코드로 바꿔 둔다(2b-2에서 AI 결과를 가져오면 생길 상태).
    await withThemeDatabaseStore(themeDatabaseStores.editorAutosaveDrafts, "readwrite", (store) => store.put({ ...first.record, roleDraft: roleDraftWithHidden("ios") }));
    const seeded = await readAutosaveDraft("user");

    const next = await writeAutosaveDraft(autosaveInput("ios", { draft: topLevel("ios", "#FF777777") }), seeded!.updatedAt);
    if (next.status !== "saved") throw new Error();
    expect(next.record.roleDraft?.colors.main_title_color).toBe("#FF777777");
    expect(next.record.roleDraft?.colors.main_header_color).toBe("#FF334455");

    // 작업을 가르는 값이 하나라도 다르면(템플릿 종류·내 템플릿·시스템 템플릿·번들) 이어받지 않는다.
    const baseSource = { templateId: "basic" as const, platform: "ios" as const, templateName: "다른 작업" };
    const differentWork: Record<string, EditorAutosaveInput["source"]> = {
      templateId: { ...baseSource, templateId: "dark" as never },
      activeUserTemplate: { ...baseSource, activeUserTemplate: { id: "user-template:other", name: "다른", createdAt: 1 } },
      activeSystemTemplate: { ...baseSource, activeSystemTemplate: { id: "system-template:other", bundleId: "b", title: "t", tags: [], status: "draft", visibility: "private", pricingType: "free", createdAt: 1 } },
      systemTemplateBundleId: { ...baseSource, systemTemplateBundleId: "bundle-1" },
    };
    for (const [name, differing] of Object.entries(differentWork)) {
      const seededAgain = await readAutosaveDraft("user");
      await withThemeDatabaseStore(themeDatabaseStores.editorAutosaveDrafts, "readwrite", (store) => store.put({ ...seededAgain, roleDraft: roleDraftWithHidden("ios") }));
      const reseeded = await readAutosaveDraft("user");
      const replaced = await writeAutosaveDraft(autosaveInput("ios", { source: differing }), reseeded!.updatedAt);
      if (replaced.status !== "saved") throw new Error(name);
      expect(replaced.record.roleDraft?.colors.main_header_color, name).toBeUndefined();
      // 다음 반복을 위해 원래 작업으로 되돌려 둔다.
      const restored = await writeAutosaveDraft(autosaveInput("ios"), replaced.record.updatedAt);
      if (restored.status !== "saved") throw new Error(name);
    }
  });

  it("stale 쓰기는 레코드를 바꾸지 않는다", async () => {
    await writeAutosaveDraft(autosaveInput("ios"), null);
    const before = await readAutosaveDraft("user");
    expect(await writeAutosaveDraft(autosaveInput("ios", { draft: topLevel("ios", "#FF000001") }), null)).toEqual({ status: "stale" });
    expect(await readAutosaveDraft("user")).toEqual(before);
  });

  it("만료된 레코드(expiresAt)는 roleDraft가 있어도 읽지 않고 지운다", async () => {
    const saved = await writeAutosaveDraft(autosaveInput("ios"), null);
    if (saved.status !== "saved") throw new Error();
    await withThemeDatabaseStore(themeDatabaseStores.editorAutosaveDrafts, "readwrite", (store) => store.put({ ...saved.record, expiresAt: Date.now() - 1 }));
    expect(await readAutosaveDraft("user")).toBeNull();
    expect(await withThemeDatabaseStore<unknown>(themeDatabaseStores.editorAutosaveDrafts, "readonly", (store) => store.get("editor-autosave:user"))).toBeUndefined();
  });

  it("구버전이 쓴 레코드(roleDraft 없음)를 읽는다. 새 쓰기는 그 위에 덧붙인다", async () => {
    const legacy = { id: "editor-autosave:user", version: 1, mode: "user", createdAt: 1, updatedAt: 5, expiresAt: Date.now() + 100000, source: autosaveInput("ios").source, editor: autosaveInput("ios").editor, draft: topLevel("ios") };
    await withThemeDatabaseStore(themeDatabaseStores.editorAutosaveDrafts, "readwrite", (store) => store.put(legacy));
    const stored = await readAutosaveDraft("user");
    expect(stored?.roleDraft).toBeUndefined();
    expect(readRoleDraftFromRecord({ ...stored!, platform: "ios", templateId: "basic" })).toMatchObject({ ok: true, via: "lifted" });
    const written = await writeAutosaveDraft(autosaveInput("ios"), 5);
    expect(written.status).toBe("saved");
    expect((await readAutosaveDraft("user"))?.schema).toBe(2);
  });
});

describe("플래그 꺼짐에서 편집·저장한 레코드를 플래그 켠 읽기로 복구", () => {
  beforeEach(async () => {
    await clearAutosaveDraft("user");
  });

  it("자동 저장: 꺼짐 상태의 더 새로운 편집이 켠 상태에서 저장했던 roleDraft보다 이기고, 숨겨진 role은 보존된다", async () => {
    // 켠 상태에서 저장: 숨겨진 Android 전용 role을 가진 정본(활성 iOS).
    const first = await writeAutosaveDraft(autosaveInput("ios", { roleDraft: roleDraftWithHidden("ios") }), null);
    if (first.status !== "saved") throw new Error();
    // 꺼짐 상태에서 편집·저장: 정본을 넘기지 않고 최상위만 바뀐 초안으로 같은 작업을 이어 쓴다.
    const second = await writeAutosaveDraft(autosaveInput("ios", { draft: topLevel("ios", "#FF999999") }), first.record.updatedAt);
    if (second.status !== "saved") throw new Error();

    const stored = (await readAutosaveDraft("user"))!;
    const resolved = resolveRecordDraft({ platform: "ios", templateId: "basic", draft: stored.draft, schema: stored.schema, roleDraft: stored.roleDraft, mirrorSig: stored.mirrorSig }, { enabled: true });
    if (!resolved.ok) throw new Error();
    expect(resolved.draft.colors[slotId("main_title_color", "ios")]).toBe("#FF999999"); // 편집이 이긴다
    expect(resolved.roleDraft?.colors.main_title_color).toBe("#FF999999");
    expect(resolved.roleDraft?.colors.main_header_color).toBe("#FF334455"); // 숨겨진 role 보존
    expect(resolved.roleDraft?.uploads.splash?.[0]?.id).toBe("splash:upload:9");
  });

  it("자동 저장: 꺼짐 상태에서 지운 값은 켠 읽기에서도 지워진 채로 읽힌다(옛 roleDraft가 되살리지 않는다)", async () => {
    const first = await writeAutosaveDraft(autosaveInput("ios", { roleDraft: roleDraftWithHidden("ios") }), null);
    if (first.status !== "saved") throw new Error();
    const cleared = topLevel("ios");
    delete cleared.colors[slotId("main_title_color", "ios")];
    const second = await writeAutosaveDraft(autosaveInput("ios", { draft: cleared }), first.record.updatedAt);
    if (second.status !== "saved") throw new Error();
    const stored = (await readAutosaveDraft("user"))!;
    const resolved = resolveRecordDraft({ platform: "ios", templateId: "basic", draft: stored.draft, schema: stored.schema, roleDraft: stored.roleDraft, mirrorSig: stored.mirrorSig }, { enabled: true });
    if (!resolved.ok) throw new Error();
    expect(resolved.draft.colors[slotId("main_title_color", "ios")]).toBeUndefined();
    expect(resolved.roleDraft?.colors.main_title_color).toBeUndefined();
    expect(resolved.roleDraft?.colors.main_header_color).toBe("#FF334455");
  });

  it("내 템플릿: 정본 없이 같은 id로 다시 저장(꺼짐)하면 켠 읽기에서 새 편집이 이기고 숨겨진 role이 보존된다", async () => {
    const hidden = roleDraftWithHidden("ios");
    hidden.uploads.splash = [{ id: "splash:upload:9", catalog: catalogRef, source: "user" }];
    const first = await saveUserTemplate({ ...templateInput("ios"), roleDraft: hidden });
    const second = await saveUserTemplate({ ...templateInput("ios", "#FF666666"), id: first.id, createdAt: first.createdAt });
    const read = (await getUserTemplate(second.id))!;
    const resolved = resolveRecordDraft({ platform: read.platform, templateId: read.templateId, draft: userTemplateRecordToThemeDraft(read), schema: read.schema, roleDraft: read.roleDraft, mirrorSig: read.mirrorSig }, { enabled: true });
    if (!resolved.ok) throw new Error();
    expect(resolved.draft.colors[slotId("main_title_color", "ios")]).toBe("#FF666666");
    expect(resolved.roleDraft?.colors.main_title_color).toBe("#FF666666");
    expect(resolved.roleDraft?.colors.main_header_color).toBe("#FF334455");
    expect(resolved.roleDraft?.uploads.splash?.[0]?.id).toBe("splash:upload:9");
  });
});

describe("복구 초안 레코드", () => {
  it("version 1과 구형 필드를 유지하면서 roleDraft·mirrorSig를 덧붙인다", async () => {
    const draft = topLevel("android");
    const record = await saveRecoveryDraft({
      editor: { mode: "user", templateId: "basic", platform: "android", activeSection: "main", activeGroup: "background" },
      draft: { ...draft, bubbleGeometry: {}, bubbleDecorationSources: {} },
      exportOptions: { exportMode: "project", name: "x" },
      resume: { reason: "login_required" },
    });
    expect(record.version).toBe(1);
    expect(record.schema).toBe(2);
    expect(record.mirrorSig).toBe(createMirrorSignature(record.draft));
    expect(record.roleDraft?.colors.main_title_color).toBe("#FF111111");
    const read = await readRecoveryDraft("user", record.resume.token);
    expect(read?.draft.colors[slotId("main_title_color", "android")]).toBe("#FF111111");
    await clearRecoveryDraft("user");
  });

  it("편집기가 정본을 넘기면 숨겨진 role까지 그대로 싣는다(복구 후 전환해도 값이 이어진다)", async () => {
    const hidden = roleDraftWithHidden("android");
    hidden.colors.chat_button_background_color = "#FF778899"; // iOS에만 있는 role
    const draft = topLevel("android");
    const record = await saveRecoveryDraft({
      editor: { mode: "user", templateId: "basic", platform: "android", activeSection: "main", activeGroup: "background" },
      draft: { ...draft, bubbleGeometry: {}, bubbleDecorationSources: {} },
      roleDraft: hidden,
      exportOptions: { exportMode: "project", name: "x" },
      resume: { reason: "login_required" },
    });
    expect(record.roleDraft?.colors.main_header_color).toBe("#FF334455");
    expect(record.roleDraft?.colors.chat_button_background_color).toBe("#FF778899");
    const read = (await readRecoveryDraft("user", record.resume.token))!;
    const resolved = resolveRecordDraft({ platform: "android", templateId: "basic", draft: read.draft, schema: read.schema, roleDraft: read.roleDraft, mirrorSig: read.mirrorSig }, { enabled: true });
    expect(resolved).toMatchObject({ ok: true });
    if (resolved.ok) expect(resolved.roleDraft?.colors.chat_button_background_color).toBe("#FF778899");
    await clearRecoveryDraft("user");
  });
});

// fake-indexeddb는 File을 보존하지 않아(userTemplates.test.ts 참고) 읽기 왕복은 catalog 참조처럼 순수 데이터인 업로드로 확인한다.
const catalogRef = {
  selection: { kind: "catalog" as const, assetId: "admin:a1b2", revision: 3, variantKey: "canonical" },
  fileName: "bg@3x.png",
  mimeType: "image/png",
  size: 2048,
  sourceScale: 3 as const,
  width: 1125,
  height: 2436,
  pngSignatureVerified: true as const,
};

function templateInput(platform: ThemePlatform, color = "#FF111111") {
  const draft = topLevel(platform, color);
  const bg = slotId("chat_background", platform);
  const uploads = { [bg]: [{ id: `${bg}:upload:1`, catalog: catalogRef, source: "user" as const }] };
  return { name: "내 템플릿", templateId: "basic" as const, platform, colors: draft.colors, uploads, candidateSelections: draft.candidateSelections, bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {} }, sourceSystemTemplateBundleId: null };
}

describe("내 템플릿 레코드", () => {
  it("저장하면 schema 2·roleDraft·mirrorSig가 붙고 되읽은 최상위 서명과 같다", async () => {
    const saved = await saveUserTemplate(templateInput("ios"));
    expect(saved.schema).toBe(2);
    const read = (await getUserTemplate(saved.id))!;
    expect(read.mirrorSig).toBe(createMirrorSignature(userTemplateRecordToThemeDraft(read)));
    expect(readRoleDraftFromRecord({ ...read, draft: userTemplateRecordToThemeDraft(read) })).toMatchObject({ ok: true, via: "roleDraft" });
  });

  it("정본을 넘기지 않고 같은 id로 다시 저장하면 숨겨진 role을 이어받는다(플래그 꺼짐 경로)", async () => {
    const first = await saveUserTemplate(templateInput("ios"));
    await withThemeDatabaseStore(themeDatabaseStores.userTemplates, "readwrite", (store) => store.put({ ...first, roleDraft: roleDraftWithHidden("ios") }));
    const again = await saveUserTemplate({ ...templateInput("ios", "#FF666666"), id: first.id, createdAt: first.createdAt, mirrorSig: "forged" });
    expect(again.roleDraft?.colors.main_title_color).toBe("#FF666666");
    expect(again.roleDraft?.colors.main_header_color).toBe("#FF334455");
    expect(again.mirrorSig).not.toBe("forged");
    // 같은 id라도 템플릿 종류가 다르면 이어받지 않는다.
    const other = await saveUserTemplate({ ...templateInput("ios"), id: first.id, templateId: "dark" as never });
    expect(other.roleDraft?.colors.main_header_color).toBeUndefined();
  });

  it("편집기가 정본을 넘기면 새 id로 저장해도 덮어쓰기로 저장해도 숨겨진 role이 보존된다", async () => {
    const hidden = roleDraftWithHidden("ios");
    // 내 템플릿은 File도 catalog 참조도 없는 업로드를 버린다(최상위와 같은 규칙). 순수 데이터로 남는 catalog 참조를 쓴다.
    hidden.uploads.splash = [{ id: "splash:upload:9", catalog: catalogRef, source: "user" }];
    const input = { ...templateInput("ios"), roleDraft: hidden };
    // 새 id: 이전 레코드가 없어도(그래서 이어받을 base가 없어도) 정본의 숨겨진 role이 저장된다.
    const created = await saveUserTemplate(input);
    expect(created.roleDraft?.colors.main_header_color).toBe("#FF334455");
    expect(created.roleDraft?.uploads.splash?.[0]?.id).toBe("splash:upload:9");
    expect(created.mirrorSig).toBe(createMirrorSignature(userTemplateRecordToThemeDraft(created)));
    // 되읽어 전환 상황(Android 활성으로 열기)을 만들면 숨겨진 role이 투영된다.
    const read = (await getUserTemplate(created.id))!;
    const resolved = resolveRecordDraft({ platform: read.platform, templateId: read.templateId, draft: userTemplateRecordToThemeDraft(read), schema: read.schema, roleDraft: read.roleDraft, mirrorSig: read.mirrorSig }, { enabled: true });
    expect(resolved).toMatchObject({ ok: true });
    if (resolved.ok) expect(resolved.roleDraft?.colors.main_header_color).toBe("#FF334455");
    // 덮어쓰기: 이전 레코드와 무관하게 넘긴 정본이 저장된다(이전 숨겨진 값이 있었어도 새 정본이 전부다).
    const reset = await saveUserTemplate({ ...templateInput("ios", "#FF666666"), id: created.id, createdAt: created.createdAt, roleDraft: liftDraftFromPlatform(topLevel("ios", "#FF666666"), "ios").draft });
    expect(reset.roleDraft?.colors.main_title_color).toBe("#FF666666");
    expect(reset.roleDraft?.colors.main_header_color).toBeUndefined();
  });

  it("구버전 레코드(필드 없음)는 그대로 읽히고 normalizeUserTemplateRecord는 최상위 필드를 바꾸지 않는다", async () => {
    const legacy = { id: "user-template:legacy", ...templateInput("android"), createdAt: 1, updatedAt: 1 } as UserTemplateRecord;
    await withThemeDatabaseStore(themeDatabaseStores.userTemplates, "readwrite", (store) => store.put(legacy));
    const read = (await getUserTemplate("user-template:legacy"))!;
    expect(read.roleDraft).toBeUndefined();
    expect(read.schema).toBeUndefined();
    expect(read.colors).toEqual(legacy.colors);
    expect(read.candidateSelections).toEqual(legacy.candidateSelections);
    expect(read.bubbleEdits).toEqual({ geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {} });
    expect(normalizeUserTemplateRecord(read)).toEqual(read);
  });

  it("모르는 더 높은 schema의 레코드도 최상위 필드는 그대로 읽힌다(플래그 꺼짐 동작)", async () => {
    const saved = await saveUserTemplate(templateInput("ios"));
    await withThemeDatabaseStore(themeDatabaseStores.userTemplates, "readwrite", (store) => store.put({ ...saved, schema: 3, roleDraft: { future: true } }));
    const read = (await getUserTemplate(saved.id))!;
    expect(read.colors).toEqual(templateInput("ios").colors);
    expect(readRoleDraftFromRecord({ ...read, draft: userTemplateRecordToThemeDraft(read) })).toMatchObject({ ok: false, reason: "unsupported-schema" });
  });
});

it("round-trips optional role ownership while preserving legacy records", () => {
  const draft = createEmptyThemeDraft();
  draft.setBy = { chat_background_color: "operator" };
  const fields = buildRoleDraftFields(draft, "ios");
  const resolved = resolveRecordDraft({ draft, ...fields, templateId: "basic", platform: "ios" }, { enabled: true });
  expect(resolved.ok && resolved.roleDraft?.setBy?.chat_background_color).toBe("operator");
});
