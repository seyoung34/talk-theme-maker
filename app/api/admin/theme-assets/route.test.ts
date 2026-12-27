import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

const assetId = "99999999-8888-4777-8666-555555555555";

function row(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    slot_role: "main_background",
    platform: "all",
    asset_kind: "background",
    analysis: { width: 1080, height: 1920, shapes: ["portrait"] },
    bubble_adjustment: null,
    title: `배경 ${id}`,
    file_name: `${id}.png`,
    mime_type: "image/png",
    storage_path: `admin-assets/${id}/background.png`,
    asset_object_id: "registry-1",
    enabled: true,
    created_at: "2026-08-20T00:00:00.000Z",
    updated_at: "2026-08-22T00:00:00.000Z",
    admin_asset_targets: [
      { id: `${id}-t`, asset_id: id, platform: "all", slot_role: null, target_kind: "asset_kind", priority: 0, enabled: true },
    ],
    admin_asset_variants: [],
    ...overrides,
  };
}

describe("GET /api/admin/theme-assets", () => {
  let getCurrentAdmin: ReturnType<typeof vi.fn>;
  let expressions: string[];
  let orders: string[];
  let rangeStarts: number[];
  let signedPaths: string[][];
  let assetFilters: { column: string; value: unknown }[];
  let registryRows: unknown[];

  async function load(batches: readonly unknown[][], options: { r2Origin?: string; unknownReferences?: number } = {}) {
    vi.resetModules();
    rangeStarts = [];
    expressions = [];
    orders = [];
    vi.doMock("@/lib/theme/server/adminAssetUsage", () => ({ readUsageSummary: async () => ({
      complete: true, counts: { [assetId]: 1 }, unknownReferences: options.unknownReferences ?? 0,
    }) }));
    signedPaths = [];
    assetFilters = [];

    const admin = {
      from: vi.fn((table: string) => {
        if (table === "admin_assets") {
          const query = {
            select: vi.fn(() => query),
            eq: vi.fn((column: string, value: unknown) => { assetFilters.push({ column, value }); return query; }),
            is: vi.fn((column: string, value: unknown) => { assetFilters.push({ column, value }); return query; }),
            order: vi.fn((key, { ascending }) => { orders.push(key + (ascending ? "+" : "-")); return query; }),
            or: vi.fn(value => { expressions.push(value); return query; }),
            in: vi.fn((_key, ids) => ({ data: ids.map((id: string) => row(id)), error: null })),
            range: vi.fn(async (start: number) => {
              rangeStarts.push(start);
              const rows = batches[rangeStarts.length - 1] ?? [];
              const search = expressions.find(value => value.startsWith("title.imatch."));
              const data = search ? rows.filter(item => search.includes((item as { title: string }).title)) : rows;
              return { data: data.slice(0, 61), count: data.length, error: null };
            }),
          };
          return query;
        }
        if (table === "theme_asset_objects") {
          const query = {
            select: vi.fn(() => query),
            eq: vi.fn(() => query),
            in: vi.fn(async () => ({ data: registryRows, error: null })),
          };
          return query;
        }
        throw new Error(`Unexpected table: ${table}`);
      }),
      storage: {
        from: vi.fn(() => ({
          createSignedUrls: vi.fn(async (paths: string[]) => {
            signedPaths.push(paths);
            return { data: paths.map((path) => ({ path, signedUrl: `https://signed.test/${encodeURIComponent(path)}` })), error: null };
          }),
        })),
      },
    };

    getCurrentAdmin = vi.fn(async () => ({ configured: true, user: { id: "admin" }, profile: { user_id: "admin" } }));
    vi.doMock("@/lib/supabase/auth", () => ({ getCurrentAdmin }));
    vi.doMock("@/lib/supabase/server", () => ({ createAdminClient: vi.fn(() => admin) }));
    vi.doMock("@/lib/theme/assetCatalog/previewUrl", () => ({
      getR2PreviewOrigin: vi.fn(() => options.r2Origin),
      previewUrlOf: vi.fn(({ r2ObjectKey }: { r2ObjectKey?: string }) => (options.r2Origin && r2ObjectKey ? `${options.r2Origin}/${r2ObjectKey}` : undefined)),
    }));
    return (await import("@/app/api/admin/theme-assets/route")).GET;
  }

  function request(query: string) {
    return { nextUrl: new URL(`http://localhost/api/admin/theme-assets?${query}`) } as never;
  }

  beforeEach(() => {
    registryRows = [];
  });

  afterEach(() => {
    for (const name of ["@/lib/supabase/auth", "@/lib/supabase/server", "@/lib/theme/assetCatalog/previewUrl"]) vi.doUnmock(name);
  });

  it("관리자가 아니면 목록을 주지 않는다", async () => {
    const GET = await load([[]]);
    getCurrentAdmin.mockResolvedValueOnce({ configured: true, user: { id: "u" }, profile: null });

    const response = await GET(request("assetKind=background"));

    expect(response.status).toBe(403);
  });

  it("허용되지 않은 assetKind는 거부한다", async () => {
    const GET = await load([[]]);

    const response = await GET(request("assetKind=sticker"));

    expect(response.status).toBe(400);
    expect(rangeStarts).toEqual([]);
  });

  /**
   * 목록이 원본 경로나 서명 URL을 흘리면 서버로 옮긴 이유가 사라진다.
   * 썸네일이 있는 에셋은 원본을 서명조차 하지 않아야 한다.
   */
  it("썸네일이 있으면 원본을 서명하지 않고 Storage path도 응답에 넣지 않는다", async () => {
    registryRows = [{ id: "registry-1", logical_asset_id: `admin:${assetId}`, variant_key: "canonical", r2_previews: { picker: { objectKey: "preview/v1/ab/hash.webp" } } }];
    const GET = await load([[row(assetId)]], { r2Origin: "https://preview.test" });

    const response = await GET(request("assetKind=background"));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.items[0].thumbnailUrl).toBe("https://preview.test/preview/v1/ab/hash.webp");
    expect(payload.items[0].previewUrl).toBeUndefined();
    expect(signedPaths).toEqual([]);
    expect(JSON.stringify(payload)).not.toContain("admin-assets/");
  });

  /**
   * 게시(write-shadow)는 저장 뒤에 기다리지 않고 부르며 실패를 삼킨다. 빠진 에셋이 조용히
   * 남으므로 목록이 그 사실을 실어 날라야 운영자가 재게시할 수 있다.
   */
  it("registry에 active 행이 있는지 카드에 실어 준다", async () => {
    const other = "22222222-2222-4222-8222-222222222222";
    registryRows = [{ id: "registry-1", logical_asset_id: `admin:${assetId}`, variant_key: "canonical", r2_previews: {} }];
    const GET = await load([[row(assetId), row(other)]]);

    const payload = await (await GET(request("assetKind=background"))).json();

    expect(payload.items.find((item: { id: string }) => item.id === assetId).catalogRegistered).toBe(true);
    expect(payload.items.find((item: { id: string }) => item.id === other).catalogRegistered).toBe(false);
  });

  /**
   * 재저장은 `asset_object_id`를 비운다. 그 뒤 게시가 끊기면 **쓸 수 없는 옛 revision의
   * active 행만** 남는데, 논리 ID만 보면 그걸 "등록됨"으로 읽어 복구가 필요한 카드에서
   * 배지와 재게시 버튼이 사라진다.
   */
  it("현재 포인터와 맞지 않는 옛 active 행은 등록으로 치지 않는다", async () => {
    registryRows = [{ id: "stale-registry", logical_asset_id: `admin:${assetId}`, variant_key: "canonical", r2_previews: {} }];
    const GET = await load([[row(assetId, { asset_object_id: null })]]);

    const payload = await (await GET(request("assetKind=background"))).json();

    expect(payload.items[0].catalogRegistered).toBe(false);
  });

  /**
   * 논리 ID 하나에 canonical/android/ios 행이 함께 달린다. 행이 하나라도 있으면 등록으로 치면
   * **절반만 게시된 에셋이 완료로 보이고**, 나머지 플랫폼은 조용히 legacy로 떨어지는데 배지가
   * 없어 고칠 방법이 사라진다.
   */
  it("한쪽 플랫폼만 게시된 전용본 에셋은 등록으로 치지 않는다", async () => {
    registryRows = [{ id: "android-registry", logical_asset_id: `admin:${assetId}`, variant_key: "android", r2_previews: {} }];
    const GET = await load([[
      row(assetId, {
        asset_kind: "bubble",
        asset_object_id: null,
        admin_asset_variants: [
          { id: "v-a", asset_id: assetId, platform: "android", storage_path: `admin-assets/${assetId}/a.png`, asset_object_id: "android-registry", file_name: "a.png", mime_type: "image/png" },
          { id: "v-i", asset_id: assetId, platform: "ios", storage_path: `admin-assets/${assetId}/i.png`, asset_object_id: null, file_name: "i.png", mime_type: "image/png" },
        ],
      }),
    ]]);

    const payload = await (await GET(request("assetKind=bubble"))).json();

    expect(payload.items[0].catalogRegistered).toBe(false);
    expect(payload.items[0].missingPlatforms).toEqual(["ios"]);
  });

  /**
   * `asset.platform`은 `selectRepresentativeTarget`이 고른 **타깃 하나**의 값이다. 타깃이 여럿이면
   * 대표보다 넓은 적용 범위가 생기는데, 대표만 보면 반대 플랫폼의 누락을 놓친다. export는
   * 매칭되는 타깃마다 판정하므로 여기서도 타깃 전체를 봐야 한다.
   */
  it("대표 타깃이 좁아도 활성 타깃 전체를 기준으로 판정한다", async () => {
    // 대표는 exact_role(android). 그런데 kind 타깃이 ios까지 열어 두었고 ios는 게시되지 않았다.
    registryRows = [{ id: "android-registry", logical_asset_id: `admin:${assetId}`, variant_key: "android", r2_previews: {} }];
    const GET = await load([[
      row(assetId, {
        asset_object_id: null,
        admin_asset_targets: [
          { id: `${assetId}-exact`, asset_id: assetId, platform: "android", slot_role: "main_background", target_kind: "exact_role", priority: 0, enabled: true },
          { id: `${assetId}-kind`, asset_id: assetId, platform: "ios", slot_role: null, target_kind: "asset_kind", priority: 1, enabled: true },
        ],
        admin_asset_variants: [
          { id: "v-a", asset_id: assetId, platform: "android", storage_path: `admin-assets/${assetId}/a.png`, asset_object_id: "android-registry", file_name: "a.png", mime_type: "image/png" },
        ],
      }),
    ]]);

    const payload = await (await GET(request("assetKind=background"))).json();

    expect(payload.items[0].catalogRegistered).toBe(false);
  });

  /**
   * export의 타깃 판정은 `enabled`를 보지 않는다 — "과거 운영 토글의 잔여 컬럼"이라 플랫폼과
   * 타깃 종류만 근거로 삼는다(`adminAssetWorkspace.getAdminAssetCandidateMatchRank`). 여기서만
   * 걸러 내면 꺼진 타깃의 플랫폼이 판정에서 빠지는데 export는 그 플랫폼을 그대로 고른다.
   */
  it("꺼진 타깃의 플랫폼도 등록 판정에 포함한다", async () => {
    registryRows = [{ id: "android-registry", logical_asset_id: `admin:${assetId}`, variant_key: "android", r2_previews: {} }];
    const GET = await load([[
      row(assetId, {
        asset_object_id: null,
        admin_asset_targets: [
          { id: `${assetId}-exact`, asset_id: assetId, platform: "android", slot_role: "main_background", target_kind: "exact_role", priority: 0, enabled: true },
          { id: `${assetId}-kind`, asset_id: assetId, platform: "ios", slot_role: null, target_kind: "asset_kind", priority: 1, enabled: false },
        ],
        admin_asset_variants: [
          { id: "v-a", asset_id: assetId, platform: "android", storage_path: `admin-assets/${assetId}/a.png`, asset_object_id: "android-registry", file_name: "a.png", mime_type: "image/png" },
        ],
      }),
    ]]);

    const payload = await (await GET(request("assetKind=background"))).json();

    expect(payload.items[0].catalogRegistered).toBe(false);
  });

  it("전용본 두 개가 모두 게시되면 등록으로 친다", async () => {
    registryRows = [
      { id: "android-registry", logical_asset_id: `admin:${assetId}`, variant_key: "android", r2_previews: {} },
      { id: "ios-registry", logical_asset_id: `admin:${assetId}`, variant_key: "ios", r2_previews: {} },
    ];
    const GET = await load([[
      row(assetId, {
        asset_kind: "bubble",
        asset_object_id: null,
        admin_asset_variants: [
          { id: "v-a", asset_id: assetId, platform: "android", storage_path: `admin-assets/${assetId}/a.png`, asset_object_id: "android-registry", file_name: "a.png", mime_type: "image/png" },
          { id: "v-i", asset_id: assetId, platform: "ios", storage_path: `admin-assets/${assetId}/i.png`, asset_object_id: "ios-registry", file_name: "i.png", mime_type: "image/png" },
        ],
      }),
    ]]);

    const payload = await (await GET(request("assetKind=bubble"))).json();

    expect(payload.items[0].catalogRegistered).toBe(true);
  });

  /**
   * 등록 여부는 R2 설정과 무관하다. 썸네일 색인과 한 조회로 합치면 R2가 꺼진 환경에서
   * 멀쩡한 에셋이 전부 미등록으로 보인다.
   */
  it("R2 origin이 없어도 등록 여부는 판정한다", async () => {
    registryRows = [{ id: "registry-1", logical_asset_id: `admin:${assetId}`, variant_key: "canonical", r2_previews: {} }];
    const GET = await load([[row(assetId)]]);

    const payload = await (await GET(request("assetKind=background"))).json();

    expect(payload.items[0].thumbnailUrl).toBeUndefined();
    expect(payload.items[0].catalogRegistered).toBe(true);
  });

  it("썸네일이 없는 에셋만 원본 signed URL로 폴백한다", async () => {
    registryRows = [{ id: "registry-1", logical_asset_id: `admin:${assetId}`, variant_key: "canonical", r2_previews: { picker: { objectKey: "preview/v1/ab/hash.webp" } } }];
    const GET = await load([[row(assetId), row("22222222-2222-4222-8222-222222222222")]], { r2Origin: "https://preview.test" });

    const response = await GET(request("assetKind=background"));
    const payload = await response.json();

    expect(signedPaths).toEqual([["admin-assets/22222222-2222-4222-8222-222222222222/background.png"]]);
    expect(payload.items.find((item: { id: string }) => item.id === assetId).previewUrl).toBeUndefined();
    expect(payload.items.find((item: { id: string }) => item.id !== assetId).previewUrl).toContain("https://signed.test/");
  });

  it("현재 catalog pointer와 다른 예전 registry 썸네일은 사용하지 않는다", async () => {
    registryRows = [{ id: "old-registry", logical_asset_id: `admin:${assetId}`, variant_key: "canonical", r2_previews: { picker: { objectKey: "preview/old.webp" } } }];
    const GET = await load([[row(assetId, { asset_object_id: "current-registry" })]], { r2Origin: "https://preview.test" });

    const response = await GET(request("assetKind=background"));
    const payload = await response.json();

    expect(payload.items[0].thumbnailUrl).toBeUndefined();
    expect(payload.items[0].previewUrl).toContain("https://signed.test/");
  });

  it("canonical이 없는 빌더 후보는 현재 Android variant 썸네일을 사용한다", async () => {
    registryRows = [{ id: "android-registry", logical_asset_id: `admin:${assetId}`, variant_key: "android", r2_previews: { picker: { objectKey: "preview/android.webp" } } }];
    const GET = await load([[
      row(assetId, {
        asset_kind: "bubble",
        asset_object_id: null,
        admin_asset_variants: [{
          id: "variant-1",
          asset_id: assetId,
          platform: "android",
          storage_path: `admin-assets/${assetId}/android.png`,
          asset_object_id: "android-registry",
          file_name: "android.png",
          mime_type: "image/png",
        }],
      }),
    ]], { r2Origin: "https://preview.test" });

    const response = await GET(request("assetKind=bubble"));
    const payload = await response.json();

    expect(payload.items[0].thumbnailUrl).toBe("https://preview.test/preview/android.webp");
    expect(payload.items[0].previewUrl).toBeUndefined();
  });

  it("R2 origin이 없으면 전부 원본으로 떨어진다", async () => {
    const GET = await load([[row(assetId)]]);

    const response = await GET(request("assetKind=background"));
    const payload = await response.json();

    expect(payload.items[0].thumbnailUrl).toBeUndefined();
    expect(payload.items[0].previewUrl).toContain("https://signed.test/");
  });

  it("searches beyond 500 before limiting and quotes literal search syntax", async () => {
    const search = 'tail%_*",id.eq.1)\\';
    const rows = Array.from({ length: 500 }, (_, i) => row(String(i)));
    const GET = await load([[...rows, row(assetId, { title: "tail" })]]);
    const payload = await (await GET(request("assetKind=background&search=" + encodeURIComponent(search)))).json();
    expect(payload.items.map((item: { id: string }) => item.id)).toEqual([assetId]);
    expect(expressions).toEqual([["title", "file_name", "storage_path", "slot_role"]
      .map(key => key + '.imatch."***=tail%_*\\",id.eq.1)\\\\"').join(",")]);
    expect((await GET(request("assetKind=background&search=" + "a".repeat(101)))).status).toBe(400);
  });

  it.each(["1", "2026-01-02", "2026-01-02T00:00:00", "not-a-date"])("rejects non-timestamp cursor %s", async value => {
    const GET = await load([]);
    const cursor = Buffer.from(JSON.stringify(["created", "desc", value, assetId])).toString("base64url");
    expect((await GET(request("assetKind=background&cursor=" + cursor))).status).toBe(400);
    expect(rangeStarts).toEqual([]);
  });

  it("scopes the drawer fallback to a validated id and its kind", async () => {
    const GET = await load([[row(assetId)]]);
    expect((await GET(request("assetKind=background&assetId=bad"))).status).toBe(400);
    expect((await GET(request("assetKind=background&assetId=" + assetId))).status).toBe(200);
    expect(assetFilters).toEqual([{ column: "asset_kind", value: "background" }, { column: "id", value: assetId }]);
  });

  it.each(["created", "updated", "title"])("seeks past tied %s rows by descending id", async sort => {
    const rows = Array.from({ length: 61 }, (_, i) => row("11111111-2222-4333-8444-" + String(61 - i).padStart(12, "0"), { title: "same" }));
    const GET = await load([rows, rows.slice(60)]);
    const url = "assetKind=background&sort=" + sort + "&direction=asc";
    const first = await (await GET(request(url))).json();
    expect(first.items).toHaveLength(60);
    expect(first.total).toBe(61);
    const second = await (await GET(request(url + "&cursor=" + first.nextCursor))).json();
    expect(second.items[0].id).toBe(rows[60].id);
    expect(second.nextCursor).toBeUndefined();
    const key = sort === "title" ? "title" : sort + "_at";
    expect(orders.slice(0, 2)).toEqual([key + "+", "id-"]);
    expect(expressions[0]).toContain(key + ".gt.");
    expect(expressions[0]).toContain("id.lt." + rows[59].id);
    expect((await GET(request(url + "&cursor=bad"))).status).toBe(400);
  });

  it.each(["linked", "unlinked", "missing", "unknown"])("filters %s before pagination", async filter => {
    registryRows = [{ id: "registry-1", logical_asset_id: `admin:${assetId}`, variant_key: "canonical" }];
    const GET = await load([[row(assetId), row("other", { asset_object_id: null })]]);
    const result = await (await GET(request("assetKind=background&filter=" + filter))).json();
    expect(result.items.map((item: { id: string }) => item.id)).toEqual(filter === "linked" ? [assetId] : filter === "unknown" ? [] : ["other"]);
  });

  it("keeps ambiguous references out of the unlinked set", async () => {
    const rows = [row(assetId), row("other")];
    const GET = await load([rows, rows], { unknownReferences: 1 });
    const unknown = await (await GET(request("assetKind=background&filter=unknown"))).json();
    expect(unknown.items[0].id).toBe("other");
    const unlinked = await (await GET(request("assetKind=background&filter=unlinked"))).json();
    expect(unlinked.items).toEqual([]);
  });

  it("비공개 필터는 페이지 조회 전에 enabled=false로 제한하고 카드에 상태를 전달한다", async () => {
    const GET = await load([[row(assetId, { enabled: false })]]);
    const payload = await (await GET(request("assetKind=background&filter=hidden"))).json();
    expect(assetFilters).toContainEqual({ column: "enabled", value: false });
    expect(payload.items[0]).toMatchObject({ id: assetId, enabled: false });
  });

  it("기존 enabled 값과 무관하게 등록된 후보를 모두 읽는다", async () => {
    const GET = await load([[row(assetId, { enabled: false })]]);
    await GET(request("assetKind=background"));

    expect(assetFilters).not.toContainEqual({ column: "enabled", value: true });
  });

  it("말풍선 spec이 있으면 조정값 배지를 유지한다", async () => {
    const GET = await load([[
      row(assetId, {
        asset_kind: "bubble",
        admin_asset_bubble_specs: [{
          asset_id: assetId,
          android_markers: { top: { start: 1, end: 2 }, left: { start: 1, end: 2 }, right: { start: 4, end: 5 }, bottom: { start: 4, end: 5 } },
          ios_insets: { top: 1, right: 1, bottom: 1, left: 1 },
          ios_stretch: { x: 2, y: 2 },
          geometry: null,
        }],
      }),
    ]]);

    const response = await GET(request("assetKind=bubble"));
    const payload = await response.json();

    expect(payload.items[0].hasBubbleAdjustment).toBe(true);
  });

  it("legacy는 asset_kind가 비어 있는 행을 찾는다", async () => {
    const GET = await load([[]]);

    const response = await GET(request("assetKind=legacy"));

    expect(response.status).toBe(200);
    expect(assetFilters).toContainEqual({ column: "asset_kind", value: null });
  });

  it("관리자 목록은 어떤 캐시에도 남기지 않는다", async () => {
    const GET = await load([[row(assetId)]]);

    const response = await GET(request("assetKind=background"));

    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });
});
