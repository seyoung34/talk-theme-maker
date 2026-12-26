import { readAiProject, type AiProjectState } from "@/lib/theme/engineResult/aiProject";
import { themeDatabaseStores, withThemeDatabaseStore, withThemeDatabaseTransaction } from "@/lib/theme/localDatabase";
import { deleteThumbnail } from "@/lib/theme/preview/thumbnailStore";
import { stripVolatileUploadFields } from "@/lib/theme/project/state";
import type {
  EditorActiveSystemTemplate,
  EditorActiveUserTemplate,
  EditorMode,
  EditorSystemTemplateMetadata,
  ThemeDraft,
} from "@/lib/theme/project/draft";
import { buildRoleDraftFields, buildRoleDraftFieldsFromState, needsSideRoleDraft, readRoleDraftFromRecord, type RoleDraftRecordFields, type WithSideRoleDraft } from "@/lib/theme/role/persistence";
import { deleteRoleDraftSideRecords, readRoleDraftSideRecord, sideBinding, writeRoleDraftSideRecord } from "@/lib/theme/role/sideRecord";
import type { ThemeTemplateId } from "@/lib/theme/templates";
import type { ThemePlatform, ThemeSection, ThemeSlotGroup } from "@/lib/theme/types";

/**
 * 편집기 자동 저장 레코드.
 *
 * 로그인·충전 왕복 복구(`EditorRecoveryDraft`)와 형태가 비슷하지만 목적과 수명주기가 다르다.
 * 복구 레코드는 사용자가 의도적으로 화면을 떠날 때 `resumeToken`과 함께 한 번 저장되고 돌아오면
 * 소비된다. 이 레코드는 편집 중 계속 갱신되며, 사용자가 명시적으로 이어할지 결정하기 전에는
 * 적용되지 않는다. 그래서 store와 id를 분리해 서로 덮어쓰거나 지우지 않게 한다.
 */
export type EditorAutosaveDraft = RoleDraftRecordFields & {
  id: `editor-autosave:${EditorMode}`;
  version: 1;
  aiProject?: AiProjectState;
  mode: EditorMode;
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
  source: {
    templateId: ThemeTemplateId;
    platform: ThemePlatform;
    /** 복원 여부를 묻는 화면에서 "무엇을 이어하는지" 보여주기 위한 이름. */
    templateName: string;
    activeUserTemplate?: EditorActiveUserTemplate;
    activeSystemTemplate?: EditorActiveSystemTemplate;
    systemTemplateBundleId?: string;
    /** 내 템플릿 작업의 시작 시스템 템플릿 bundle(집계용 출처). 없으면 출처 미기록이다. */
    sourceSystemTemplateBundleId?: string;
  };
  editor: {
    activeSection: ThemeSection;
    activeGroup: ThemeSlotGroup;
    selectedSlotId?: string;
    /** 관리자 모드에서 저장 전 편집 중인 시스템 템플릿 메타데이터. 일반 사용자 편집에는 없다. */
    systemTemplateMetadata?: EditorSystemTemplateMetadata;
  };
  /**
   * 구형 최상위 필드(슬롯 키). 활성 플랫폼 투영으로 계속 쓴다. 같은 레코드의 `roleDraft`/`mirrorSig`는
   * 쓸 때마다 이 값에서 다시 만들어지므로 입력으로 넘길 필요가 없다(넘겨도 덮어쓴다).
   */
  draft: ThemeDraft;
};

export type EditorAutosaveInput = Omit<EditorAutosaveDraft, "id" | "version" | "createdAt" | "updatedAt" | "expiresAt">;

/** 복구 레코드와 같은 보관 기간을 쓴다. 그보다 오래된 초안은 사용자도 맥락을 잃는다. */
export const autosaveDraftTtlMs = 7 * 24 * 60 * 60 * 1000;

/**
 * 저장 공간이 부족한 경우. 이미지가 여러 장 올라간 초안은 수백 MB가 될 수 있어 드물지 않다.
 * 조용히 실패하면 사용자는 저장되고 있다고 오해하므로 별도 타입으로 구분해 화면에 알린다.
 */
export class AutosaveQuotaExceededError extends Error {
  constructor() {
    super("autosave_quota_exceeded");
    this.name = "AutosaveQuotaExceededError";
  }
}

/**
 * 다른 탭이 먼저 저장한 경우 `stale`을 돌려주고 이 탭의 쓰기는 버린다.
 * MVP에서 자동 병합은 하지 않는다. 오래된 탭이 최신 초안을 덮는 쪽이 더 나쁘기 때문이다.
 */
export type AutosaveWriteResult = { status: "saved"; record: EditorAutosaveDraft } | { status: "stale" };

export function autosaveDraftId(mode: EditorMode): EditorAutosaveDraft["id"] {
  return `editor-autosave:${mode}`;
}

