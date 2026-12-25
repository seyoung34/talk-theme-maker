// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAutosaveDraft,
  readAutosaveDraft,
  writeAutosaveDraft,
  type EditorAutosaveDraft,
  type EditorAutosaveInput,
} from "@/lib/theme/project/autosaveDraft";
import { deleteLocalUserThemeData } from "@/lib/theme/project/deleteLocalUserData";
import { createEmptyThemeDraft, type ThemeDraft } from "@/lib/theme/project/draft";
import { clearRecoveryDraft, readRecoveryDraft, saveRecoveryDraft } from "@/lib/theme/project/recoveryDraft";
import { openThemeDatabase, themeDatabaseName, themeDatabaseStores, withThemeDatabaseStore } from "@/lib/theme/localDatabase";
import * as persistenceModule from "@/lib/theme/role/persistence";
import { resolveRecordDraft, userTemplateRecordToThemeDraft } from "@/lib/theme/role/persistence";
import { liftDraftFromPlatform, projectDraftToPlatform, createEmptyRoleDraft, type RoleDraft } from "@/lib/theme/role/projection";
import { allCanonicalRoles, isBubbleRole, roleToSlot, type CanonicalRole } from "@/lib/theme/role/registry";
import {
  deleteRoleDraftSideRecords,
  readRoleDraftSideRecord,
  sideBinding,
  sideRecordId,
  toSideRoleDraft,
  writeRoleDraftSideRecord,
  type RoleDraftSideRecord,
} from "@/lib/theme/role/sideRecord";
import { deleteUserTemplate, getUserTemplate, saveUserTemplate } from "@/lib/theme/userTemplates";
import type { ThemePlatform } from "@/lib/theme/types";

const flag = "NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED";
const androidOnly = "main_header_color" satisfies CanonicalRole; // Android에만 있는 role
const androidOnlyUpload = "splash" satisfies CanonicalRole;
const iosOnly = "chat_button_background_color" satisfies CanonicalRole; // iOS에만 있는 role
const slotId = (role: CanonicalRole, platform: ThemePlatform) => roleToSlot(role, platform)!.id;

function setFlag(on: boolean) {
  vi.stubEnv(flag, on ? "1" : "");
}

async function deleteDatabase() {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(themeDatabaseName);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve();
  });
}

async function databaseShape() {
  const database = await openThemeDatabase();
  const shape = { version: database.version, stores: [...database.objectStoreNames].sort() };
  database.close();
  return shape;
}

const getSide = (kind: "autosave" | "recovery" | "user-template", ownerId: string) =>
  withThemeDatabaseStore<RoleDraftSideRecord | undefined>(themeDatabaseStores.editorAutosaveDrafts, "readonly", (store) => store.get(sideRecordId(kind, ownerId)));

/** 자동 저장 보조 레코드의 결속 값: `createdAt` + 작업 식별 값(templateId, 내 템플릿 id, 시스템 템플릿 id, bundle id). */
const autosaveBinding = (createdAt: number, parts: readonly (string | undefined)[] = ["basic", undefined, undefined, undefined]) => sideBinding.createdAt(createdAt, parts);

const isSideKey = (key: unknown) => typeof key === "string" && key.startsWith("role-draft-side:");

/** 파일 없는 순수 데이터 업로드(fake-indexeddb는 File을 보존하지 않는다). */
const plainUpload = (id: string) => [{ id, source: "user" as const }];

/** 활성 플랫폼 슬롯 키 초안: 두 플랫폼 공통 role 색 하나 + 공통 role 업로드 하나. */
function topLevel(platform: ThemePlatform, color = "#FF111111"): ThemeDraft {
  const draft = createEmptyThemeDraft();
  draft.colors[slotId("main_title_color", platform)] = color;
  const bg = slotId("chat_background", platform);
  draft.uploads[bg] = plainUpload(`${bg}:upload:1`);
  draft.candidateSelections[bg] = `${bg}:upload:1`;
  return draft;
}

/** Android가 활성이고, Android 전용 값(숨겨짐 대상 아님)과 iOS 전용 값(숨겨짐)을 모두 가진 정본. */
function fullRoleDraft(): RoleDraft {
  const draft = liftDraftFromPlatform(topLevel("android"), "android").draft;
  draft.colors[androidOnly] = "#FF334455";
  draft.colors[iosOnly] = "#FF0A0B0C";
  draft.uploads[androidOnlyUpload] = plainUpload("splash:upload:9");
  return draft;
}

function autosaveInput(platform: ThemePlatform, roleDraft?: RoleDraft, draft?: ThemeDraft): EditorAutosaveInput {
  return {
    mode: "user",
    source: { templateId: "basic", platform, templateName: "기본 테마" },
    editor: { activeSection: "main", activeGroup: "background" },
    draft: draft ?? (roleDraft ? projectDraftToPlatform(roleDraft, platform).draft : topLevel(platform)),
    ...(roleDraft ? { roleDraft } : {}),
  };
}

/** 구버전 앱이 자동 저장을 다시 쓰는 동작: 최상위 필드·source만 바꾸고 `roleDraft`/`schema`/`mirrorSig`는 모른다. `createdAt`은 유지한다. */
async function oldBuildOverwriteAutosave(platform: ThemePlatform, draft: ThemeDraft, options: { recreate?: boolean } = {}) {
  const existing = await withThemeDatabaseStore<EditorAutosaveDraft | undefined>(themeDatabaseStores.editorAutosaveDrafts, "readonly", (store) => store.get("editor-autosave:user"));
  const now = Date.now();
  const rewritten = {
    id: "editor-autosave:user",
    version: 1,
    mode: "user",
    createdAt: options.recreate ? now + 1 : (existing?.createdAt ?? now),
    updatedAt: now + 2,
    expiresAt: now + 100_000,
    source: { templateId: "basic", platform, templateName: "기본 테마" },
    editor: { activeSection: "main", activeGroup: "background" },
    draft,
  };
  await withThemeDatabaseStore(themeDatabaseStores.editorAutosaveDrafts, "readwrite", (store) => store.put(rewritten));
}

