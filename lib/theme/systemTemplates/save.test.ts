import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getThemeSlots } from "@/lib/theme/templates";
import type { SystemTemplateSaveInput } from "@/lib/theme/systemTemplates/types";

const bundleId = "22222222-3333-4444-8555-666666666666";
const mainBackgroundSlot = getThemeSlots("android").find((slot) => slot.role === "main_background");
if (!mainBackgroundSlot) throw new Error("main_background slot is missing.");
const mainBackgroundSlotId: string = mainBackgroundSlot.id;

describe("systemTemplateRepository.save storage transaction", () => {
  let createClient: ReturnType<typeof vi.fn>;
  let bundleInsertError: { message: string } | null;
  let variantUpsertError: { message: string } | null;
  let uploadCalls: { bucket: string; path: string }[];
  let removeCalls: { bucket: string; paths: string[] }[];
  let bundleDeleteCalls: string[];
  let variantUpsertCalls: Record<string, unknown>[];
  let bundleInsertCalls: Record<string, unknown>[];
  let bundleUpdateCalls: Record<string, unknown>[];
  let existingVariantStorage: { upload_refs: unknown; preview_metadata: unknown } | null;
  let publishCalls: { kind: string; sourceId: string }[];
  let publishOutcome: unknown;
  let generateThumbnail: ReturnType<typeof vi.fn>;
  let otherVariant: Record<string, unknown> | null;
  let roleError: { message: string } | null;
  let rolePayload: Record<string, unknown> | null;
  let events: string[];

  function createClientStub() {
    return {
      auth: { getUser: vi.fn(async () => ({ data: { user: { id: "admin-1" } }, error: null })) },
      storage: {
        from: vi.fn((bucket: string) => ({
          upload: vi.fn(async (path: string) => {
            uploadCalls.push({ bucket, path });
            return { error: null };
          }),
          remove: vi.fn(async (paths: string[]) => {
            removeCalls.push({ bucket, paths });
            return { error: null };
          }),
        })),
      },
      from: vi.fn((table: string) => {
        if (table === "system_template_bundles") {
          return {
            insert: vi.fn((payload: Record<string, unknown>) => {
              bundleInsertCalls.push(payload);
              return {
                select: vi.fn(() => ({
                  single: vi.fn(async () => ({
                    data: bundleInsertError ? null : {
                      id: bundleId,
                      title: "테스트 템플릿",
                      description: null,
                      status: "draft",
                      visibility: "private",
                      pricing_type: "free",
                      price_amount: null,
                      credit_cost: null,
                      tags: [],
                      created_at: "2026-08-22T00:00:00.000Z",
                      updated_at: "2026-08-22T00:00:00.000Z",
                    },
                    error: bundleInsertError,
                  })),
                })),
              };
            }),
            update: vi.fn((payload: Record<string, unknown>) => {
              bundleUpdateCalls.push(payload);
              if ("role_draft" in payload) {
                events.push("role-update");
                rolePayload = payload;
                return { eq: vi.fn(async () => ({ error: roleError })) };
              }
              return {
                eq: vi.fn(() => ({
                  select: vi.fn(() => ({
                    single: vi.fn(async () => ({
                      data: bundleInsertError ? null : {
                        id: bundleId,
                        title: "테스트 템플릿",
                        description: null,
                        status: "draft",
                        visibility: "private",
                        pricing_type: "free",
                        price_amount: null,
                        credit_cost: null,
                        tags: [],
                        created_at: "2026-08-22T00:00:00.000Z",
                        updated_at: "2026-08-22T00:00:00.000Z",
                      },
                      error: bundleInsertError,
                    })),
                  })),
                })),
              };
            }),
            select: vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle: vi.fn(async () => ({ data: rolePayload && { id: bundleId, ...rolePayload }, error: null })) })) })),
            delete: vi.fn(() => ({
              eq: vi.fn(async (_column: string, id: string) => {
                bundleDeleteCalls.push(id);
                return { error: null };
              }),
            })),
          };
        }
        if (table === "system_template_variants") {
          return {
            select: vi.fn((columns: string) => ({
              eq: vi.fn(() => columns === "upload_refs,preview_metadata" ? {
                maybeSingle: vi.fn(async () => ({ data: existingVariantStorage, error: null })),
              } : Promise.resolve({ data: [...variantUpsertCalls, ...(otherVariant ? [otherVariant] : [])], error: null })),
            })),
            upsert: vi.fn((payload: Record<string, unknown>) => {
              events.push("variant-upsert");
              variantUpsertCalls.push(payload);
              return {
                select: vi.fn(() => ({
                  single: vi.fn(async () => ({
                    data: variantUpsertError ? null : { ...payload, updated_at: "2026-08-22T00:00:00.000Z" },
                    error: variantUpsertError,
                  })),
                })),
              };
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      }),
    };
  }

  async function load() {
    vi.resetModules();
    vi.doMock("@/lib/supabase/client", () => ({ createClient }));
    vi.doMock("@/lib/theme/remoteAssets", () => ({
      getThemeAssetSignedUrls: vi.fn(),
      sanitizeStoragePathPart: (value: string) => value.replace(/[^\w.-]+/g, "-"),
      storagePathToFile: vi.fn(),
      themeAssetsBucketName: "theme-assets",
      themePublicBucketName: "theme-public",
    }));
    vi.doMock("@/lib/theme/systemTemplates/adminSignedUrls", () => ({
      createAdminThemeAssetSignedUrls: vi.fn(async (_supabase: unknown, paths: string[]) => Object.fromEntries(paths.map((path) => [path, `https://signed.test/${path}`]))),
    }));
    vi.doMock("@/lib/theme/systemTemplates/thumbnail", () => ({
      generateSystemTemplateThumbnail: generateThumbnail,
      thumbnailTabIconRoles: [],
    }));
    vi.doMock("@/lib/theme/systemTemplates/preview", () => ({
      createSystemTemplatePreviewVisual: vi.fn(() => ({})),
      previewRoles: [],
      // 저장 경로가 미리보기 경로 해석기를 쓴다. 이 테스트는 storage 정리만 보므로 경로는 없다고 둔다.
      resolvePreviewUploadPath: vi.fn(() => undefined),
      tabIconPreviewRoles: [],
    }));
    vi.doMock("@/lib/theme/assetCatalog/shadowPublishClient", () => ({
      shadowPublishThemeAsset: vi.fn(async (publishInput: { kind: string; sourceId: string }) => {
        publishCalls.push({ kind: publishInput.kind, sourceId: publishInput.sourceId });
        return publishOutcome;
      }),
      whenShadowPublishesSettle: vi.fn(async () => undefined),
    }));
    vi.doMock("@/lib/theme/systemTemplates/screenPreview", () => ({
      findUnsignedPreviewAssets: vi.fn((paths: string[], signedUrls: Record<string, string>) => paths.filter((path) => !signedUrls[path])),
      generatePreviewScreens: vi.fn(async () => ({})),
    }));
    return (await import("@/lib/theme/systemTemplates/supabaseRepository")).systemTemplateRepository;
  }

  function input(): SystemTemplateSaveInput {
    return {
      title: "테스트 템플릿",
      description: "저장 실패 정리 테스트",
      baseTemplateId: "basic",
      platform: "android",
      status: "draft",
      visibility: "private",
      pricingType: "free",
      tags: [],
      overrides: {
        colors: {},
        uploads: {
          [mainBackgroundSlotId]: [{
            id: "upload-1",
            file: new File(["asset-bytes"], "background.png", { type: "image/png" }),
            source: "template",
          }],
        },
        candidateSelections: {},
        bubbleEdits: { geometry: {}, markers: {}, insets: {}, stretch: {}, designs: {} },
      },
    };
  }

  beforeEach(() => {
    bundleInsertError = null;
    variantUpsertError = null;
    uploadCalls = [];
    removeCalls = [];
    bundleDeleteCalls = [];
    variantUpsertCalls = [];
    bundleInsertCalls = [];
    bundleUpdateCalls = [];
    existingVariantStorage = null;
    publishCalls = [];
    publishOutcome = { status: "skipped", reason: "not-png" };
    generateThumbnail = vi.fn(async () => null);
    otherVariant = { id: "ios-id", bundle_id: bundleId, platform: "ios", base_template_id: "basic", colors: {}, candidate_selections: {}, bubble_edits: {}, upload_refs: {} };
    roleError = null;
    rolePayload = null;
    events = [];
    const client = createClientStub();
    createClient = vi.fn(() => client);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    for (const moduleName of [
      "@/lib/supabase/client",
      "@/lib/theme/remoteAssets",
      "@/lib/theme/systemTemplates/adminSignedUrls",
      "@/lib/theme/systemTemplates/thumbnail",
      "@/lib/theme/systemTemplates/preview",
      "@/lib/theme/systemTemplates/screenPreview",
      "@/lib/theme/assetCatalog/shadowPublishClient",
    ]) vi.doUnmock(moduleName);
  });

  it("플래그가 꺼지면 정본에 접근하지 않는다", async () => {
    vi.stubEnv("NEXT_PUBLIC_SYSTEM_ROLE_WRITE_ENABLED", "0");
    const repository = await load();
    await repository.save(input());
    expect(events).toEqual(["variant-upsert"]);
    expect(bundleUpdateCalls).toHaveLength(0);
  });

  it("활성 variant 저장 뒤 DB 행으로 정본을 만들고 읽기에서 fresh로 확인한다", async () => {
    vi.stubEnv("NEXT_PUBLIC_SYSTEM_ROLE_WRITE_ENABLED", "1");
    const repository = await load();
    const value = input();
    value.overrides.uploads = {};
    await repository.save(value);
    expect(events).toEqual(["variant-upsert", "role-update"]);
    expect(variantUpsertCalls).toHaveLength(1);
    expect(rolePayload).toMatchObject({ role_draft_schema: 1, role_draft_built_by: "admin-save@1" });
    expect(await repository.getFreshRoleViews(bundleId)).toBeTruthy();
  });

  it("정본 갱신 오류는 저장을 막지 않는다", async () => {
    vi.stubEnv("NEXT_PUBLIC_SYSTEM_ROLE_WRITE_ENABLED", "1");
    roleError = { message: "failed" };
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    const repository = await load();
    const value = input(); value.overrides.uploads = {};
    await expect(repository.save(value)).resolves.toBeDefined();
    expect(warning).toHaveBeenCalled();
    warning.mockRestore();
  });

  it("반대 variant가 없으면 정본을 쓰지 않는다", async () => {
    vi.stubEnv("NEXT_PUBLIC_SYSTEM_ROLE_WRITE_ENABLED", "1");
    otherVariant = null;
    const repository = await load();
    await repository.save(input());
    expect(events).toEqual(["variant-upsert"]);
  });

  /**
   * 템플릿 업로드를 catalog에 게시하면 export가 GCS에서 바로 읽는다. 다만 미리보기 굽기는
   * Storage 경로를 서명해 쓰므로 바이트는 그대로 Supabase에 두고 참조를 **더한다.**
   */
  it("게시에 성공하면 legacy 경로를 유지한 채 catalog 참조를 함께 저장한다", async () => {
    publishOutcome = {
      status: "published",
      previewsSkipped: false,
      record: { variantKey: "canonical", revision: 3, fileName: "background.png", mimeType: "image/png", size: 11, sourceScale: 1, width: 1080, height: 1920, pngSignatureVerified: true },
    };
    const repository = await load();

    await repository.save(input());

    expect(publishCalls).toEqual([{ kind: "template", sourceId: "upload-1" }]);
    const refs = variantUpsertCalls[0]?.upload_refs as Record<string, Array<Record<string, unknown>>>;
    const saved = refs[mainBackgroundSlotId][0];
    expect(saved.catalog).toEqual({ kind: "catalog", assetId: "tpl:upload-1", revision: 3, variantKey: "canonical" });
    expect(saved.storagePath).toEqual(expect.stringContaining("background.png"));
    expect((saved.catalogMetadata as Record<string, unknown>).legacyStoragePath).toBe(saved.storagePath);
  });

  /** 게시 실패가 템플릿 저장 실패가 되면 안 된다. 참조 없이 기존 경로로 저장한다. */
  it("게시에 실패하면 catalog 참조 없이 legacy로 저장한다", async () => {
    publishOutcome = { status: "skipped", reason: "network down" };
    const repository = await load();

    await repository.save(input());

    const refs = variantUpsertCalls[0]?.upload_refs as Record<string, Array<Record<string, unknown>>>;
    const saved = refs[mainBackgroundSlotId][0];
    expect(saved).not.toHaveProperty("catalog");
    expect(saved).not.toHaveProperty("catalogMetadata");
    expect(saved.storagePath).toEqual(expect.stringContaining("background.png"));
  });

  it("새 템플릿 bundle 저장 전에 실패하면 업로드한 private/public 경로를 정리한다", async () => {
    bundleInsertError = { message: "bundle insert failed" };
    const repository = await load();

    await expect(repository.save(input())).rejects.toMatchObject({ message: "bundle insert failed" });

    expect(uploadCalls).toHaveLength(1);
    expect(removeCalls).toEqual(expect.arrayContaining([
      { bucket: "theme-assets", paths: [expect.stringContaining("background.png")] },
    ]));
    expect(bundleInsertCalls).toHaveLength(1);
    expect(variantUpsertCalls).toHaveLength(0);
    expect(bundleDeleteCalls).toHaveLength(0);
  });

  it("새 variant 저장이 실패하면 bundle과 이미 올린 파일을 함께 정리한다", async () => {
    variantUpsertError = { message: "variant upsert failed" };
    const repository = await load();

    await expect(repository.save(input())).rejects.toMatchObject({ message: "variant upsert failed" });

    expect(uploadCalls).toHaveLength(1);
    expect(removeCalls).toEqual(expect.arrayContaining([
      { bucket: "theme-assets", paths: [expect.stringContaining("background.png")] },
    ]));
    expect(variantUpsertCalls).toHaveLength(1);
    expect(bundleDeleteCalls).toEqual([bundleId]);
  });

  it("기존 variant 저장이 실패해도 이전 경로는 지우거나 덮어쓰지 않는다", async () => {
    const oldPrivatePath = "system-templates/existing/background/background.png";
    const oldCardPath = "system-templates/existing/preview/card.webp";
    existingVariantStorage = {
      upload_refs: {
        [mainBackgroundSlotId]: [{ id: "old-upload", fileName: "background.png", mimeType: "image/png", size: 10, storagePath: oldPrivatePath }],
      },
      preview_metadata: { cardPreviewPath: oldCardPath },
    };
    variantUpsertError = { message: "existing variant upsert failed" };
    generateThumbnail.mockResolvedValue(new Blob(["thumb"], { type: "image/webp" }));
    const repository = await load();

    await expect(repository.save({ ...input(), id: "11111111-2222-4333-8444-555555555555", bundleId })).rejects.toMatchObject({
      message: "existing variant upsert failed",
    });

    expect(bundleUpdateCalls).toHaveLength(1);
    expect(uploadCalls.some(({ path }) => path === oldPrivatePath || path === oldCardPath)).toBe(false);
    expect(removeCalls.flatMap(({ paths }) => paths)).not.toContain(oldPrivatePath);
    expect(removeCalls.flatMap(({ paths }) => paths)).not.toContain(oldCardPath);
    expect(removeCalls).toEqual(expect.arrayContaining([
      { bucket: "theme-assets", paths: [expect.stringContaining("/revisions/")] },
      { bucket: "theme-public", paths: [expect.stringContaining("/revisions/")] },
    ]));
  });
});