/**
 * 읽기 플래그가 켜져 있고 본 레코드에 쓸 수 있는 `roleDraft`가 없으면(구버전이 덮어썼다) 결속이 맞는 보조 레코드를 `sideRoleDraft`로 덧붙여 돌려준다.
 * 그 밖에는 본 레코드를 그대로 돌려준다(보조 레코드를 열지 않는다).
 */
export async function readAutosaveDraft(mode: EditorMode): Promise<WithSideRoleDraft<EditorAutosaveDraft> | null> {
  const record = await withThemeDatabaseStore<EditorAutosaveDraft | undefined>(
    themeDatabaseStores.editorAutosaveDrafts,
    "readonly",
    (store) => store.get(autosaveDraftId(mode)),
  );
  if (!record) return null;
  record.aiProject = readAiProject(record.aiProject);
  if (record.expiresAt <= Date.now()) {
    await clearAutosaveDraft(mode);
    return null;
  }
  if (!needsSideRoleDraft(record)) return record;
  const sideRoleDraft = await readRoleDraftSideRecord({ kind: "autosave", ownerId: record.id, binding: autosaveSideBinding(record) });
  return sideRoleDraft ? { ...record, sideRoleDraft } : record;
}

/**
 * `expectedUpdatedAt`은 이 탭이 마지막으로 확인한 레코드의 `updatedAt`이다.
 * `null`은 "레코드가 없어야 한다"는 뜻으로, 새로 시작했거나 방금 정리한 직후에 쓴다.
 * `startsNewWork`면 기존 레코드를 새 작업으로 교체한다. 식별 값이 우연히 같아도(둘 다 기본 템플릿) 숨겨진 role과 생성 시각을 이어받지 않는다.
 */
export async function writeAutosaveDraft(
  input: EditorAutosaveInput,
  expectedUpdatedAt: number | null,
  { startsNewWork = false }: { startsNewWork?: boolean } = {},
): Promise<AutosaveWriteResult> {
  const now = Date.now();
  const stateRoleDraft = input.roleDraft;
  const record: EditorAutosaveDraft = {
    ...input,
    // 만료되는 서명 URL은 저장하지 않는다. 다음 세션에서 죽은 주소를 그리게 된다.
    draft: { ...input.draft, uploads: stripVolatileUploadFields(input.draft.uploads) },
    // roleDraft/mirrorSig는 아래에서 이전 레코드(숨겨진 role)를 보고 다시 만든다. 호출자가 넘긴 값은 쓰지 않는다.
    roleDraft: undefined,
    mirrorSig: undefined,
    id: autosaveDraftId(input.mode),
    version: 1,
    createdAt: now,
    updatedAt: now,
    expiresAt: now + autosaveDraftTtlMs,
  };

  let written = record;
  try {
    const outcome = await withThemeDatabaseTransaction<AutosaveWriteResult["status"]>(
      themeDatabaseStores.editorAutosaveDrafts,
      "readwrite",
      (store, setResult) => {
        const getRequest = store.get(record.id);
        getRequest.onsuccess = () => {
          const existing = getRequest.result as EditorAutosaveDraft | undefined;
          if (isStaleWrite(existing, expectedUpdatedAt)) {
            setResult("stale");
            return;
          }
          // 편집기가 정본을 들고 있으면(읽기 플래그 켬) 그 정본이 곧 저장할 값이다. 이전 레코드에서 숨겨진 role을 이어받지 않으므로
          // 초기화한 뒤의 첫 저장이 옛 숨겨진 값을 되살리지 않는다.
          // 정본이 없으면(플래그 꺼짐) 같은 작업을 이어 쓰는 경우에만 이전 레코드의 숨겨진 role을 이어받는다. 새 템플릿으로 교체하는 쓰기는 이어받지 않는다.
          if (stateRoleDraft) {
            written = { ...record, ...buildRoleDraftFieldsFromState(stateRoleDraft, record.draft, stripVolatileUploadFields) };
          } else {
            const base = existing && !startsNewWork && isSameWork(existing, record) ? readRoleDraftBase(existing) : undefined;
            written = { ...record, ...buildRoleDraftFields(record.draft, record.source.platform, base) };
          }
          // createdAt은 최초 저장 시각을 유지한다. "언제부터 편집 중인지"를 잃지 않기 위해서다.
          if (existing && !startsNewWork) written = { ...written, createdAt: existing.createdAt };
          store.put(written);
          setResult("saved");
        };
      },
    );

    if (outcome === "stale") return { status: "stale" };
    // 본 레코드를 쓴 **뒤에** 따로 쓰고 실패해도 삼킨다. 본 레코드의 결과·예외 모양은 보조 쪽 오류에 영향받지 않는다.
    await writeRoleDraftSideRecord({ kind: "autosave", ownerId: record.id, binding: autosaveSideBinding(written), roleDraft: written.roleDraft });
    return { status: "saved", record: written };
  } catch (error) {
    if (isQuotaExceeded(error)) throw new AutosaveQuotaExceededError();
    throw error;
  }
}