function resolve(record: Awaited<ReturnType<typeof readAutosaveDraft>>, enabled = true) {
  const r = record!;
  return resolveRecordDraft(
    { platform: r.source.platform, templateId: r.source.templateId, draft: r.draft, schema: r.schema, roleDraft: r.roleDraft, mirrorSig: r.mirrorSig, sideRoleDraft: r.sideRoleDraft },
    { enabled },
  );
}

beforeEach(async () => {
  setFlag(true);
  await clearAutosaveDraft("user");
  await clearRecoveryDraft("user");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------

describe("toSideRoleDraft: 줄여도 읽기 결과가 같다", () => {
  /** 모든 role에 값을 둔 정본(색·선택·업로드·말풍선 값·반전·shadow·legacy). */
  function everythingDraft(): RoleDraft {
    const draft = createEmptyRoleDraft();
    for (const role of allCanonicalRoles()) {
      draft.colors[role] = "#FF123456";
      draft.selections[role] = `${role}:base`;
      draft.uploads[role] = plainUpload(`${role}:upload:1`);
      draft.remoteUploadRefs[role] = [{ id: `${role}:remote:1` } as never];
      draft.bubble.flipX[role] = true;
      if (isBubbleRole(role)) {
        draft.bubble.geometry[role] = { markers: undefined } as never;
        draft.bubble.legacy = { ...draft.bubble.legacy, [role]: { platform: "android", markers: undefined } as never };
      }
    }
    draft.shadow = { main_title_color: { role: "main_title_color", value: "#FF999999" } };
    return draft;
  }

  it("활성 플랫폼이 바뀌어도(어느 쪽으로 덮어써도) base가 전체일 때와 같은 결과를 낸다", () => {
    const full = everythingDraft();
    const reduced = toSideRoleDraft(full);
    for (const platform of ["android", "ios"] as const) {
      // 구버전이 최상위만 쓴 것: 그 플랫폼의 투영(+ 값이 비어 있는 경우까지 보려고 일부 키를 지운 것)
      const projected = projectDraftToPlatform(full, platform).draft;
      const thinned: ThemeDraft = { ...projected, colors: Object.fromEntries(Object.entries(projected.colors).filter((_, index) => index % 2 === 0)) };
      for (const top of [projected, thinned, createEmptyThemeDraft()]) {
        const withFull = liftDraftFromPlatform(top, platform, full).draft;
        const withReduced = liftDraftFromPlatform(top, platform, reduced).draft;
        // lift는 designs/decorationSources를 최상위로 바꾸고, 보조에서 줄인 항목은 최상위가 채우는 항목뿐이다.
        expect(withReduced).toEqual(withFull);
      }
    }
  });

  it("두 플랫폼에서 모두 보이는 role은 빼고 한쪽 전용 role과 shadow만 남긴다", () => {
    const reduced = toSideRoleDraft(everythingDraft());
    expect(reduced.colors.main_title_color).toBeUndefined(); // 공통
    expect(reduced.colors[androidOnly]).toBe("#FF123456");
    expect(reduced.colors[iosOnly]).toBe("#FF123456");
    expect(reduced.uploads[androidOnlyUpload]).toBeDefined();
    expect(reduced.uploads.chat_background).toBeUndefined();
    expect(reduced.shadow?.main_title_color?.value).toBe("#FF999999");
    expect(reduced.bubble.designs).toEqual({});
    expect(reduced.bubble.decorationSources).toEqual({});
  });
});

// ---------------------------------------------------------------------------

describe("쓰기: 자동 저장·복구 초안·내 템플릿", () => {
  it("플래그가 켜져 있으면 본 레코드를 쓴 뒤 결속 값과 함께 줄인 roleDraft를 보조 store에 둔다", async () => {
    const written = await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    if (written.status !== "saved") throw new Error();
    const side = await getSide("autosave", "editor-autosave:user");
    expect(side?.binding).toBe(autosaveBinding(written.record.createdAt));
    expect(side?.roleDraft.colors[iosOnly]).toBe("#FF0A0B0C");
    expect(side?.roleDraft.colors[androidOnly]).toBe("#FF334455");
    expect(side?.roleDraft.colors.main_title_color).toBeUndefined();
    // 본 레코드는 지금과 같다: roleDraft·mirrorSig·schema를 그대로 가진다.
    const main = await withThemeDatabaseStore<EditorAutosaveDraft>(themeDatabaseStores.editorAutosaveDrafts, "readonly", (store) => store.get("editor-autosave:user"));
    expect(main.schema).toBe(2);
    expect(main.roleDraft?.colors[iosOnly]).toBe("#FF0A0B0C");
    expect(main.mirrorSig).toBeTruthy();
  });

  it("복구 초안·내 템플릿도 같은 방식으로 쓴다", async () => {
    const recovery = await saveRecoveryDraft({
      editor: { mode: "user", templateId: "basic", platform: "android", activeSection: "main", activeGroup: "background" },
      draft: { ...projectDraftToPlatform(fullRoleDraft(), "android").draft },
      roleDraft: fullRoleDraft(),
      exportOptions: { exportMode: "project", name: "x" },
      resume: { reason: "login_required" },
    });
    expect((await getSide("recovery", recovery.id))?.binding).toBe(sideBinding.resumeToken(recovery.resume.token));

    const saved = await saveUserTemplate(templateInput("android", fullRoleDraft()));
    const side = await getSide("user-template", saved.id);
    expect(side?.binding).toBe(sideBinding.createdAt(saved.createdAt));
    expect(side?.roleDraft.colors[iosOnly]).toBe("#FF0A0B0C");
    await deleteUserTemplate(saved.id);
  });

  it("플래그가 꺼져 있으면 보조 키에 대한 접근은 삭제(고아 정리)뿐이고 만들기·읽기는 없다", async () => {
    await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null); // 플래그 켬일 때 만든 보조 레코드
    setFlag(false);
    const putSpy = vi.spyOn(IDBObjectStore.prototype, "put");
    const getSpy = vi.spyOn(IDBObjectStore.prototype, "get");
    const deleteSpy = vi.spyOn(IDBObjectStore.prototype, "delete");
    const saved = await saveUserTemplate(templateInput("android", fullRoleDraft()));
    await getUserTemplate(saved.id);
    await readAutosaveDraft("user");
    await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), (await readAutosaveDraft("user"))!.updatedAt);
    await deleteUserTemplate(saved.id);
    await clearAutosaveDraft("user");
    const puts = putSpy.mock.calls.map(([record]) => (record as { id?: string }).id).filter(isSideKey);
    const gets = getSpy.mock.calls.map(([key]) => key).filter(isSideKey);
    const deletes = deleteSpy.mock.calls.map(([key]) => key).filter(isSideKey);
    vi.restoreAllMocks();
    expect(puts).toEqual([]);
    expect(gets).toEqual([]);
    expect(deletes.length).toBeGreaterThan(0); // 삭제 경로만 보조 키를 연다
    expect(await getSide("autosave", "editor-autosave:user")).toBeUndefined();
  });

  it("플래그가 꺼져 있으면 보조 레코드를 만들지 않는다(본 레코드는 지금과 같다, 보조 키 접근 자체가 없다)", async () => {
    await deleteDatabase();
    setFlag(false);
    const putSpy = vi.spyOn(IDBObjectStore.prototype, "put");
    const getSpy = vi.spyOn(IDBObjectStore.prototype, "get");
    const written = await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    expect(written.status).toBe("saved");
    await saveRecoveryDraft({
      editor: { mode: "user", templateId: "basic", platform: "android", activeSection: "main", activeGroup: "background" },
      draft: topLevel("android"),
      exportOptions: { exportMode: "project", name: "x" },
      resume: { reason: "login_required" },
    });
    const saved = await saveUserTemplate(templateInput("android", fullRoleDraft()));
    await getUserTemplate(saved.id);
    await readAutosaveDraft("user");
    const touchedSideKeys = [...putSpy.mock.calls.map(([record]) => (record as { id?: string }).id), ...getSpy.mock.calls.map(([key]) => key)].filter(isSideKey);
    expect(touchedSideKeys).toEqual([]);
    vi.restoreAllMocks();
    expect(await getSide("autosave", "editor-autosave:user")).toBeUndefined();
    expect(saved.roleDraft?.colors[iosOnly]).toBe("#FF0A0B0C"); // 본 레코드의 roleDraft는 그대로 쓴다.
    await deleteUserTemplate(saved.id);
  });

  it("숨겨질 값이 하나도 없으면 보조 레코드를 두지 않고 이전 것도 지운다(지운 값이 되살아나지 않는다)", async () => {
    await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    expect(await getSide("autosave", "editor-autosave:user")).toBeDefined();
    const bare = liftDraftFromPlatform(topLevel("android"), "android").draft;
    const next = await writeAutosaveDraft(autosaveInput("android", bare), (await readAutosaveDraft("user"))!.updatedAt);
    expect(next.status).toBe("saved");
    expect(await getSide("autosave", "editor-autosave:user")).toBeUndefined();
  });

  it("stale로 거절된 쓰기는 보조 레코드도 바꾸지 않는다", async () => {
    await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    const before = await getSide("autosave", "editor-autosave:user");
    const stale = await writeAutosaveDraft(autosaveInput("android", liftDraftFromPlatform(topLevel("android"), "android").draft), 12345);
    expect(stale.status).toBe("stale");
    expect(await getSide("autosave", "editor-autosave:user")).toEqual(before);
  });
});

