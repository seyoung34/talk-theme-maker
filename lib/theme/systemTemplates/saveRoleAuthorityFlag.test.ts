import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { RoleDraft } from "@/lib/theme/role/projection";
import type { SystemRoleSaveResult, SystemTemplateSaveInput } from "@/lib/theme/systemTemplates/types";
import { RoleAuthorityConflictError, RoleAuthorityUnavailableError } from "@/lib/theme/systemTemplates/saveRoleAuthorityErrors";

const flag = "NEXT_PUBLIC_SYSTEM_ROLE_AUTHORITY_WRITE_ENABLED";
const bundleId = "22222222-3333-4444-8555-666666666666";
const variantId = "11111111-3333-4444-8555-666666666666";
const insertError = { message: "legacy-path-reached" };

describe("save() role authority flag branch", () => {
  let loaded: Mock<() => void>;
  let runRoleAuthoritySave: ReturnType<typeof vi.fn>;
  let legacyBundleWrites: Record<string, unknown>[];
  const result: SystemRoleSaveResult = { ok: true, appliedRoles: [], partial: { ok: ["android"], failed: [] }, roleDraftStale: false, skipped: [], newUpdatedAt: { android: "2026-12-01T00:00:00.000001+00:00" } };
  const roleDraft = {} as RoleDraft;

  async function load() {
    vi.resetModules();
    vi.doMock("@/lib/supabase/client", () => ({
      createClient: () => ({
        auth: { getUser: vi.fn(async () => ({ data: { user: { id: "admin-1" } }, error: null })) },
        from: vi.fn(() => ({
          select: vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle: vi.fn(async () => ({ data: null, error: null })) })) })),
          insert: vi.fn((payload: Record<string, unknown>) => {
            legacyBundleWrites.push(payload);
            return { select: vi.fn(() => ({ single: vi.fn(async () => ({ data: null, error: insertError })) })) };
          }),
          update: vi.fn((payload: Record<string, unknown>) => {
            legacyBundleWrites.push(payload);
            return { eq: vi.fn(() => ({ select: vi.fn(() => ({ single: vi.fn(async () => ({ data: null, error: insertError })) })) })) };
          }),
        })),
      }),
    }));
    vi.doMock("@/lib/theme/systemTemplates/saveRoleAuthority", () => {
      loaded();
      return { runRoleAuthoritySave };
    });
    return (await import("@/lib/theme/systemTemplates/supabaseRepository")).systemTemplateRepository;
  }

  function input(extra: Partial<SystemTemplateSaveInput> = {}): SystemTemplateSaveInput {
    return {
      title: "테스트 템플릿", baseTemplateId: "basic", platform: "android", status: "draft", visibility: "private", pricingType: "free", tags: [],
      overrides: { colors: {}, uploads: {}, candidateSelections: {}, bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, designs: {} } },
      ...extra,
    };
  }
  const existing = { bundleId, id: variantId, editorRoleDraft: roleDraft, editorBaseline: roleDraft };

  beforeEach(() => {
    loaded = vi.fn<() => void>();
    legacyBundleWrites = [];
    runRoleAuthoritySave = vi.fn(async () => ({
      result,
      bundle: { id: bundleId, title: "테스트 템플릿", description: null, status: "draft", visibility: "private", pricing_type: "free", price_amount: null, credit_cost: null, tags: [], created_at: "2026-08-22T00:00:00.000Z", updated_at: "2026-08-22T00:00:00.000Z" },
      activeRow: { id: variantId, bundle_id: bundleId, platform: "android", base_template_id: "basic", colors: { a: "#FF000000" }, candidate_selections: {}, bubble_edits: {}, upload_refs: {}, updated_at: "2026-12-01T00:00:00.000001+00:00" },
    }));
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.doUnmock("@/lib/theme/systemTemplates/saveRoleAuthority");
    vi.restoreAllMocks();
  });

  it("flag 0 (kill-switch) keeps the current save and never loads the orchestrator", async () => {
    vi.stubEnv(flag, "0");
    const repository = await load();
    await expect(repository.save(input(existing))).rejects.toBe(insertError);
    expect(loaded).not.toHaveBeenCalled();
    expect(runRoleAuthoritySave).not.toHaveBeenCalled();
  });

  it("default (unset flag) uses the role authority orchestrator when both editor fields are provided", async () => {
    const repository = await load();
    const record = await repository.save(input(existing));
    expect(record).toMatchObject({ id: variantId, bundleId, platform: "android", title: "테스트 템플릿" });
    expect(runRoleAuthoritySave).toHaveBeenCalledTimes(1);
    expect(legacyBundleWrites).toEqual([]);
  });

  it("flag on with only one editor field keeps the current save", async () => {
    vi.stubEnv(flag, "1");
    const repository = await load();
    await expect(repository.save(input({ editorRoleDraft: roleDraft }))).rejects.toBe(insertError);
    await expect(repository.save(input({ editorBaseline: roleDraft }))).rejects.toBe(insertError);
    expect(loaded).not.toHaveBeenCalled();
  });

  it("flag on with both editor fields saves through the orchestrator, returns the record and reports the rest via onSaveResult", async () => {
    vi.stubEnv(flag, "1");
    const repository = await load();
    const onSaveResult = vi.fn();
    const record = await repository.save(input({ ...existing, onSaveResult }));
    expect(record).toMatchObject({ id: variantId, bundleId, platform: "android", title: "테스트 템플릿" });
    expect(onSaveResult).toHaveBeenCalledWith(result);
    expect(onSaveResult.mock.calls[0][0]).not.toHaveProperty("record");
    expect(legacyBundleWrites).toEqual([]);
    const call = runRoleAuthoritySave.mock.calls[0][0] as { bundlePayload: Record<string, unknown>; bundleId: string; variantId: string };
    expect(call).toMatchObject({ bundleId, variantId });
    expect(Object.keys(call.bundlePayload).some((key) => key.startsWith("role_draft"))).toBe(false);
  });

  it("falls back to the current save when the template is new (no module load) or the baseline is unavailable", async () => {
    vi.stubEnv(flag, "1");
    const repository = await load();
    await expect(repository.save(input({ editorRoleDraft: roleDraft, editorBaseline: roleDraft }))).rejects.toBe(insertError);
    expect(loaded).not.toHaveBeenCalled();
    runRoleAuthoritySave.mockRejectedValueOnce(new RoleAuthorityUnavailableError("reclassify failed"));
    await expect(repository.save(input(existing))).rejects.toBe(insertError);
    expect(runRoleAuthoritySave).toHaveBeenCalledTimes(1);
  });

  it("surfaces a conflict instead of falling back", async () => {
    vi.stubEnv(flag, "1");
    const repository = await load();
    runRoleAuthoritySave.mockRejectedValueOnce(new RoleAuthorityConflictError());
    await expect(repository.save(input(existing))).rejects.toBeInstanceOf(RoleAuthorityConflictError);
    expect(legacyBundleWrites).toEqual([]);
  });
});