/**
 * 자동 저장 레코드를 지운다. `expectedUpdatedAt`을 넘기면 이 탭이 마지막으로 확인한 레코드일 때만 지우고,
 * 그 사이 다른 탭이 쓴 레코드면 그대로 두고 `stale`을 돌려준다. 확인과 삭제는 한 transaction이다.
 */
export async function clearAutosaveDraft(mode: EditorMode, condition?: { expectedUpdatedAt: number | null }): Promise<"cleared" | "stale"> {
  const outcome = await withThemeDatabaseTransaction<"cleared" | "stale">(themeDatabaseStores.editorAutosaveDrafts, "readwrite", (store, setResult) => {
    const remove = () => {
      store.delete(autosaveDraftId(mode));
      setResult("cleared");
    };
    if (!condition) { remove(); return; }
    const getRequest = store.get(autosaveDraftId(mode));
    getRequest.onsuccess = () => {
      if (isStaleWrite(getRequest.result as EditorAutosaveDraft | undefined, condition.expectedUpdatedAt)) setResult("stale");
      else remove();
    };
  });
  if (outcome === "stale") return "stale";
  // 숨겨진 role 값까지 함께 지운다(초기화·만료·정리). 실패해도 삼킨다: 고아는 결속 값이 달라 쓰이지 않는다.
  await deleteRoleDraftSideRecords("autosave", [autosaveDraftId(mode)]);
  await deleteThumbnail("local", autosaveDraftId(mode));
  return "cleared";
}

/**
 * 이어할지 묻는 화면에서 "무엇이 들어 있는지" 보여주기 위한 요약.
 * 사용자는 템플릿 이름만으로는 어느 쪽이 자기 작업인지 판단하기 어렵다.
 */
export function describeAutosaveDraft(record: EditorAutosaveDraft) {
  const { draft } = record;
  const uploadCount = Object.values(draft.uploads).reduce((total, entries) => total + (entries?.length ?? 0), 0);
  const colorCount = Object.values(draft.colors).filter((value) => Boolean(value)).length;
  const bubbleEditSlotIds = new Set([
    ...Object.keys(draft.bubbleGeometry),
    ...Object.keys(draft.bubbleMarkers),
    ...Object.keys(draft.bubbleInsets),
    ...Object.keys(draft.bubbleStretch),
    // 반전만 한 슬롯도 편집이다. 이 필드가 없는 예전 레코드도 그대로 읽혀야 하므로 기본값을 둔다.
    ...Object.keys(draft.bubbleFlipX ?? {}),
  ]);

  return { uploadCount, colorCount, bubbleEditCount: bubbleEditSlotIds.size };
}

/**
 * 보조 레코드 결속 값: `createdAt` + 작업 식별 값(아래 `isSameWork`가 가르는 값과 같다). 구버전은 이 값을 자기 작업 것으로 다시 쓰므로
 * 구버전이 다른 작업으로 교체하면 불일치가 되어 옛 숨겨진 값이 붙지 않는다.
 */
function autosaveSideBinding(record: Pick<EditorAutosaveDraft, "createdAt" | "source">) {
  const { source } = record;
  return sideBinding.createdAt(record.createdAt, [source.templateId, source.activeUserTemplate?.id, source.activeSystemTemplate?.id, source.systemTemplateBundleId]);
}

/** 같은 작업(같은 템플릿·같은 내 템플릿·같은 시스템 템플릿)을 이어 쓰는가. */
function isSameWork(existing: EditorAutosaveDraft, next: EditorAutosaveDraft) {
  return existing.source.templateId === next.source.templateId
    && existing.source.activeUserTemplate?.id === next.source.activeUserTemplate?.id
    && existing.source.activeSystemTemplate?.id === next.source.activeSystemTemplate?.id
    && (existing.source.systemTemplateBundleId ?? null) === (next.source.systemTemplateBundleId ?? null);
}

function readRoleDraftBase(existing: EditorAutosaveDraft) {
  const read = readRoleDraftFromRecord({ ...existing, platform: existing.source.platform, templateId: existing.source.templateId });
  return read.ok ? read.roleDraft : undefined;
}

export function isStaleWrite(existing: EditorAutosaveDraft | undefined, expectedUpdatedAt: number | null) {
  // 레코드가 없어야 하는데 있으면 다른 탭이 만들었다는 뜻이다.
  if (!existing) return false;
  if (expectedUpdatedAt === null) return true;
  return existing.updatedAt !== expectedUpdatedAt;
}

export function isQuotaExceeded(error: unknown) {
  if (typeof DOMException !== "undefined" && error instanceof DOMException) {
    return error.name === "QuotaExceededError";
  }
  return typeof error === "object" && error !== null && "name" in error && (error as { name?: unknown }).name === "QuotaExceededError";
}
