// @vitest-environment node
import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { projectDraftToPlatform, type RoleDraft } from "@/lib/theme/role/projection";
import { roleToSlot } from "@/lib/theme/role/registry";
import type { BubbleGeometry } from "@/lib/theme/types";
import { assembleEngineResultForEditor } from "./applyToEditor";
import { defaultSideConfig, toDesignSpec } from "./compose/config";
import { bubbleRole, type GeneratedBubbleSet } from "./compose/dom/generate";
import golden from "./compose/fixtures/factory-golden.json";
import { composedBubblesToRoleDraft } from "./compose/roleDraftPatch";
import { readLocalResultFolder } from "./localResultFolder";

const sample = golden.cases.find((entry) => entry.name === "real-sitting-on-edge")!;

/** 골든 매니페스트의 자산마다 작은 가짜 바이트를 만들고 크기·sha를 그 바이트에 맞춘다. */
function folder(options: { manifestPath?: string; revision?: number; drop?: string; tamper?: string; sameSize?: boolean } = {}) {
  const manifest = structuredClone({ ...golden.baseManifest, plan: sample.plan, bubbles: sample.bubbles }) as unknown as {
    revision: number; assets: { path: string; bytes: number; sha256: string }[];
  };
  manifest.revision = options.revision ?? 1;
  const assets = manifest.assets.map((asset) => {
    const bytes = Buffer.from(asset.path);
    asset.bytes = bytes.byteLength;
    asset.sha256 = createHash("sha256").update(bytes).digest("hex");
    return { path: asset.path, content: asset.path !== options.tamper ? asset.path : options.sameSize ? "x".repeat(bytes.byteLength) : "changed" };
  });
  const files = assets.filter((asset) => asset.path !== options.drop).map((asset) => file(`job/${asset.path}`, asset.content));
  files.push(file(`job/${options.manifestPath ?? "manifest.json"}`, JSON.stringify(manifest)));
  return { manifest, files };
}

function file(path: string, content: string) {
  const result = new File([content], path.split("/").pop()!);
  Object.defineProperty(result, "webkitRelativePath", { value: path });
  return result;
}

const failure = async (files: File[]) => {
  const result = await readLocalResultFolder(files);
  if (result.ok) throw new Error("expected a failure");
  return result;
};

