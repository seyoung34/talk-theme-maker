// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearAiAssetCache } from "@/lib/theme/engineResult/assetCache";
import { clearAutosaveDraft } from "@/lib/theme/project/autosaveDraft";
import { deleteLocalUserThemeData } from "@/lib/theme/project/deleteLocalUserData";
import { deleteUserTemplate } from "@/lib/theme/userTemplates";
import { clearThumbnails, openThumbnail, thumbnailStoreLimit, type ThumbnailKey } from "./thumbnailStore";

const local = (revision = 1, ownerId = "t"): ThumbnailKey => ({ scope: "local", ownerId, revision });
const account = (revision = 1): ThumbnailKey => ({ scope: "account", ownerId: "job|ios", revision });
const text = async (key: ThumbnailKey) => (await openThumbnail(key).read())?.text();
/** 메모리 층이 없는 새 페이지. */
async function reload() {
  vi.resetModules();
  return import("./thumbnailStore");
}

beforeEach(async () => { await clearThumbnails("local"); await clearThumbnails("account"); });

describe("thumbnailStore", () => {
  it("새로고침한 뒤에도 같은 버전만 돌려준다", async () => {
    await openThumbnail(local()).write(new Blob(["one"], { type: "image/webp" }));
    const next = await reload();
    const blob = await next.openThumbnail(local()).read();
    expect(await blob?.text()).toBe("one");
    expect(blob?.type).toBe("image/webp");
    expect(await next.openThumbnail(local(2)).read()).toBeUndefined();
  });

  it("늦게 끝난 옛 저장본이 새 그림을 덮지 않는다", async () => {
    await openThumbnail(local(2)).write(new Blob(["new"]));
    await openThumbnail(local(1)).write(new Blob(["old"]));
    expect(await text(local(2))).toBe("new");
  });

  it("굽는 사이에 지우거나 비우면 결과를 버린다", async () => {
    const removed = openThumbnail(local());
    const signedOut = openThumbnail(account());
    await deleteUserTemplate("t");
    await clearAiAssetCache();
    await removed.write(new Blob(["late"]));
    await signedOut.write(new Blob(["late"]));
    expect(removed.isValid()).toBe(false);
    expect(await text(local())).toBeUndefined();
    expect(await text(account())).toBeUndefined();
  });

  it("다른 탭의 비우기도 진행 중인 쓰기를 막는다", async () => {
    const ticket = openThumbnail(account());
    await (await reload()).clearThumbnails("account");
    await ticket.write(new Blob(["late"]));
    expect(await text(account())).toBeUndefined();
  });

  it("주인의 수명주기를 따른다", async () => {
    const autosave = local(1, "editor-autosave:user");
    const write = async () => { for (const key of [local(), autosave, account()]) await openThumbnail(key).write(new Blob(["x"])); };
    await write();
    await clearAutosaveDraft("user");
    expect([await text(local()), await text(autosave), await text(account())]).toEqual(["x", undefined, "x"]);
    await deleteUserTemplate("t");
    expect([await text(local()), await text(account())]).toEqual([undefined, "x"]);
    await write();
    await clearAiAssetCache();
    expect([await text(local()), await text(autosave), await text(account())]).toEqual(["x", "x", undefined]);
    await write();
    await deleteLocalUserThemeData();
    expect([await text(local()), await text(autosave), await text(account())]).toEqual([undefined, undefined, "x"]);
  });

  it("상한을 넘으면 먼저 구운 것부터 지운다", async () => {
    let now = 1;
    vi.spyOn(Date, "now").mockImplementation(() => now++);
    for (let index = 0; index <= thumbnailStoreLimit; index += 1) await openThumbnail(local(1, `t${index}`)).write(new Blob(["x"]));
    vi.restoreAllMocks();
    const next = await reload();
    expect(await next.openThumbnail(local(1, "t0")).read()).toBeUndefined();
    expect(await next.openThumbnail(local(1, `t${thumbnailStoreLimit}`)).read()).toBeTruthy();
  });

  it("IndexedDB를 쓸 수 없어도 세션 안에서는 기억한다", async () => {
    vi.stubGlobal("indexedDB", { open: () => { throw new Error("blocked"); } });
    await openThumbnail(local()).write(new Blob(["memory"]));
    expect(await text(local())).toBe("memory");
    vi.unstubAllGlobals();
  });
});
