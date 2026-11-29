// 말풍선 합성(`lib/theme/engineResult/compose`)이 실제 브라우저(canvas)에서 factory-v2 골든과 같은 결과를 내는지 헤드리스 Chromium으로 확인한다.
// 서버(next dev)를 띄우지 않는다: esbuild로 페이지 번들을 만들고 빈 localhost 페이지에 넣어 돌린다. 새 의존성은 없다(esbuild는 이미 설치된 것, 브라우저는 playwright 설치본).
//
//   node scripts/verify-compose-browser.mjs                      # A·B만(원본 단독)
//   FACTORY_V2_DIR=E:/talktheme-factory-v2 node scripts/verify-compose-browser.mjs   # C도(같은 브라우저에서 factory 코드와 직접 비교, factory 저장소는 읽기만)
//
// A  브라우저가 잰 불투명 상자(`getOpaqueContentBox`) vs 골든이 입력으로 고정한 Node 값.
// B  매니페스트부터 `composeEngineBubbles` 전체(골든의 Node 크기를 입력으로 주고) vs 골든(설정·방향·캔버스 맞춤·레시피).
// C  같은 설정에서 factory `generateBubbleSet`과 원본 `generateBubbleSet`의 결과(PNG 바이트, 기하, 맞춤, 레시피) 비교.
//
// CI에는 넣지 않았다(브라우저가 필요하다). `generated:false`(데모) 케이스는 원본이 true로 강제하므로 B에서 골든과 달라야 정상이고, 값만 보고한다.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

const root = process.cwd();
const require = createRequire(path.join(root, "package.json"));
const esbuild = require("esbuild");
const { chromium } = require("@playwright/test");

const fixtures = path.join(root, "lib/theme/engineResult/compose/fixtures");
const golden = JSON.parse(readFileSync(path.join(fixtures, "factory-golden.json"), "utf8"));
const factoryDir = process.env.FACTORY_V2_DIR;
const tmp = mkdtempSync(path.join(os.tmpdir(), "compose-browser-"));

const failures = [];
const notes = [];
const fail = (where, message) => failures.push(`${where}: ${message}`);
const zeroTimes = (value) => JSON.parse(JSON.stringify(value, (key, item) => (key === "createdAt" || key === "updatedAt" ? 0 : item)));
const same = (a, b) => JSON.stringify(zeroTimes(a)) === JSON.stringify(zeroTimes(b));
/** 두 값의 구조(키·문자열·불리언)가 같으면 숫자 사이의 최대 차이, 구조가 다르면 Infinity. */
function maxNumericDiff(a, b) {
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b);
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return a === b ? 0 : Infinity;
  if (Array.isArray(a) !== Array.isArray(b)) return Infinity;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  let max = 0;
  for (const key of keys) {
    if ((a[key] === undefined) !== (b[key] === undefined)) return Infinity;
    max = Math.max(max, maxNumericDiff(a[key], b[key]));
  }
  return max;
}
const b64 = (name) => readFileSync(path.join(fixtures, name)).toString("base64");

async function bundle(entry, outfile, extra = {}) {
  await esbuild.build({ entryPoints: [entry], bundle: true, format: "iife", platform: "browser", target: "es2022", outfile, logLevel: "error", absWorkingDir: root, ...extra });
}