describe("readLocalResultFolder", () => {
  it("manifest.json 폴더를 읽고 참조 파일을 manifest 경로와 media type으로 담는다", async () => {
    const { files, manifest } = folder();
    const result = await readLocalResultFolder(files);
    if (!result.ok) throw new Error(`${result.message} ${result.details.join()}`);
    expect(result.manifestPath).toBe("job/manifest.json");
    expect(result.files.size).toBeGreaterThan(0);
    for (const [path, blob] of result.files) {
      expect(manifest.assets.some((asset) => asset.path === path)).toBe(true);
      expect(blob.type).toBe("image/png");
      expect(await blob.text()).toBe(path);
    }
  });

  it("엔진 작업 폴더는 가장 큰 revision을 쓰고 kit의 manifest.json은 무시한다", async () => {
    const first = folder({ manifestPath: "engine/results/result-2.json", revision: 2 });
    const later = folder({ manifestPath: "engine/results/result-10.json", revision: 10 });
    const result = await readLocalResultFolder([
      ...first.files,
      later.files.at(-1)!,
      file("job/kit/kit-1/manifest.json", "{}"),
      file("job/manifest.json", "{}"),
    ]);
    expect(result.ok && [result.manifestPath, result.manifest.revision]).toEqual(["job/engine/results/result-10.json", 10]);
  });

  it("manifest가 없으면 안내한다", async () => {
    expect((await failure([file("job/a.png", "a")])).message).toContain("manifest.json을 찾지 못했어요");
  });

  it("결과 파일 없이 kit·compositions의 manifest.json만 있으면 manifest 조회를 안내한다", async () => {
    const result = await failure([file("job/kit/kit-1/manifest.json", "{}"), file("job/compositions/1/manifest.json", "{}")]);
    expect(result.message).toContain("아직 engine/results 결과 파일이 없어요");
  });

  it("result 파일 번호와 본문 revision이 다르면 거절한다", async () => {
    const result = await failure(folder({ manifestPath: "engine/results/result-3.json", revision: 2 }).files);
    expect(result.message).toContain("revision(2)");
  });

  it("크기가 다른 파일은 읽지 않고 거절한다", async () => {
    const { files } = folder({ tamper: "processed/mascot-1.png" });
    const target = files.find((entry) => entry.webkitRelativePath === "job/processed/mascot-1.png")!;
    const read = vi.spyOn(target, "arrayBuffer");
    expect((await failure(files)).details).toEqual(["processed/mascot-1.png"]);
    expect(read).not.toHaveBeenCalled();
  });

  it("Web Crypto가 없으면 localhost·HTTPS를 안내한다", async () => {
    vi.stubGlobal("crypto", {});
    try {
      expect((await failure(folder().files)).message).toContain("localhost 또는 HTTPS");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("JSON이 깨졌거나 스키마가 다르면 이유를 돌려준다", async () => {
    expect((await failure([file("job/manifest.json", "{")])).message).toContain("JSON");
    const wrong = await failure([file("job/manifest.json", JSON.stringify({ version: 2 }))]);
    expect(wrong.message).toContain("manifest v1");
    expect(wrong.details.join()).toContain("version");
  });

  it("참조 파일이 빠지면 경로를 알려 준다", async () => {
    const result = await failure(folder({ drop: "processed/mascot-1.png" }).files);
    expect(result.message).toContain("1개가 폴더에 없어요");
    expect(result.details).toEqual(["processed/mascot-1.png"]);
  });

  it("내용이 manifest와 다르면 거절한다", async () => {
    const result = await failure(folder({ tamper: "processed/mascot-1.png", sameSize: true }).files);
    expect(result.message).toContain("sha-256");
    expect(result.details).toEqual(["processed/mascot-1.png"]);
  });

  it("작업 폴더가 둘 이상이면 하나만 고르라고 한다", async () => {
    const result = await failure([file("jobs/a/manifest.json", "{}"), file("jobs/b/manifest.json", "{}")]);
    expect(result.message).toContain("하나만");
  });
});

/** 캔버스 합성은 브라우저 몫이라 합성 결과만 가짜로 넣고, 폴더 → 조립 → 양 플랫폼 투영에서 값이 남는지 본다. */
describe("저장된 결과 폴더의 말풍선 장식·geometry 보존", () => {
  const geometry: BubbleGeometry = { stretch: { x: 40, y: 30 }, contentInsets: { top: 10, right: 12, bottom: 10, left: 12 } };
  const decoration = { me: new File(["me"], "deco-me.png"), you: new File(["you"], "deco-you.png") };
  const set: GeneratedBubbleSet = {
    bubbles: (["me", "you"] as const).flatMap((side) => (["first", "group"] as const).map((variant) => {
      const role = bubbleRole(side, variant);
      const art = new File([role], `${role}.png`, { type: "image/png" });
      return { role, side, variant, file: art, geometry, asset: { platform: "ios" as const, role, variant, file: art, geometry }, warnings: [], geometryErrors: [], assetWarnings: [], fit: { canvasBefore: { width: 250, height: 230 }, canvasAfter: { width: 250, height: 230 }, stretchSource: "auto" as const } };
    })),
    recipes: { me: toDesignSpec("me", { ...defaultSideConfig("me"), decorationFile: decoration.me }), you: toDesignSpec("you", { ...defaultSideConfig("you"), decorationFile: decoration.you }) },
    decorationSources: { me: { "builder-deco-me": decoration.me }, you: { "builder-deco-you": decoration.you } },
    textColor: { me: "#000000", you: "#000000" },
  };

  it.each(["android", "ios"] as const)("%s 투영에 말풍선 4종의 그림·geometry·design과 장식 원본이 남는다", async (platform) => {
    const loaded = await readLocalResultFolder(folder().files);
    if (!loaded.ok) throw new Error(loaded.message);
    let composed: RoleDraft | undefined;
    const assembled = await assembleEngineResultForEditor(loaded.manifest, loaded.files, {
      activePlatform: platform,
      templateId: "basic",
      composeBubbles: async (draft) => {
        composed = composedBubblesToRoleDraft(draft, set);
        return { ok: true, draft: composed };
      },
    });
    if (!assembled.ok) throw new Error(assembled.issues.join());
    expect(assembled.summary.bubbleFallback).toBeNull();
    const view = projectDraftToPlatform(assembled.roleDraft, platform).draft;
    for (const role of ["bubble_me_1", "bubble_me_2", "bubble_you_1", "bubble_you_2"] as const) {
      const slotId = roleToSlot(role, platform)!.id;
      expect(assembled.platformView.uploads[slotId]?.[0]?.file?.name).toBe(`${role}.png`);
      expect(composed!.bubble.geometry[role]).toBeDefined();
      expect(view.bubbleGeometry[slotId]).toEqual(composed!.bubble.geometry[role]);
      expect(view.bubbleDesigns[role]).toBe(set.recipes[role.includes("_me_") ? "me" : "you"]);
    }
    expect(view.bubbleDecorationSources?.["builder-deco-me"]).toBe(decoration.me);
    expect(view.bubbleDecorationSources?.["builder-deco-you"]).toBe(decoration.you);
  });
});