function templateInput(platform: ThemePlatform, roleDraft?: RoleDraft) {
  const draft = roleDraft ? projectDraftToPlatform(roleDraft, platform).draft : topLevel(platform);
  return {
    name: "내 템플릿",
    templateId: "basic" as const,
    platform,
    colors: draft.colors,
    uploads: draft.uploads,
    candidateSelections: draft.candidateSelections,
    bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, flipX: {} },
    sourceSystemTemplateBundleId: null,
    ...(roleDraft ? { roleDraft } : {}),
  };
}

// ---------------------------------------------------------------------------

describe("읽기: 구버전이 본 레코드를 덮어쓴 경우", () => {
  it("본 레코드 최상위(활성 플랫폼)가 이기고 보조 레코드의 숨겨진 role이 보존된다", async () => {
    await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    // 구버전: 같은 플랫폼에서 최상위만 편집하고 저장
    const edited = projectDraftToPlatform(fullRoleDraft(), "android").draft;
    edited.colors[slotId("main_title_color", "android")] = "#FF999999";
    await oldBuildOverwriteAutosave("android", edited);

    const record = await readAutosaveDraft("user");
    expect(record?.roleDraft).toBeUndefined();
    expect(record?.sideRoleDraft?.colors[iosOnly]).toBe("#FF0A0B0C");
    const resolved = resolve(record);
    expect(resolved).toMatchObject({ ok: true, via: "side" });
    if (!resolved.ok) throw new Error();
    expect(resolved.roleDraft?.colors.main_title_color).toBe("#FF999999"); // 구버전 편집(활성 플랫폼)
    expect(resolved.roleDraft?.colors[iosOnly]).toBe("#FF0A0B0C"); // 숨겨진 role 보존
    expect(resolved.roleDraft?.colors[androidOnly]).toBe(edited.colors[slotId(androidOnly, "android")]);
  });

  it("구버전이 다른 플랫폼으로 덮어써도(Android 저장 -> iOS로 덮어씀) 이전 활성 플랫폼 전용 값이 남는다", async () => {
    await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    const iosTop = topLevel("ios", "#FF222222");
    await oldBuildOverwriteAutosave("ios", iosTop);

    const resolved = resolve(await readAutosaveDraft("user"));
    if (!resolved.ok) throw new Error();
    expect(resolved.via).toBe("side");
    expect(resolved.roleDraft?.colors.main_title_color).toBe("#FF222222");
    // 이전에 Android 활성이라 최상위에 있었던 Android 전용 값도, iOS 전용 값도 모두 보존된다.
    expect(resolved.roleDraft?.colors[androidOnly]).toBe("#FF334455");
    expect(resolved.roleDraft?.uploads[androidOnlyUpload]?.[0]?.id).toBe("splash:upload:9");
    expect(resolved.roleDraft?.colors[iosOnly]).toBeUndefined(); // iOS 최상위가 iOS 활성 값의 정본이므로 비어 있으면 비운다
  });

  it("보조 레코드가 없으면 지금과 같다(최상위에서 올린다)", async () => {
    await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    await deleteRoleDraftSideRecords("autosave", ["editor-autosave:user"]);
    await oldBuildOverwriteAutosave("android", projectDraftToPlatform(fullRoleDraft(), "android").draft);
    const resolved = resolve(await readAutosaveDraft("user"));
    expect(resolved).toMatchObject({ ok: true, via: "lifted" });
    if (resolved.ok) expect(resolved.roleDraft?.colors[iosOnly]).toBeUndefined();
  });

  it("본 레코드가 지워졌다 다시 만들어졌으면(구버전의 초기화 뒤 새 편집) 옛 보조 레코드는 쓰지 않는다", async () => {
    await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    await oldBuildOverwriteAutosave("android", topLevel("android"), { recreate: true });
    const record = await readAutosaveDraft("user");
    expect(record?.sideRoleDraft).toBeUndefined();
    const resolved = resolve(record);
    expect(resolved).toMatchObject({ ok: true, via: "lifted" });
    if (resolved.ok) expect(resolved.roleDraft?.colors[iosOnly]).toBeUndefined();
  });

  it("구버전이 같은 createdAt인 채로 다른 작업(템플릿·내 템플릿·시스템 템플릿)으로 교체해 쓰면 옛 숨겨진 값은 붙지 않는다", async () => {
    await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    const replaceWork = async (source: Record<string, unknown>) => {
      const main = await withThemeDatabaseStore<EditorAutosaveDraft>(themeDatabaseStores.editorAutosaveDrafts, "readonly", (store) => store.get("editor-autosave:user"));
      const rewritten: Record<string, unknown> = { ...main, source: { ...main.source, ...source } };
      delete rewritten.schema;
      delete rewritten.roleDraft;
      delete rewritten.mirrorSig;
      await withThemeDatabaseStore(themeDatabaseStores.editorAutosaveDrafts, "readwrite", (store) => store.put(rewritten));
      return readAutosaveDraft("user");
    };
    expect((await replaceWork({ templateId: "dark" }))?.sideRoleDraft).toBeUndefined();
    expect((await replaceWork({ templateId: "basic", activeUserTemplate: { id: "user-template:other", name: "x" } }))?.sideRoleDraft).toBeUndefined();
    expect((await replaceWork({ activeUserTemplate: undefined, activeSystemTemplate: { id: "system-template:s1", name: "s", visibility: "public" } }))?.sideRoleDraft).toBeUndefined();
    expect((await replaceWork({ activeSystemTemplate: undefined, systemTemplateBundleId: "bundle-1" }))?.sideRoleDraft).toBeUndefined();
    // 같은 작업이면 붙는다(위 변경을 되돌린다).
    expect((await replaceWork({ templateId: "basic", activeUserTemplate: undefined, activeSystemTemplate: undefined, systemTemplateBundleId: undefined }))?.sideRoleDraft).toBeDefined();
  });

  it("본 레코드에 쓸 수 있는 roleDraft가 있으면 그것이 이기고 보조 레코드는 열지도 않는다", async () => {
    await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    const record = await readAutosaveDraft("user");
    expect(record?.sideRoleDraft).toBeUndefined();
    expect(resolve(record)).toMatchObject({ ok: true, via: "roleDraft" });
  });

  it("mirrorSig가 불일치하면(roleDraft는 남고 최상위만 바뀜) 기존 merged 규칙 그대로다(보조 레코드는 쓰지 않는다)", async () => {
    await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    const main = await withThemeDatabaseStore<EditorAutosaveDraft>(themeDatabaseStores.editorAutosaveDrafts, "readonly", (store) => store.get("editor-autosave:user"));
    const edited = { ...main.draft, colors: { ...main.draft.colors, [slotId("main_title_color", "android")]: "#FF999999" } };
    await withThemeDatabaseStore(themeDatabaseStores.editorAutosaveDrafts, "readwrite", (store) => store.put({ ...main, draft: edited }));
    const record = await readAutosaveDraft("user");
    expect(record?.sideRoleDraft).toBeUndefined();
    const resolved = resolve(record);
    expect(resolved).toMatchObject({ ok: true, via: "merged" });
    if (resolved.ok) expect(resolved.roleDraft?.colors[iosOnly]).toBe("#FF0A0B0C");
  });

  it("본 레코드가 없고 보조 레코드만 남았으면 아무것도 복원하지 않는다(고아)", async () => {
    await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    await withThemeDatabaseStore<undefined>(themeDatabaseStores.editorAutosaveDrafts, "readwrite", (store) => store.delete("editor-autosave:user"));
    expect(await getSide("autosave", "editor-autosave:user")).toBeDefined();
    expect(await readAutosaveDraft("user")).toBeNull();
    // 같은 id로 새 본 레코드가 생겨도(구버전의 새 편집) 결속이 달라 옛 값이 붙지 않는다.
    await oldBuildOverwriteAutosave("android", topLevel("android"), { recreate: true });
    expect((await readAutosaveDraft("user"))?.sideRoleDraft).toBeUndefined();
  });

  it("플래그가 꺼져 있으면 보조 레코드를 읽지 않는다(레코드·읽기 결과가 지금과 같다)", async () => {
    await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    await oldBuildOverwriteAutosave("android", projectDraftToPlatform(fullRoleDraft(), "android").draft);
    setFlag(false);
    const getSpy = vi.spyOn(IDBObjectStore.prototype, "get");
    const record = await readAutosaveDraft("user");
    expect(record?.sideRoleDraft).toBeUndefined();
    expect(getSpy.mock.calls.filter(([key]) => String(key).startsWith("autosave:"))).toHaveLength(0);
    const resolved = resolveRecordDraft({ platform: "android", templateId: "basic", draft: record!.draft, schema: record!.schema, roleDraft: record!.roleDraft, sideRoleDraft: await readRoleDraftSideRecord({ kind: "autosave", ownerId: "editor-autosave:user", binding: "x" }) });
    expect(resolved).toMatchObject({ ok: true, via: "legacy-fields" });
  });

  it("모르는 더 높은 schema의 본 레코드는 보조 레코드를 읽지 않고 기존처럼 거부된다", async () => {
    await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    const main = await withThemeDatabaseStore<EditorAutosaveDraft>(themeDatabaseStores.editorAutosaveDrafts, "readonly", (store) => store.get("editor-autosave:user"));
    await withThemeDatabaseStore(themeDatabaseStores.editorAutosaveDrafts, "readwrite", (store) => store.put({ ...main, schema: 3 }));
    const record = await readAutosaveDraft("user");
    expect(record?.sideRoleDraft).toBeUndefined();
    expect(resolve(record)).toMatchObject({ ok: false, reason: "unsupported-schema" });
  });

  it("보조 레코드가 깨졌거나(모양·스키마) 읽기에 실패해도 던지지 않고 없는 것처럼 읽는다", async () => {
    await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    await oldBuildOverwriteAutosave("android", projectDraftToPlatform(fullRoleDraft(), "android").draft);
    const side = (await getSide("autosave", "editor-autosave:user"))!;
    const put = (record: unknown) => withThemeDatabaseStore(themeDatabaseStores.editorAutosaveDrafts, "readwrite", (store) => store.put(record as { id: string }));
    await put({ ...side, roleDraft: { schema: 2 } });
    expect((await readAutosaveDraft("user"))?.sideRoleDraft).toBeUndefined();
    await put({ ...side, sideSchema: 2 });
    expect((await readAutosaveDraft("user"))?.sideRoleDraft).toBeUndefined();
    await put(side);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const originalGet = IDBObjectStore.prototype.get;
    vi.spyOn(IDBObjectStore.prototype, "get").mockImplementation(function (this: IDBObjectStore, key) {
      if (isSideKey(key)) throw new DOMException("boom", "UnknownError");
      return originalGet.call(this, key);
    });
    expect(await readRoleDraftSideRecord({ kind: "autosave", ownerId: "editor-autosave:user", binding: side.binding })).toBeUndefined();
    expect((await readAutosaveDraft("user"))?.draft).toBeDefined(); // 본 레코드 읽기는 그대로
  });
});

