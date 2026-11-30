/**
 * Node 모듈 로더 훅: 저장소의 TypeScript 소스를 별도 번들러·의존성 없이 스크립트에서 쓰기 위한 것이다.
 *
 * - `@/…` 별칭을 저장소 루트로 해석한다(`tsconfig.json`의 `paths`와 같다).
 * - 확장자 없는 상대/별칭 import에 `.ts`/`.tsx`/`/index.ts`를 붙인다.
 * - `.json` 모듈에 `type: "json"` 속성을 붙인다(번들러 해석과 같은 동작).
 * 타입 제거는 Node 내장(strip-types)이 한다. 지워도 되는 문법만 쓰는 모듈만 불러올 수 있다.
 */
import { existsSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, resolve as resolvePath } from "node:path";

const root = resolvePath(dirname(fileURLToPath(import.meta.url)), "..", "..");
const candidates = ["", ".ts", ".tsx", "/index.ts", "/index.tsx", ".json"];

function probe(basePath) {
  for (const suffix of candidates) {
    const file = basePath + suffix;
    if (existsSync(file) && statSync(file).isFile()) return file;
  }
  return undefined;
}

export async function resolve(specifier, context, nextResolve) {
  let basePath;
  if (specifier.startsWith("@/")) basePath = resolvePath(root, specifier.slice(2));
  else if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file:") && !/\.[cm]?[jt]sx?$|\.json$/.test(specifier)) {
    basePath = resolvePath(dirname(fileURLToPath(context.parentURL)), specifier);
  }
  if (basePath) {
    const file = probe(basePath);
    if (file) {
      const url = pathToFileURL(file).href;
      return nextResolve(url, {
        ...context,
        importAttributes: file.endsWith(".json") ? { ...context.importAttributes, type: "json" } : context.importAttributes,
      });
    }
  }
  if (specifier.endsWith(".json") && !context.importAttributes?.type) {
    return nextResolve(specifier, { ...context, importAttributes: { ...context.importAttributes, type: "json" } });
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.endsWith(".json") && url.startsWith("file:")) {
    return nextLoad(url, { ...context, importAttributes: { ...context.importAttributes, type: "json" }, format: "json" });
  }
  return nextLoad(url, context);
}
