import { it, expect, vi } from "vitest";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { bundle } from "./runner.mjs";
import { execute, prepare, templateArgs } from "./templates.mjs";
import { makeRow } from "../../lib/theme/role/systemStore/testFixtures";
import { chromium } from "playwright";

const current = {
  bundle: { id: "bundle-1", title: "Test", updated_at: "1", status: "draft" },
  variants: ["android", "ios"].map((p, i) => ({
    ...makeRow(p, {
      colors: { main_title_color: i ? "#FF112233" : "#FF223344" },
      selections: { main_title_color: "base" },
    }),
    updated_at: "1",
  })),
};
const args = (...v) => templateArgs(["template", "patch", "Test", ...v]);
const single = ["--role", "main_title_color", "--color", "#123456"];

it("rejects stale and published plans before backup or save", async () => {
  const o = args(...single, "--apply", "--plan", "0".repeat(64));
  const call = vi.fn(async (name) =>
    name === "templates"
      ? [current]
      : name === "snapshot"
        ? current
        : { plan: [] },
  );
  const { results } = await execute(o, await prepare(o), call, "local", {
    record: vi.fn(),
  });
  expect(results[0].error).toMatch(/planHash/);
  expect(call.mock.calls.map((c) => c[0])).toEqual([
    "templates",
    "snapshot",
    "planPatch",
  ]);
  const published = {
    ...current,
    bundle: { ...current.bundle, status: "published" },
  };
  await expect(execute(o, [], async () => [published])).rejects.toThrow(
    /allow-published/,
  );
});

const mockCall = (row) =>
  vi.fn(async (name) =>
    name === "templates"
      ? [row]
      : name === "snapshot"
        ? row
        : name === "commitPatch"
          ? { ok: true }
          : { plan: [] },
  );
const patchRun = async (o, row, call = mockCall(row)) =>
  (
    await execute(o, await prepare(o), call, "local", { record: vi.fn() })
  ).results[0];
const applyArgs = (planHash, ...v) => args(...v, "--apply", "--plan", planHash);

it("rejects a plan hash after the image bytes or DB updated_at change", async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "cli-hash-"));
  const image = path.join(dir, "bg.png");
  const paint = async (background) =>
    writeFileSync(
      image,
      await sharp({
        create: { width: 4, height: 4, channels: 3, background },
      })
        .png()
        .toBuffer(),
    );
  const change = ["--role", "main_background", "--image", image];
  try {
    await paint("blue");
    const { planHash } = await patchRun(args(...change), current);
    const apply = applyArgs(planHash, ...change);
    const newer = [
      { ...current, bundle: { ...current.bundle, updated_at: "2" } },
      {
        ...current,
        variants: current.variants.map((v) => ({ ...v, updated_at: "2" })),
      },
    ];
    for (const row of newer) {
      const call = mockCall(row);
      expect((await patchRun(apply, row, call)).error).toMatch(/planHash/);
      expect(call.mock.calls.map((c) => c[0])).not.toContain("commitPatch");
    }
    await paint("red");
    expect((await patchRun(apply, current)).error).toMatch(/planHash/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it("applies to a published template only with --allow-published", async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "cli-published-"));
  vi.stubEnv("LOCALAPPDATA", dir);
  vi.stubEnv("XDG_STATE_HOME", dir);
  vi.stubEnv("HOME", dir);
  vi.stubEnv("USERPROFILE", dir);
  const published = {
    ...current,
    bundle: {
      ...current.bundle,
      id: "00000000-0000-4000-8000-000000000001",
      status: "published",
    },
  };
  try {
    const { planHash } = await patchRun(args(...single), published);
    const call = mockCall(published);
    const result = await patchRun(
      applyArgs(planHash, ...single, "--allow-published"),
      published,
      call,
    );
    expect(result.error).toBeUndefined();
    expect(result.saved).toEqual({ ok: true });
    expect(call.mock.calls.at(-1)[0]).toBe("commitPatch");
    expect(result.backup.startsWith(dir)).toBe(true);
  } finally {
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  }
});