try {
  await bundle(path.join(root, "scripts/compose-browser/entry.ts"), path.join(tmp, "original.js"), { tsconfig: path.join(root, "tsconfig.json") });
  if (factoryDir) {
    const entry = path.join(tmp, "factory-entry.ts");
    const url = (p) => JSON.stringify(p.replaceAll("\\", "/"));
    const { writeFileSync } = await import("node:fs");
    writeFileSync(entry, [
      `import { generateBubbleSet } from ${url(path.join(factoryDir, "src/harness/compose/generate.ts"))};`,
      `import { base64ToFile, reviveConfig, summarizeSet } from ${url(path.join(root, "scripts/compose-browser/summarize.ts"))};`,
      `(window as any).__factory = { async glue(configs: any, files: Record<string, string>, platform: string) {`,
      `  const real = Object.fromEntries(Object.entries(files).map(([n, d]) => [n, base64ToFile(n, d)]));`,
      `  return summarizeSet(await generateBubbleSet({ me: reviveConfig(configs.me, real), you: reviveConfig(configs.you, real) } as any, platform as any, { autoFit: true }) as any);`,
      `} };`,
    ].join("\n"));
    await bundle(entry, path.join(tmp, "factory.js"), { tsconfig: path.join(factoryDir, "tsconfig.json"), absWorkingDir: factoryDir, nodePaths: [path.join(factoryDir, "node_modules")] });
  }

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  page.on("pageerror", (error) => fail("page", String(error)));
  // `crypto.randomUUID`(말풍선 레시피 id)는 보안 컨텍스트에서만 있다. localhost는 보안 컨텍스트로 취급되므로 요청을 가로채 빈 페이지로 답한다(서버 없음).
  await page.route("http://localhost/**", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>compose</title>" }));
  await page.goto("http://localhost/");
  await page.addScriptTag({ path: path.join(tmp, "original.js") });
  if (factoryDir) await page.addScriptTag({ path: path.join(tmp, "factory.js") });
  const userAgent = await page.evaluate(() => navigator.userAgent);
  console.log(`브라우저: ${userAgent.match(/HeadlessChrome\/[\d.]+/)?.[0] ?? userAgent}`);

  // ---- A: 불투명 상자
  const images = [...new Set(golden.cases.map((item) => item.input.image))];
  for (const image of images) {
    const expected = golden.cases.find((item) => item.input.image === image).input.characterSize;
    const got = await page.evaluate((data) => window.__compose.measure(data), b64(image));
    if (got.width !== expected.width || got.height !== expected.height) fail(`A ${image}`, `크기 ${got.width}x${got.height} ≠ ${expected.width}x${expected.height}`);
    const diff = Object.fromEntries(["x", "y", "width", "height"].map((key) => [key, got.content[key] - expected.content[key]]));
    const max = Math.max(...Object.values(diff).map(Math.abs));
    notes.push(`A ${image} (${got.width}x${got.height}): 불투명 상자 최대 차이 ${max.toFixed(5)} (≈${(max * Math.max(got.width, got.height)).toFixed(1)}px) ` + JSON.stringify(Object.fromEntries(Object.entries(diff).map(([k, v]) => [k, +v.toFixed(5)]))));
    // 브라우저는 256px로 줄여 훑고 가장자리를 한 칸씩 넓히므로 Node(축소 없음)와 한 칸(=1/256) 안쪽으로만 다르다.
    if (max > 3 / 256) fail(`A ${image}`, `불투명 상자 차이 ${max}가 3/256을 넘습니다`);
  }

  // ---- B: composeEngineBubbles 전체(골든의 Node 크기를 입력으로)
  const stripSolved = (design) => ({ ...design, variants: Object.fromEntries(Object.entries(design.variants ?? {}).map(([variant, value]) => { const { stretch, contentInsets, ...rest } = value; return [variant, rest]; })) });
  for (const item of golden.cases) {
    const forced = item.bubbles.compose?.generated === false;
    const manifest = { ...golden.baseManifest, plan: item.plan, bubbles: item.bubbles };
    const data = b64(item.input.image);
    const files = { "mascot-1.png": data, "partner-1.png": data };
    const sizes = { "mascot-1.png": item.input.characterSize, "partner-1.png": item.input.partnerSize ?? item.input.characterSize };
    const result = await page.evaluate(([m, f, s]) => window.__compose.pipeline(m, f, s), [manifest, files, sizes]);
    const where = `B ${item.name}`;
    if (!result.ok) { notes.push(`${where}: ok=false ${result.issues.join(" | ")}`); if (!forced) fail(where, `합성이 막혔습니다: ${result.issues.join(" | ")}`); continue; }
    const expected = item.expected;
    const diagnostics = result.diagnostics.map((d) => d.code);
    if (forced) {
      if (!diagnostics.includes("generated-forced")) fail(where, "generated-forced 진단이 없습니다");
      notes.push(`${where}: 강제됨 → 원형 ${result.planned.preset}(골든 ${expected.preset}), 배치 ${result.planned.placementMode ?? "-"}(골든 ${expected.placementMode ?? "-"}) [골든과 달라도 정상]`);
      continue;
    }
    if (diagnostics.includes("generated-forced")) fail(where, "생성 작업인데 generated-forced가 기록되었습니다");
    if (result.planned.preset !== expected.preset) fail(where, `원형 ${result.planned.preset} ≠ ${expected.preset}`);
    if ((result.planned.notice ?? undefined) !== (expected.notice ?? undefined)) fail(where, `알림 ${result.planned.notice} ≠ ${expected.notice}`);
    if (result.planned.poseKind !== expected.poseKind) fail(where, `poseKind ${result.planned.poseKind} ≠ ${expected.poseKind}`);
    if (result.planned.placementMode !== expected.placementMode) fail(where, `배치 ${result.planned.placementMode} ≠ ${expected.placementMode}`);
    const facing = { character: { facing: result.planned.facing.character.facing, source: result.planned.facing.character.source }, partner: { facing: result.planned.facing.partner.facing, source: result.planned.facing.partner.source } };
    if (!same(facing, expected.facing)) fail(where, `방향 ${JSON.stringify(facing)} ≠ ${JSON.stringify(expected.facing)}`);
    // 캔버스 맞춤(`fitVariantCanvases`)은 `generateBubbleSet` 안에서 **브라우저가 다시 잰** 불투명 상자를 쓴다(256px 축소). 골든은 Node 풀해상도 값을 쓰므로
    // 맞춤 결과가 1픽셀쯤 어긋날 수 있다. 구조는 같아야 하고 숫자 차이는 2픽셀 이내여야 한다. 차이가 있으면 그 사실을 따로 적는다(C가 같은 입력에서 factory와 정확히 같음을 보인다).
    let worst = 0;
    for (const platform of ["ios", "android"]) {
      const set = result.platforms[platform];
      for (const side of ["me", "you"]) {
        const exp = expected.sides[side];
        const base = exp.spec.design;
        const merged = { ...base, variants: { ...base.variants, first: exp.fit.first.spec.design.variants.first, group: exp.fit.group.spec.design.variants.group } };
        const diff = maxNumericDiff(zeroTimes(stripSolved(set.recipes[side].design)), zeroTimes(stripSolved(merged)));
        worst = Math.max(worst, diff);
        if (diff > 2) fail(`${where} ${platform} ${side}`, `레시피(풀이 전 부분)가 골든과 ${diff}px 넘게 다릅니다`);
        for (const variant of ["first", "group"]) {
          const bubble = set.bubbles.find((b) => b.side === side && b.variant === variant);
          const fit = exp.fit[variant];
          const d = Math.max(maxNumericDiff(bubble.fit.canvasBefore, fit.before), maxNumericDiff(bubble.fit.canvasAfter, fit.after));
          worst = Math.max(worst, d);
          if (d > 2 || bubble.fit.clampedBy !== fit.clampedBy) fail(`${where} ${platform} ${side}/${variant}`, `캔버스 맞춤 ${JSON.stringify([bubble.fit.canvasBefore, bubble.fit.canvasAfter, bubble.fit.clampedBy])} ≠ 골든 ${JSON.stringify([fit.before, fit.after, fit.clampedBy])}`);
        }
      }
    }
    if (worst > 0) notes.push(`${where}: 골든과 맞춤 최대 ${worst}px 차이(브라우저 측정 상자 때문, 구조는 같음)`);
    const solved = result.platforms.ios.bubbles.map((b) => `${b.role}:${b.size.width}x${b.size.height}@${b.geometry.stretch.x},${b.geometry.stretch.y}`).join(" ");
    notes.push(`${where}: ok · ${solved}`);
  }

  // ---- C: 같은 설정으로 factory와 원본의 generateBubbleSet 비교
  if (factoryDir) {
    for (const item of golden.cases) {
      const where = `C ${item.name}`;
      const hasUrlPart = ["me", "you"].some((side) => (item.expected.sides[side].config.parts ?? []).some((part) => part.sourceUrl));
      if (hasUrlPart) { notes.push(`${where}: 건너뜀 — factory는 /samples/*.png를 fetch한다(정적 페이지에 없음), 원본은 가져오지 않는다`); continue; }
      const data = b64(item.input.image);
      const files = { "mascot-1.png": data, "partner-1.png": data };
      const configs = { me: item.expected.sides.me.config, you: item.expected.sides.you.config };
      for (const platform of ["ios", "android"]) {
        const [original, factory] = await Promise.all([
          page.evaluate(([c, f, p]) => window.__compose.glue(c, f, p), [configs, files, platform]),
          page.evaluate(([c, f, p]) => window.__factory.glue(c, f, p), [configs, files, platform]),
        ]);
        const label = `${where} ${platform}`;
        const strip = (set) => ({ ...set, bubbles: set.bubbles.map(({ png, ...rest }) => rest) });
        if (!same(strip(original), strip(factory))) fail(label, "기하·맞춤·레시피·경고가 다릅니다");
        original.bubbles.forEach((bubble, index) => { if (bubble.png !== factory.bubbles[index].png) fail(label, `${bubble.role} PNG 바이트가 다릅니다`); });
        notes.push(`${label}: 말풍선 ${original.bubbles.length}개 PNG 바이트·기하·맞춤·레시피 ${failures.some((f) => f.startsWith(label)) ? "불일치" : "일치"}`);
      }
    }
  } else {
    notes.push("C: FACTORY_V2_DIR이 없어 건너뜀");
  }
  await browser.close();
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

for (const note of notes) console.log(note);
if (failures.length) {
  console.error(`\n불일치 ${failures.length}건:\n${failures.map((line) => `- ${line}`).join("\n")}`);
  process.exit(1);
}
console.log("\n브라우저 합성 확인 통과");