describe.each([["꺼짐(기본)", false], ["켜짐", true]])("시스템 템플릿 양쪽 variant 합침(roleMerge, 3a) 자동 저장과의 공존: SYSTEM_TEMPLATE_SWITCH %s", (_label, switchOn) => {
  const roleMerge = { variantIds: { android: "system-template:a", ios: "system-template:i" }, conflicts: [] };
  const activeSystemTemplate = (extra: Record<string, unknown> = {}) => ({
    id: "system-template:a", bundleId: "bundle-1", title: "시스템", tags: [], status: "published", visibility: "public", pricingType: "free", createdAt: 1, ...extra,
  });
  const mergedInput = (): EditorAutosaveInput => ({
    ...autosaveInput("android", fullRoleDraft()),
    source: { templateId: "basic", platform: "android", templateName: "시스템", activeSystemTemplate: activeSystemTemplate({ roleMerge }) as never, systemTemplateBundleId: "bundle-1" },
  });

  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SYSTEM_TEMPLATE_SWITCH_ENABLED", switchOn ? "1" : "");
  });

  it("roleMerge가 있는 자동 저장도 보조 레코드를 쓰고 본 레코드의 roleMerge는 그대로 둔다", async () => {
    const written = await writeAutosaveDraft(mergedInput(), null);
    if (written.status !== "saved") throw new Error();
    const main = await withThemeDatabaseStore<EditorAutosaveDraft>(themeDatabaseStores.editorAutosaveDrafts, "readonly", (store) => store.get("editor-autosave:user"));
    expect(main.source.activeSystemTemplate?.roleMerge).toEqual(roleMerge);
    const side = await getSide("autosave", "editor-autosave:user");
    expect(side?.binding).toBe(autosaveBinding(written.record.createdAt, ["basic", undefined, "system-template:a", "bundle-1"]));
    expect(side?.roleDraft.colors[iosOnly]).toBe("#FF0A0B0C");
  });

  it("구버전이 roleMerge를 모르고 같은 시스템 템플릿으로 덮어써도(roleMerge 유실) 숨겨진 role이 보존된다", async () => {
    await writeAutosaveDraft(mergedInput(), null);
    const main = await withThemeDatabaseStore<EditorAutosaveDraft>(themeDatabaseStores.editorAutosaveDrafts, "readonly", (store) => store.get("editor-autosave:user"));
    const withoutMerge = { ...(main.source.activeSystemTemplate as Record<string, unknown>) };
    delete withoutMerge.roleMerge;
    const rewritten: Record<string, unknown> = { ...main, source: { ...main.source, activeSystemTemplate: withoutMerge } };
    delete rewritten.schema;
    delete rewritten.roleDraft;
    delete rewritten.mirrorSig;
    await withThemeDatabaseStore(themeDatabaseStores.editorAutosaveDrafts, "readwrite", (store) => store.put(rewritten));
    const record = await readAutosaveDraft("user");
    expect(record?.sideRoleDraft?.colors[iosOnly]).toBe("#FF0A0B0C");
    const resolved = resolve(record);
    expect(resolved).toMatchObject({ ok: true, via: "side" });
  });

  it("구버전이 같은 묶음의 다른 variant(다른 시스템 템플릿 id)로 교체해 쓰면 옛 숨겨진 값은 붙지 않는다", async () => {
    await writeAutosaveDraft(mergedInput(), null);
    const main = await withThemeDatabaseStore<EditorAutosaveDraft>(themeDatabaseStores.editorAutosaveDrafts, "readonly", (store) => store.get("editor-autosave:user"));
    const rewritten: Record<string, unknown> = { ...main, source: { ...main.source, activeSystemTemplate: activeSystemTemplate({ id: "system-template:i" }) } };
    delete rewritten.schema;
    delete rewritten.roleDraft;
    delete rewritten.mirrorSig;
    await withThemeDatabaseStore(themeDatabaseStores.editorAutosaveDrafts, "readwrite", (store) => store.put(rewritten));
    expect((await readAutosaveDraft("user"))?.sideRoleDraft).toBeUndefined();
  });

  it("롤백 없이 새 버전이 이어 쓰면 본 레코드의 roleDraft가 이기고 roleMerge·보조 레코드가 함께 유지된다", async () => {
    const first = await writeAutosaveDraft(mergedInput(), null);
    if (first.status !== "saved") throw new Error();
    const next = await writeAutosaveDraft(mergedInput(), first.record.updatedAt);
    expect(next.status).toBe("saved");
    const record = await readAutosaveDraft("user");
    expect(record?.sideRoleDraft).toBeUndefined();
    expect(record?.source.activeSystemTemplate?.roleMerge).toEqual(roleMerge);
    expect(resolve(record)).toMatchObject({ ok: true, via: "roleDraft" });
    expect(await getSide("autosave", "editor-autosave:user")).toBeDefined();
  });
});

