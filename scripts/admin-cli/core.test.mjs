import { describe, expect, it, vi } from "vitest";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { resumeJournal } from "./journal.mjs";
import {
  args,
  bubble,
  directory,
  domain,
  manifest,
  plan,
  publicationError,
  resolveImportVisibility,
  target,
  uuid,
  visibility,
} from "./core.mjs";

const assets = JSON.parse(
  readFileSync(path.join(directory, "manifests/bubbles-v2.json"), "utf8"),
).assets;
describe("admin CLI", () => {
  it("requires explicit apply and rejects ambiguous or sensitive flags", () => {
    const cmd = ["asset", "import", "manifest"];
    expect(args(cmd).apply).toBe(false);
    expect(args([...cmd, "--only", "a,b", "--json"]).json).toBe(true);
    for (const tail of [
      ["--apply", "--dry-run"],
      ["--password", "x"],
      ["--only", ""],
      ["--apply", "--apply"],
    ])
      expect(() => args([...cmd, ...tail])).toThrow();
    expect(() => args(["asset", "list", "--apply"])).toThrow();
  });
  it("checks exact hosted ref and refuses untrusted endpoints", () => {
    const ref = "abcdefghijklmnopqrst",
      url = "https://" + ref + ".supabase.co";
    for (const confirmation of [undefined, "wrong"])
      expect(() =>
        target(url, { apply: true, "confirm-prod": confirmation }),
      ).toThrow();
    expect(target(url, { apply: true, "confirm-prod": ref }).ref).toBe(ref);
    expect(() => target(url + ".invalid", {})).toThrow();
    expect(target("http://127.0.0.1:54321", { apply: true }).ref).toBe("local");
  });
  it("uses stable UUIDv5 per key", () => {
    expect(uuid(assets[0].key)).toBe("13847c68-38bd-550b-b602-b21a1ae42e2c");
    expect(new Set(assets.map((a) => uuid(a.key))).size).toBe(16);
  });
  it.each(assets)(
    "maps all three bubble fields for $key and rejects incomplete data",
    (a) => {
      const geometry = domain.androidMarkersToBubbleGeometry(
        a.markers,
        132,
        108,
      );
      expect(geometry.contentInsets).toEqual(a.insets);
      expect(geometry.stretch).toEqual(a.stretch);
      const both = { android: geometry, ios: geometry };
      expect(bubble({ ...a, geometry: both }, 132, 108).geometry).toEqual(both);
      expect(bubble(a, 132, 108)).toEqual({
        androidMarkers: a.markers,
        iosInsets: a.insets,
        iosStretch: a.stretch,
      });
      for (const field of ["markers", "insets", "stretch"])
        expect(() => bubble({ ...a, [field]: undefined }, 132, 108)).toThrow();
    },
  );
  it("fails disabled remote publishing and preserves skipped reasons", () => {
    const disabled = { status: "disabled" };
    expect(publicationError(disabled, "local")).toBeUndefined();
    expect(publicationError(disabled, "hosted")).toBe(
      "catalog publishing disabled",
    );
    expect(
      publicationError({ status: "skipped", reason: "HTTP 503" }, "local"),
    ).toContain("HTTP 503");
    expect(
      publicationError(
        { status: "published", previewsSkipped: true },
        "hosted",
      ),
    ).toBeTruthy();
    expect(
      publicationError({ status: "already-active" }, "hosted"),
    ).toBeUndefined();
  });
  it("repairs a torn journal tail and rejects corrupt earlier records", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "admin-journal-"));
    try {
      const file = path.join(dir, "run.jsonl");
      const prefix = '{}\n{"id":"완료","done":true}\n';
      writeFileSync(file, prefix + '{"id":"unfinished');
      expect([...resumeJournal(file, {})]).toEqual(["완료"]);
      expect(readFileSync(file, "utf8")).toBe(prefix);
      writeFileSync(file, prefix + 'broken\n{"id":"next","done":true}\n');
      expect(() => resumeJournal(file, {})).toThrow();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("validates files and retries an unlinked catalog without rewriting the DB", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "admin-cli-"));
    try {
      const file = path.join(dir, "manifest.json");
      const a = { ...assets[0], file: "image.png" };
      const load = (...entries) => {
        writeFileSync(file, JSON.stringify({ assets: entries }));
        return manifest(file);
      };
      await sharp({
        create: { width: 132, height: 108, channels: 4, background: "red" },
      })
        .png()
        .toFile(path.join(dir, a.file));
      const [item] = await load(a);
      const { asset, targets, bubbleSpec } = item.payload;
      const current = {
        sha: item.sha,
        row: {
          ...asset,
          admin_asset_targets: targets,
          admin_asset_bubble_specs: [bubbleSpec],
        },
      };
      expect(plan(item, null)).toBe("create");
      expect(plan(item, current)).toBe("republish");
      current.row.asset_object_id = "linked";
      expect(plan(item, current)).toBe("skip");
      expect(plan(item, current, true)).toBe("republish");
      const hidden = { ...current, row: { ...current.row, enabled: false } };
      const resolved = resolveImportVisibility(item, hidden);
      expect(plan(resolved, hidden)).toBe("skip");
      expect(plan(resolved, { ...hidden, sha: "changed" })).toBe("update");
      expect(resolved.input.enabled).toBe(false);
      expect(item.input.enabled).toBeUndefined();
      const [explicit] = await load({ ...a, enabled: true });
      expect(plan(resolveImportVisibility(explicit, hidden), hidden)).toBe("update");
      const [privateItem] = await load({ ...a, enabled: false });
      expect(plan(resolveImportVisibility(privateItem, current), current)).toBe("update");
      expect(plan(item, { ...current, sha: "different" })).toBe("update");
      current.row.title = "changed";
      expect(plan(item, current)).toBe("update");
      await expect(load(a, a)).rejects.toThrow();
      for (const invalid of [
        { file: "a.9.png" },
        { title: "a".repeat(101) },
        { role: "unknown" },
        { stretch: null },
        { enabled: "false" },
      ])
        await expect(load({ ...a, ...invalid })).rejects.toThrow();
      writeFileSync(path.join(dir, a.file), "invalid");
      await expect(load(a)).rejects.toThrow("PNG");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("asset visibility", () => {
  const id = uuid("sample");
  const cmd = ["asset", "visibility", id];
  const item = { id, input: { enabled: false } };
  const current = { id, title: "Sample", enabled: true };
  it("requires a single action, unique UUIDs and confirmed remote writes", () => {
    const ref = "abcdefghijklmnopqrst";
    const url = "https://" + ref + ".supabase.co";
    expect(() => args(cmd)).toThrow();
    expect(() => args([...cmd, "--hidden", "--public"])).toThrow();
    expect(() => args(["asset", "visibility", id + "," + id, "--hidden"])).toThrow();
    expect(() => args(["asset", "visibility", "bad", "--hidden"])).toThrow();
    const apply = [...cmd, "--public", "--apply"];
    expect(() => target(url, args(apply))).toThrow("confirmation");
    expect(() => target(url, args([...apply, "--confirm-prod", "wrong"]))).toThrow();
    expect(target(url, args([...apply, "--confirm-prod", ref])).ref).toBe(ref);
  });
  it("previews, journals writes, skips matching rows and propagates errors", async () => {
    const call = vi.fn().mockResolvedValue(current);
    const journal = { record: vi.fn(), backup: vi.fn() };
    const result = await visibility(item, args([...cmd, "--hidden"]).apply, call, journal);
    expect(result).toEqual({ id, title: "Sample", before: true, after: false, action: "update" });
    expect(call).toHaveBeenCalledTimes(1);
    expect(journal.record).not.toHaveBeenCalled();
    await visibility(item, true, call, journal);
    expect(journal.record).toHaveBeenCalledWith({ ...result, stage: "before-write" });
    expect(call).toHaveBeenLastCalledWith("writeVisibility", { id, enabled: false });
    call.mockResolvedValueOnce({ ...current, enabled: false });
    expect((await visibility(item, true, call, journal)).action).toBe("skip");
    expect(call).toHaveBeenCalledTimes(4);
    call.mockResolvedValueOnce(null);
    await expect(visibility(item, true, call, journal)).rejects.toThrow("asset not found");
    call.mockResolvedValueOnce(current).mockRejectedValueOnce(new Error("failed"));
    await expect(visibility(item, true, call, journal)).rejects.toThrow("failed");
  });
});
