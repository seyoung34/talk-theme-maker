# compose 픽스처 (factory-v2 골든)

`factory-golden.json`과 `stretch-golden.json`은 factory-v2의 합성 순수 함수가 **같은 입력에서 낸 결과**다. 원본에 이식한 코드가 그 결과와 같은지
`../factoryParity.test.ts`가 값 하나하나 대조한다. 이 파일들을 손으로 고치지 않는다.

- 출처: factory-v2 `origin/integration/original-merge` `08683704a9b1cffd0bde80c3369006a56922ddeb`(결정 0021 포함), 2026-11-29.
- `factory-golden.json`
  - `baseManifest`: 가짜 제공자로 끝낸 실제 작업의 매니페스트 전체(`bubbles.compose` 포함).
  - `cases[]`: 작업 10개 + 합성 실루엣 4개. 각 항목은 그 작업의 `plan`·`bubbles`(매니페스트 조각), factory 화면(`app/lib/loadJobConfigs.ts`)이 같은 작업에서 읽는 입력(`input`), factory 순수 함수의 결과(`expected`: `createPlannedConfigs`의 설정·알림·배치 모드·방향, `toDesignSpec`, `fitVariantCanvases`).
  - 시각(`createdAt`·`updatedAt`)은 실행마다 달라 테스트가 0으로 맞춘다.
- `stretch-golden.json`: `solveStretch`를 `stretch/testImages.ts`의 합성 이미지에 돌린 전체 결과(진단 포함).
- `*.png`: 입력 이미지. `fake-mascot*.png`는 가짜 제공자 결과, `synthetic-*.png`는 실루엣을 그려 만든 것(긴 몸, 키 큰 몸, 머리가 왼쪽).
- `generate-factory-golden.factory-v2.txt`: 만든 스크립트. factory-v2 저장소의 `src/zzgolden/golden.test.ts`로 복사해 `GOLDEN_OUT=<폴더> npx vitest run src/zzgolden`으로 돌린다(factory 저장소에는 커밋하지 않았다). 이 저장소에서는 `.txt`라 빌드·린트에 걸리지 않는다.

## 한계 (같은 결과를 기대하면 안 되는 곳)

- 이미지의 **불투명 영역 상자**(`getOpaqueContentBox`)는 브라우저 캔버스로 재야 한다. 골든은 Node에서 같은 규칙으로(축소 없이) 잰 값을 **입력으로** 저장했고, 양쪽이 같은 값을 쓴다. 브라우저에서 잰 값은 256px로 줄여 훑고 가장자리를 한 칸 넓히므로 최대 약 0.01(1200px 이미지에서 11px) 어긋난다. 그 결과 `generateBubbleSet` 안의 캔버스 맞춤이 골든보다 최대 1px 다를 수 있다(3-3의 `scripts/verify-compose-browser.mjs`가 측정·보고한다).
- 캐릭터·상대 이미지는 같은 PNG다. 상대 쪽 경로(`partnerFile`)를 실제로 다르게 그린 이미지는 시험하지 않았다.
- `autoStretchVariant`(그림을 그려 늘림점을 푸는 단계)와 `generateBubbleSet`은 캔버스가 필요해서 이 골든으로는 비교하지 않았다. 풀이기 자체(`solveStretch`)만 합성 이미지로 비교한다. 캔버스 쪽은 `scripts/verify-compose-browser.mjs`가 헤드리스 Chromium에서 factory 코드와 직접 비교한다(`FACTORY_V2_DIR`를 주면).
- 매니페스트의 `continuation`·`partner`는 엔진이 작업의 말풍선 값(`bubbleValue`)을 먼저 읽고 계획(`plan`)으로 물러난다. factory 화면은 계획만 읽는다. 골든은 factory 쪽 입력을 매니페스트 값에 맞췄다(두 값이 다른 작업은 비교하지 않았다).

## 방향·가장자리 겹침 골든 (`facing-ledge-golden.json`)

- `facing[]`: `estimateFacingFromMask`의 상수(`topShare`, `decisiveShift`)가 갈리는 경계 근처의 합성 실루엣(몸통 사각형 + 머리 사각형, 머리 위치를 한 칸씩 옮김)과 factory 함수의 결과(방향·점수·상자). `sensitiveTo`는 그 상수를 바꾸면 결과가 달라지는 케이스다. factory에도 이 추정만 보는 테스트가 없다.
- `ledge[]`: 테두리 두께 2~6에서 `placeOnLedge`·`fitLedge`의 factory 결과. 겹침 상한(`ledgeSpec.overlapMax`)이 걸리는 4 이상을 포함한다.
- 만든 스크립트: `generate-facing-ledge-golden.factory-v2.txt`(factory 복사본의 `src/zzgolden/facing.test.ts`에서 실행, factory 저장소에는 파일을 만들지 않았다).