describe("읽기: 복구 초안·내 템플릿", () => {
  it("복구 초안: 구버전이 덮어쓰면(토큰 유지) 보조 레코드의 숨겨진 role이 보존되고, 토큰이 다르면 쓰지 않는다", async () => {
    const recovery = await saveRecoveryDraft({
      editor: { mode: "user", templateId: "basic", platform: "android", activeSection: "main", activeGroup: "background" },
      draft: projectDraftToPlatform(fullRoleDraft(), "android").draft,
      roleDraft: fullRoleDraft(),
      exportOptions: { exportMode: "project", name: "x" },
      resume: { reason: "login_required" },
    });
    const overwritten = { ...recovery, schema: undefined, roleDraft: undefined, mirrorSig: undefined };
    delete (overwritten as Record<string, unknown>).schema;
    delete (overwritten as Record<string, unknown>).roleDraft;
    delete (overwritten as Record<string, unknown>).mirrorSig;
    await withThemeDatabaseStore(themeDatabaseStores.editorRecoveryDrafts, "readwrite", (store) => store.put(overwritten));
    const read = (await readRecoveryDraft("user", recovery.resume.token))!;
    const resolved = resolveRecordDraft({ platform: "android", templateId: "basic", draft: read.draft, schema: read.schema, roleDraft: read.roleDraft, mirrorSig: read.mirrorSig, sideRoleDraft: read.sideRoleDraft }, { enabled: true });
    expect(resolved).toMatchObject({ ok: true, via: "side" });
    if (resolved.ok) expect(resolved.roleDraft?.colors[iosOnly]).toBe("#FF0A0B0C");

    // 구버전이 새 토큰으로 다시 저장 -> 결속이 달라 보조 레코드는 쓰지 않는다.
    await withThemeDatabaseStore(themeDatabaseStores.editorRecoveryDrafts, "readwrite", (store) => store.put({ ...overwritten, resume: { ...recovery.resume, token: "another-token" } }));
    expect((await readRecoveryDraft("user", "another-token"))?.sideRoleDraft).toBeUndefined();
  });

  it("내 템플릿: 구버전이 같은 id로 덮어써도(createdAt 유지) 숨겨진 role이 보존되고, 지우고 새로 만들면 쓰지 않는다", async () => {
    const saved = await saveUserTemplate(templateInput("android", fullRoleDraft()));
    const stripped = { ...saved } as Record<string, unknown>;
    delete stripped.schema;
    delete stripped.roleDraft;
    delete stripped.mirrorSig;
    await withThemeDatabaseStore(themeDatabaseStores.userTemplates, "readwrite", (store) => store.put({ ...stripped, updatedAt: saved.updatedAt + 5 }));
    const read = (await getUserTemplate(saved.id))!;
    expect(read.roleDraft).toBeUndefined();
    const resolved = resolveRecordDraft({ platform: read.platform, templateId: read.templateId, draft: userTemplateRecordToThemeDraft(read), schema: read.schema, roleDraft: read.roleDraft, mirrorSig: read.mirrorSig, sideRoleDraft: read.sideRoleDraft }, { enabled: true });
    expect(resolved).toMatchObject({ ok: true, via: "side" });
    if (resolved.ok) expect(resolved.roleDraft?.colors[iosOnly]).toBe("#FF0A0B0C");

    await withThemeDatabaseStore(themeDatabaseStores.userTemplates, "readwrite", (store) => store.put({ ...stripped, createdAt: saved.createdAt + 99 }));
    expect((await getUserTemplate(saved.id))?.sideRoleDraft).toBeUndefined();

    await deleteUserTemplate(saved.id);
  });

  it("내 템플릿 목록은 보조 레코드를 읽지 않는다(카드 표시용)", async () => {
    const saved = await saveUserTemplate(templateInput("android", fullRoleDraft()));
    const getSpy = vi.spyOn(IDBObjectStore.prototype, "get");
    const { listUserTemplateRecords } = await import("@/lib/theme/userTemplates");
    await listUserTemplateRecords();
    expect(getSpy.mock.calls.filter(([key]) => String(key).startsWith("user-template:"))).toHaveLength(0);
    await deleteUserTemplate(saved.id);
  });
});