it.skipIf(!existsSync(chromium.executablePath()))(
  "renders both pairs offline and validates platform edits",
  async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "cli-preview-"));
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      const png = await sharp({
        create: { width: 32, height: 32, channels: 3, background: "blue" },
      })
        .png()
        .toBuffer();
      const requests = [];
      await page.route("**/*", (route) => {
        const req = route.request();
        requests.push([req.method(), req.url()]);
        return route.fulfill(
          req.isNavigationRequest()
            ? { contentType: "text/html", body: "<!doctype html>" }
            : { contentType: "image/png", body: png },
        );
      });
      await page.goto("http://localhost/");
      await page.addScriptTag({
        content: await bundle({ url: "http://127.0.0.1:54321", key: "mock" }),
      });
      const call = async (name, arg) =>
        name === "templates"
          ? [current]
          : page.evaluate(
              ([name, arg]) => window.adminCli[name](arg),
              [name, arg],
            );
      const run = async (o) =>
        (await execute(o, await prepare(o), call)).results[0];
      await run(templateArgs(["template", "preview", "Test", "--out", dir]));
      const dry = await run(args(...single));
      expect(
        dry.plan
          .filter((i) => i.role === "main_title_color")
          .map((i) => i.color),
      ).toEqual(["#123456", "#123456"]);
      await expect(
        run(
          args(
            "--role",
            "main_title_color",
            "--platform",
            "android",
            "--color",
            "#FF223344",
          ),
        ),
      ).rejects.toThrow(/unchanged/);
      expect((await run(args(...single))).planHash).toBe(dry.planHash);
      expect(
        (await run(args(...single, "--platform", "ios"))).plan.every(
          (i) => i.platform === "ios",
        ),
      ).toBe(true);
      const auto = await run(
        args("--role", "main_title_color", "--color", "auto"),
      );
      expect(auto.plan.every((x) => x.automatic && x.color)).toBe(true);
      const file = path.join(dir, "patch.json");
      writeFileSync(path.join(dir, "icon.png"), png);
      const save = (changes) =>
        writeFileSync(file, JSON.stringify({ version: 1, changes }));
      const bubble = {
        role: "bubble_me_1",
        platform: "android",
        image: "icon.png",
      };
      save([bubble]);
      await expect(prepare(args("--file", file))).rejects.toThrow(/markers/);
      save([
        {
          ...bubble,
          geometry: {
            contentInsets: { top: 2, left: 2, right: 2, bottom: 2 },
            stretch: { x: 8, y: 8 },
          },
        },
      ]);
      expect(
        (await run(args("--file", file))).plan.some((i) => i.geometry),
      ).toBe(true);
      save([
        { role: "theme_icon", image: "icon.png" },
        { role: "main_background", image: "icon.png" },
      ]);
      const preview = await run(
        templateArgs([
          "template",
          "preview",
          "Test",
          "--out",
          dir,
          "--file",
          file,
        ]),
      );
      expect(preview.plan.some((i) => i.automatic && i.color)).toBe(true);
      expect(
        preview.plan.filter(
          (i) => i.sha && i.warning?.includes("unrendered_in_4screen"),
        ),
      ).toHaveLength(2);
      for (const p of ["android", "ios"])
        for (const suffix of [
          "compare",
          "after-friends",
          "after-chats",
          "after-chatroom",
          "after-profile",
          "theme_icon-original",
        ]) {
          expect(
            (await sharp(path.join(dir, p + "-" + suffix + ".png")).metadata())
              .format,
          ).toBe("png");
        }
      expect(requests.every(([method]) => method === "GET")).toBe(true);
    } finally {
      await browser.close();
      rmSync(dir, { recursive: true, force: true });
    }
  },
  120000,
);
