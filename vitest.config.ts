import { availableParallelism } from "node:os";
import path from "node:path";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  // Next.js keeps JSX as "preserve" for its compiler; component tests need a Vite transform.
  plugins: [react()],
  test: {
    setupFiles: ["./vitest.setup.ts"],
    globals: false,
    // 기본값(논리 코어 수 - 1)은 이 PC에서 worker 17개를 띄워 RAM을 고갈시키고, 코드와 무관한 5초 시간
    // 초과를 만들었다. CI 러너는 격리돼 있어 기본값을 그대로 쓴다. 필요하면 `--maxWorkers`로 바꾼다.
    // 테스트 파일마다 프로세스를 새로 띄우는 `forks`보다 시작이 빠르다. 파일별 격리는 그대로 유지된다.
    // `process.chdir()`은 worker thread에서 쓸 수 없다. 필요한 테스트는 자식 프로세스에서 실행한다.
    pool: "threads",
    maxWorkers: process.env.CI ? undefined : Math.min(6, Math.max(1, availableParallelism() - 1)),
    exclude: [
      "mobile/**",
      "node_modules/**",
      ".next/**",
      ".open-next/**",
      ".wrangler/**",
      "android-sample-theme/**",
      // Playwright 스펙은 `*.spec.ts`라 include 패턴에 걸린다. 러너가 달라 vitest에서는 실행할 수 없다.
      "e2e/**",
    ],
    // happy-dom은 파일마다 새로 만들어져서, 전체 실행에서 테스트 본문보다 환경 준비에 몇 배 더 많은
    // CPU를 썼다. 대부분의 `.ts` 테스트는 DOM이 필요 없으므로 node를 기본값으로 두고 컴포넌트(`.tsx`)만
    // happy-dom에서 돌린다. DOM이 필요한 `.ts`는 첫 줄에 `// @vitest-environment happy-dom`을 적는다.
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          environment: "node",
          // `scripts/**`는 Node 전용 `.mjs`라 TS로 옮길 수 없다. 운영 데이터를 되돌리는 판정처럼
          // 틀리면 손실이 나는 순수 로직은 그쪽에도 있어서, `.mjs` 테스트를 함께 받는다.
          include: ["**/*.{test,spec}.{ts,mjs}"],
        },
      },
      {
        extends: true,
        test: { name: "dom", environment: "happy-dom", include: ["**/*.{test,spec}.tsx"] },
      },
    ],
  },
  resolve: {
    // tsconfig의 "@/*" → "./*" 별칭을 vitest에서도 해석한다.
    alias: {
      "@": path.resolve(import.meta.dirname),
    },
  },
});