// ---------------------------------------------------------------------------

describe("삭제·초기화는 보조 레코드와 같은 의미로 움직인다", () => {
  it("자동 저장 정리(초기화·만료)가 보조 레코드를 함께 지운다", async () => {
    await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    await clearAutosaveDraft("user");
    expect(await getSide("autosave", "editor-autosave:user")).toBeUndefined();

    // 만료된 레코드를 읽을 때의 정리도 마찬가지다.
    await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    const main = await withThemeDatabaseStore<EditorAutosaveDraft>(themeDatabaseStores.editorAutosaveDrafts, "readonly", (store) => store.get("editor-autosave:user"));
    await withThemeDatabaseStore(themeDatabaseStores.editorAutosaveDrafts, "readwrite", (store) => store.put({ ...main, expiresAt: Date.now() - 1 }));
    expect(await readAutosaveDraft("user")).toBeNull();
    expect(await getSide("autosave", "editor-autosave:user")).toBeUndefined();
  });

  it("복구 초안 정리·내 템플릿 삭제가 보조 레코드를 함께 지우고, 다른 내 템플릿의 것은 남긴다", async () => {
    const recovery = await saveRecoveryDraft({
      editor: { mode: "user", templateId: "basic", platform: "android", activeSection: "main", activeGroup: "background" },
      draft: projectDraftToPlatform(fullRoleDraft(), "android").draft,
      roleDraft: fullRoleDraft(),
      exportOptions: { exportMode: "project", name: "x" },
      resume: { reason: "login_required" },
    });
    await clearRecoveryDraft("user");
    expect(await getSide("recovery", recovery.id)).toBeUndefined();

    const a = await saveUserTemplate(templateInput("android", fullRoleDraft()));
    const b = await saveUserTemplate({ ...templateInput("android", fullRoleDraft()), id: "user-template:other" });
    await deleteUserTemplate(a.id);
    expect(await getSide("user-template", a.id)).toBeUndefined();
    expect(await getSide("user-template", b.id)).toBeDefined();
    await deleteUserTemplate(b.id);
  });

  it("내 템플릿을 같은 id로 덮어쓰면 보조 레코드도 새 정본으로 바뀌고, 새 id로 저장하면 별도 보조 레코드가 생긴다", async () => {
    const first = await saveUserTemplate(templateInput("android", fullRoleDraft()));
    const reset = liftDraftFromPlatform(topLevel("android"), "android").draft;
    const overwritten = await saveUserTemplate({ ...templateInput("android", reset), id: first.id, createdAt: first.createdAt });
    expect(await getSide("user-template", overwritten.id)).toBeUndefined(); // 숨겨진 값이 없으므로 이전 것도 지운다
    const copy = await saveUserTemplate({ ...templateInput("android", fullRoleDraft()), id: "user-template:copy" });
    expect(await getSide("user-template", copy.id)).toBeDefined();
    expect(await getSide("user-template", first.id)).toBeUndefined();
    await deleteUserTemplate(copy.id);
    await deleteUserTemplate(first.id);
  });

  it("플래그가 꺼져 있어도 삭제는 이미 있는 보조 레코드를 지운다", async () => {
    await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    setFlag(false);
    await clearAutosaveDraft("user");
    expect(await getSide("autosave", "editor-autosave:user")).toBeUndefined();
  });

  it("없는 보조 레코드를 지워도 아무 일도 없다", async () => {
    await clearAutosaveDraft("user");
    await deleteRoleDraftSideRecords("user-template", ["user-template:none"]);
    expect(await getSide("user-template", "user-template:none")).toBeUndefined();
  });

  it("모든 로컬 사용자 데이터 삭제(store clear)가 보조 레코드도 함께 비운다", async () => {
    await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    const saved = await saveUserTemplate(templateInput("android", fullRoleDraft()));
    expect(await getSide("user-template", saved.id)).toBeDefined();
    await deleteLocalUserThemeData();
    expect(await getSide("autosave", "editor-autosave:user")).toBeUndefined();
    expect(await getSide("user-template", saved.id)).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------

describe("부분 쓰기·오류: 본 레코드 동작은 보조 쪽 오류에 영향받지 않는다", () => {
  function failSideWrites(error: DOMException) {
    const original = IDBObjectStore.prototype.put;
    return vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (this: IDBObjectStore, ...args) {
      if (isSideKey((args[0] as { id?: string } | undefined)?.id)) throw error;
      return original.apply(this, args);
    });
  }

  it("본 레코드는 성공하고 보조 쓰기가 용량 초과로 실패하면 던지지 않고 마지막으로 성공한 보조 레코드를 그대로 둔다", async () => {
    const first = await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    if (first.status !== "saved") throw new Error();
    const backup = await getSide("autosave", "editor-autosave:user");
    expect(backup).toBeDefined();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    failSideWrites(new DOMException("quota", "QuotaExceededError"));

    const changed = fullRoleDraft();
    changed.colors[iosOnly] = "#FF000001";
    const second = await writeAutosaveDraft(autosaveInput("android", changed), first.record.updatedAt);
    expect(second.status).toBe("saved"); // 본 레코드의 결과는 그대로
    const main = await readAutosaveDraft("user");
    expect(main?.roleDraft?.colors[iosOnly]).toBe("#FF000001"); // 본 레코드는 새 값
    // 마지막으로 성공한 백업은 지우지 않는다(지우면 이후 구버전 덮어쓰기에서 숨겨진 값이 통째로 사라진다).
    expect(await getSide("autosave", "editor-autosave:user")).toEqual(backup);
  });

  it("보조 쓰기가 실패한 뒤 구버전이 덮어써도 마지막 백업의 숨겨진 값이 복원된다(옛 값이 돌아올 수 있는 한계도 고정)", async () => {
    const first = await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    if (first.status !== "saved") throw new Error();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    failSideWrites(new DOMException("quota", "QuotaExceededError"));
    const changed = fullRoleDraft();
    changed.colors[iosOnly] = "#FF000001"; // 보조에는 기록되지 않은 새 값
    await writeAutosaveDraft(autosaveInput("android", changed), first.record.updatedAt);
    vi.restoreAllMocks();

    await oldBuildOverwriteAutosave("android", projectDraftToPlatform(changed, "android").draft);
    const resolved = resolve(await readAutosaveDraft("user"));
    expect(resolved).toMatchObject({ ok: true, via: "side" });
    // 숨겨진 값이 통째로 사라지지는 않는다. 다만 실패한 저장 사이에 바뀐 값은 옛 값으로 돌아온다(AGENTS.md의 한계).
    if (resolved.ok) expect(resolved.roleDraft?.colors[iosOnly]).toBe("#FF0A0B0C");
  });

  it("보조 레코드 삭제 자체가 필요한 경로(줄인 값이 빔)는 쓰기 실패 규칙과 달리 지운다", async () => {
    await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    const bare = liftDraftFromPlatform(topLevel("android"), "android").draft;
    await writeAutosaveDraft(autosaveInput("android", bare), (await readAutosaveDraft("user"))!.updatedAt);
    expect(await getSide("autosave", "editor-autosave:user")).toBeUndefined();
  });

  it("복구 초안·내 템플릿도 보조 쓰기가 실패해도 본 레코드 저장은 성공한다", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    failSideWrites(new DOMException("quota", "QuotaExceededError"));
    const recovery = await saveRecoveryDraft({
      editor: { mode: "user", templateId: "basic", platform: "android", activeSection: "main", activeGroup: "background" },
      draft: projectDraftToPlatform(fullRoleDraft(), "android").draft,
      roleDraft: fullRoleDraft(),
      exportOptions: { exportMode: "project", name: "x" },
      resume: { reason: "login_required" },
    });
    expect((await readRecoveryDraft("user", recovery.resume.token))?.roleDraft?.colors[iosOnly]).toBe("#FF0A0B0C");
    const saved = await saveUserTemplate(templateInput("android", fullRoleDraft()));
    expect((await getUserTemplate(saved.id))?.roleDraft?.colors[iosOnly]).toBe("#FF0A0B0C");
    await deleteUserTemplate(saved.id);
  });

  it("본 레코드 쓰기가 실패하면 지금처럼 그 오류로 실패하고 보조 레코드는 건드리지 않는다", async () => {
    const first = await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    if (first.status !== "saved") throw new Error();
    const sideBefore = await getSide("autosave", "editor-autosave:user");
    const original = IDBObjectStore.prototype.put;
    vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (this: IDBObjectStore, ...args) {
      if (!isSideKey((args[0] as { id?: string } | undefined)?.id) && this.name === themeDatabaseStores.editorAutosaveDrafts) throw new DOMException("quota", "QuotaExceededError");
      return original.apply(this, args);
    });
    // put이 콜백 안에서 던지면 트랜잭션이 중단되어 AbortError로 거부된다(용량 초과 변환은 본 코드의 기존 동작이고 autosaveDraft.test.ts가 덮는다).
    await expect(writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), first.record.updatedAt)).rejects.toBeDefined();
    vi.restoreAllMocks();
    expect(await getSide("autosave", "editor-autosave:user")).toEqual(sideBefore);
  });

  it("읽기 플래그 확인 자체가 던져도(process가 없는 번들) 본 레코드 저장·읽기는 그대로이고 보조 쪽은 꺼진 것으로 본다", async () => {
    vi.spyOn(persistenceModule, "isRoleDraftReadEnabled").mockImplementation(() => {
      throw new ReferenceError("process is not defined");
    });
    const written = await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    expect(written.status).toBe("saved");
    const saved = await saveUserTemplate(templateInput("android", fullRoleDraft()));
    expect((await getUserTemplate(saved.id))?.roleDraft?.colors[iosOnly]).toBe("#FF0A0B0C");
    vi.restoreAllMocks();
    expect(await getSide("autosave", "editor-autosave:user")).toBeUndefined();
    await deleteUserTemplate(saved.id);
  });

  it("writeRoleDraftSideRecord는 어떤 오류에서도 던지지 않는다", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    failSideWrites(new DOMException("denied", "SecurityError"));
    await expect(writeRoleDraftSideRecord({ kind: "autosave", ownerId: "x", binding: "b", roleDraft: fullRoleDraft() })).resolves.toBe("failed");
  });
});

