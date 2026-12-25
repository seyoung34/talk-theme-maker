// @testing-library/jest-dom의 커스텀 matcher(toBeInTheDocument 등)를 vitest expect에 등록한다.
// DOM이 없는 node 환경에서는 쓸 일이 없고, 파일마다 다시 읽는 비용만 커서 건너뛴다.
if (typeof document !== "undefined") {
  await import("@testing-library/jest-dom/vitest");
}
// node와 happy-dom 모두 IndexedDB를 제공하지 않는다. 사용자 템플릿·복구 draft·자동 저장이 모두 IndexedDB에
// 있으므로, 저장소 계약을 실제 트랜잭션으로 검증할 수 있도록 in-memory 구현을 붙인다.
// 실제로 쓰는 테스트는 몇 개뿐인데 파일마다 읽으면 setup 시간의 절반을 차지해서, 처음 접근할 때 불러온다.
import { createRequire } from "node:module";
import { afterEach } from "vitest";

const require = createRequire(import.meta.url);
const indexedDbGlobals = [
  "indexedDB", "IDBCursor", "IDBCursorWithValue", "IDBDatabase", "IDBFactory", "IDBIndex", "IDBKeyRange",
  "IDBObjectStore", "IDBOpenDBRequest", "IDBRecord", "IDBRequest", "IDBTransaction", "IDBVersionChangeEvent",
];
for (const name of indexedDbGlobals) {
  Object.defineProperty(globalThis, name, {
    configurable: true,
    // `auto`가 위 이름을 모두 일반 값으로 다시 정의하므로 getter는 한 번만 실행된다.
    get() {
      require("fake-indexeddb/auto");
      return Reflect.get(globalThis, name);
    },
    set(value) {
      Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
    },
  });
}

// `globals: false`라서 Testing Library가 전역 `afterEach`를 찾지 못하고 자동 정리를 등록하지 않는다. 그러면 마운트된
// 채로 남은 컴포넌트가 테스트 파일이 끝나 `window`가 사라진 뒤에 다시 그리려다 `window is not defined`를 던져,
// 테스트가 전부 통과해도 CI가 실패한다. 전역만 열어 두면 Testing Library를 쓰는 파일에서만 스스로 등록한다.
Object.assign(globalThis, { afterEach });
