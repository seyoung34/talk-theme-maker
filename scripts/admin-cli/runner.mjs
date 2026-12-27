import { build } from "esbuild";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { projectRoot, parseEnvFile } from "../envFile.mjs";
import { check, directory, target } from "./core.mjs";

function selected(file, keys) {
  const source = path.join(projectRoot, file);
  if (!existsSync(source)) return {};
  return parseEnvFile(
    readFileSync(source, "utf8")
      .split(/\r?\n/)
      .filter((line) =>
        keys.includes(
          line
            .trim()
            .replace(/^export\s+/, "")
            .split("=")[0]
            .trim(),
        ),
      )
      .join("\n"),
  );
}
export function config(options) {
  const publicKeys = [
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  ];
  const local = selected(".env.local", publicKeys);
  const [url, key] = publicKeys.map((k) => process.env[k] ?? local[k]);
  const names = ["TALKTHEME_ADMIN_EMAIL", "TALKTHEME_ADMIN_PASSWORD"];
  const admin = selected(".env.admin.local", names);
  const [email, password] = names.map((k) => process.env[k] ?? admin[k]);
  if (
    !email &&
    !password &&
    !options.apply &&
    ["import", "upsert"].includes(options.command)
  )
    return null;
  check(
    url && key && email && password,
    "missing public configuration or admin credentials",
    3,
  );
  return { ...target(url, options), url, key, email, password };
}
export async function bundle({ url, key }) {
  const result = await build({
    entryPoints: [path.join(directory, "harness/browser.ts")],
    bundle: true,
    globalName: "adminCli",
    write: false,
    platform: "browser",
    define: {
      "process.env": JSON.stringify({
        NODE_ENV: "production",
        NEXT_PUBLIC_SUPABASE_URL: url,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
      }),
    },
  });
  return result.outputFiles[0].text;
}
export async function run(settings, work) {
  delete process.env.DEBUG;
  const { chromium } = await import("@playwright/test");
  const { origin, ref, email, password } = settings;
  const script = await bundle(settings);
  const browser = await chromium.launch({ headless: true });
  let call;
  try {
    const page = await browser.newPage({ serviceWorkers: "block" });
    // Only our bundle executes on this origin, without loading application scripts.
    const landing = origin + "/__admin_cli";
    await page.route(landing, (route) =>
      route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
    );
    await page.goto(landing);
    await page.addScriptTag({ content: script });
    call = (method, input) =>
      page.evaluate(
        ([name, arg]) => window.adminCli[name](arg),
        [method, input],
      );
    const account = await call("login", { email, password }).catch(() => null);
    check(account, "login or app session verification failed", 3);
    return await work(call, { ref, origin, ...account });
  } finally {
    if (call) await call("logout").catch(() => {});
    await browser.close();
  }
}