// ---------------------------------------------------------------------------

describe("DB 호환 (구버전 앱이 같은 DB를 연다)", () => {
  it("DB version과 object store 목록이 보조 레코드 쓰기 전후로 같다(스키마 변경 없음)", async () => {
    await deleteDatabase();
    await withThemeDatabaseStore(themeDatabaseStores.userTemplates, "readonly", (store) => store.count()); // DB를 만든다
    const before = await databaseShape();
    await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    await saveUserTemplate(templateInput("android", fullRoleDraft()));
    expect(await getSide("autosave", "editor-autosave:user")).toBeDefined();
    expect(await databaseShape()).toEqual(before);
    // version을 명시해 같은 version으로 여는 구버전도 그대로 열린다.
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(themeDatabaseName, before.version);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    database.close();
  });

  it("구버전이 하는 id 조회(get)·덮어쓰기(put)·삭제(delete)는 보조 레코드를 보지도 건드리지도 않는다", async () => {
    await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    const sideBefore = await getSide("autosave", "editor-autosave:user");
    await oldBuildOverwriteAutosave("android", topLevel("android"));
    expect(await getSide("autosave", "editor-autosave:user")).toEqual(sideBefore);
    // 구버전의 초기화(자기 키만 삭제)는 보조 레코드를 남긴다 -> 결속 값이 달라 이후 쓰이지 않는다(위 "지워졌다 다시 만들어짐" 시나리오).
    await withThemeDatabaseStore<undefined>(themeDatabaseStores.editorAutosaveDrafts, "readwrite", (store) => store.delete("editor-autosave:user"));
    expect(await getSide("autosave", "editor-autosave:user")).toEqual(sideBefore);
  });

  it("다음 새 버전의 쓰기가 같은 키를 새 결속 값으로 덮어써 고아를 정리한다", async () => {
    await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    const orphan = await getSide("autosave", "editor-autosave:user");
    await withThemeDatabaseStore<undefined>(themeDatabaseStores.editorAutosaveDrafts, "readwrite", (store) => store.delete("editor-autosave:user"));
    await new Promise((resolve) => setTimeout(resolve, 5)); // createdAt(ms)이 달라지도록
    const next = await writeAutosaveDraft(autosaveInput("android", fullRoleDraft()), null);
    if (next.status !== "saved") throw new Error();
    const side = await getSide("autosave", "editor-autosave:user");
    expect(side?.binding).toBe(autosaveBinding(next.record.createdAt));
    expect(side?.binding).not.toBe(orphan?.binding);
  });
});
