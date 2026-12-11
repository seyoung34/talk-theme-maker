# 04. 엔진↔앱 통합 교차 리뷰 (unified-engine × unified-app)

- 리뷰 일시: 2026-12-11
- 리뷰 방식: 읽기 전용 정적 리뷰. 두 브랜치의 `origin/develop..HEAD` diff 전체(테스트 제외)와 계약에 걸린 주변 코드를 읽었다. 테스트·tsc·서버는 실행하지 않았다(작업 지시상 읽기 전용).
- 대상
  - 엔진 `talktheme-factory-v2` `feat/unified-engine-architecture` @ `33c1486` (develop `97e4afe` 기준 커밋 8개, 60파일 +1188/-170)
  - 앱 `kakaotalk-theme-maker` `feat/unified-app-architecture` @ `f5dfb4f` (커밋 5개, 50파일 +816/-106)

## 최종 판정: **APPROVE WITH NITS**

차단(Blocker) 이슈는 없다. 계약 6개 항목이 모두 1:1로 맞고, 정산 시점(`done`)과 B2 복합 ID 처리에서 비용이 누락되는 경로를 찾지 못했다.
다만 **Major 1건(M1, 단건 삭제 실패 시 소유자 전체 생성이 막힘)** 은 머지 전 수정 또는 운영 합의를 권한다. **배포 순서 1건(M2)** 은 릴리스 체크리스트에 넣어야 한다.

---

## 1. 엔진↔앱 계약 1:1 대조

| 계약 | 엔진 | 앱 | 판정 |
|---|---|---|---|
| `POST /api/engine/jobs` `styleTemplateId` | `app/api/engine/jobs/route.ts:43-45`에서 `ThemeBrief.shape.styleTemplateId`로 파싱하고 빈 문자열·File을 400 `INVALID_INPUT`으로 거부한다. `createEngineJob`(`engine-api.ts`)이 정규식으로 한 번 더 검사한다. | `app/api/ai/jobs/route.ts:53-58`에서 `isEngineStyleTemplateId`로 검사(400)하고 값이 있을 때만 전달한다. `styleTemplates.ts`의 id 목록이 엔진 `StyleTemplateId` enum 3종과 같다. 멱등 시그니처에 style이 들어가고(`TemplateGalleryClient`), handoff 복원 시 재검증한다. | ✅ 일치 |
| `DELETE /api/engine/jobs/:id` | Bearer 인증(401) → `getOwnedEngineJob`(남의 작업·없는 작업 404) → 실행 중 409 → 200 `{deleted:true}`. 그 밖의 오류는 500이다. | `lib/admin/aiOperations.ts:154-170`은 200/204만 성공으로 본다. 404는 이전 claim이 `pending`일 때만 성공으로 처리하고, 나머지는 fail-closed 502를 돌려준다. `X-Owner-Ref`에 `job.user_id`를 보내며, 생성할 때도 같은 ownerRef(`admin.user.id`)를 쓴다. | ✅ 일치 (M1 참고) |
| `GET /api/engine/health` `queue.paused` | `engine-health.ts:22-23`이 `queue: { paused: boolean }`을 돌려준다. | `lib/ops/engineQueue.ts:26-35`는 boolean `paused`를 우선 읽고, 예전 `status` 필드로 폴백한다. `paused` 판정을 `response.ok`보다 먼저 해서 503+paused도 `paused`로 분류한다. | ✅ 일치 |
| `snapshotReady` / `done` 분리 | `done = !isJobActive(job)`이고 `snapshotReady`는 따로 계산한다. 분리 모드에서 status는 `generateCandidates({deferSelection:true})` → `running`을 유지한다. `Promise.all([partner, background, kit, diagnosis])` → `ensureInitialSnapshot`이 끝난 뒤에야 `awaiting-approval`이 된다(`startThemeJob.ts:157-163`). 통합 모드도 `running`을 유지하다가 kit과 배경이 끝난 뒤 전환한다. 판정·키트·배경이 끝나기 전에 `done=true`가 나가는 경로는 없다. | `snapshotReady`는 타입과 정규화(`client.ts:252`)에만 쓰이고 동작에는 쓰이지 않는다. 정산은 `done===true`일 때만 일어난다. | ✅ 안전 |
| `POST /revisions` 스키마 | `EditableKind` 6종, `confirmedKinds` `.max(6)`, `failureText`·`revisionSummary`·busy 필터가 6종으로 확장됐다. 통합 모드에서는 kit 3종을 허용한다. | `client.ts` `editableKinds` 6종(같은 순서). `aiRevisionBody.ts`는 `length > editableKinds.length`(=6)를 거부하고 Set으로 중복을 제거한다. 라벨·칩(`editTargets.ts`)이 6종을 모두 다룬다. | ✅ 일치 |
| manifest `plan.mode` / `artStyleKo` | `planOf`가 `mode: "dark"`(다크일 때만)와 `artStyleKo`를 보낸다. | `manifest.ts:396-397`이 `light|dark`와 string을 받는다. `toRoleDraft`는 `themeMode`를 주입하고, `importPlatform`은 다크 폴백 배색을 실제 값으로 채워 넣는다. `useProjectAutoColors`가 다크 surface를 기준으로 쓴다. | ✅ 일치 (N6) |

## 2. DB·결제·정산 (고위험)

- **B2 마이그레이션** `20261210140000_scope_revision_engine_ids.sql`
  - 백필은 prefix 검사로 두 번 돌려도 안전하다. 부모 engine id가 전역 unique라서 scoped 값도 unique이고, 기존 `engine_job_id unique` 제약을 그대로 지킨다. 이전 구조에서 서로 다른 부모의 `rev-1` 두 개가 unique 위반을 일으키던 문제가 해소된다.
  - `attach_generation_engine_job`은 `security invoker`와 시그니처를 유지하므로 `create or replace`여도 기존 revoke/grant가 그대로 남는다. 구버전 앱이 보내는 `rev-1`도 서버가 scoped 값으로 바꿔 저장한다. 행은 `for update`로 잠근다. 부모 engine id는 한 번 정해지면 바뀌지 않으므로 부모 행을 잠그지 않아도 race가 없다.
  - 앱 쪽 키 생성(`revisionEngineKey`), 조회(`settleGenerationStatus` 자식 루프, `generationSweep` revision 분기), 중복 응답(`revisionLocalId`)이 모두 `${parentEngineId}:${revId}` 하나의 규칙을 쓴다. revisions route의 `id`가 곧 부모 engine id라서 DB 함수의 `parent_engine_id`와 같다.
- **`settleGenerationStatus`**: 환불 조건이 `failed|moderation_blocked|interrupted`에서 `failed`로 좁아졌다. 엔진 `JobStatus`/`EngineRevisionState` enum에는 앞의 두 값이 없어서 실제로 빠지는 환불은 없다. 실패 사유는 `errorCode` → `issues[].kind` → `"failed"` 순서로 기록한다.
- **M2 (배포 순서, 운영)**: 마이그레이션 → 신규 앱 순서로 배포해야 한다. 두 배포 사이에 구버전 앱이 돌면, 백필된 자식(`engine:rev-n`)을 `findGeneration(user, "rev-n")`과 `r.id === engine_job_id`로 찾지 못해 수정 정산이 신규 앱 배포 때까지 늦어진다. 비용이 없어지지는 않고 `running`에 머무를 뿐이다. 반대 순서도 구 행에서 같은 지연이 생긴다. 릴리스 노트에 "migration 적용 직후 앱 배포"를 명시해야 한다.
- **N1**: `scripts/verify-revision-engine-ids.mjs`가 `package.json` scripts와 CI에 연결되어 있지 않다. AGENTS 규칙대로 `npx supabase db reset`으로 확인했다는 기록도 diff에서 보이지 않는다.

## 3. 사용자 편집 보호·동시성 (R1~R9)

**앱**
- `setBy` 영속과 복원: `normalizeThemeDraft`/`cloneRoleDraft`가 spread를 써서 필드를 보존한다. `projectDraftToPlatform`과 `liftDraftFromPlatform`이 왕복을 지원하고 signature에 포함된다. persistence 테스트가 이 왕복을 덮는다. 편집 진입점 18곳에 `markUserRole`이 들어가 있다. ✅
- 최초 적용 비교: `touched`가 있고 `overwriteRoles`가 없으면 `reason:"comparison"`을 반환해 `AiRevisionCompare`로 보낸다. 적용 직전에 최신 draft로 다시 계산하고 kept role을 `operator`로 되돌린다. `captureBaseline`이 양 플랫폼의 visible role 전체라서 AI 외 role이 남는 문제는 없다. ✅
- `auto` 복귀: `resetAiRole`이 원본(또는 같은 revision의 staged)에서 해당 role만 merge하고 baseline을 갱신한다. ✅
- 자동저장 `conflict`/`stale`: `flushIssue`가 문자열 결과(`AutosaveFlushResult`)를 처리하고, 4개 경로 모두 `reason:"autosave"`와 안내 문구를 돌려준다. ✅ (N4)

**factory**
- `mergeSlotPatch`와 `PUT /slots`: patch는 최신 revision에 merge한다. stale일 때는 더 새 operator 값이 이긴다. operator 값은 auto 값을 이긴다. 결과가 같으면 쓰지 않는다. 자동 revision(`applyKitToSnapshot`/`autoApply`)은 `setBy==="auto"`인 슬롯만 움직인다. 같은 `serial(id)`가 직렬화한다. ✅
- `slotQueue.ts`: writer가 하나이고, 저장 중에 들어온 편집은 다음 batch로 넘어간다. 같은 슬롯은 마지막 값이 남는다. waiter는 batch별로 정산되고 실패하면 false다. 서버 스냅샷을 다시 불러온 뒤에도 `unsaved`를 위에 덮어 미저장 편집을 지킨다. ✅ (N2, N3)

## 4. PR4/PR5/PR6 파이프라인

- 캐릭터 실패: 분리 모드에서 `selected`가 없으면 `skipUnstarted`가 queued/running 자산을 `skipped`로, pending/running step을 `skipped`로 바꾸고 status를 `failed`로 둔다. 통합 모드 실패도 같다. 남는 step이 없어 `done=true`가 되고 환불로 이어진다. ✅
- `FinalTabArt` 순환: kit은 groupC에서 sheet 처리 직후 publish한 뒤 partner를 기다린다. 배경은 `tabArt.result`만 기다리고, partner는 tab art가 없고 캐릭터 스프라이트가 필요할 때만 기다린다. kit은 배경을 기다리지 않는다. gate는 첫 publish만 받고, `generateKit` 종료와 `kit()` finally에서 이중으로 release한다. `skipKit`도 즉시 release한다. 순환 대기는 없다. ✅
- 품질 안전장치: 공개 경로(`createEngineJob`, `/api/jobs` `startUserThemeJob`)는 quality를 4로 고정하고, 내부 fixture만 예전 tier를 쓴다. `qualityMode`(demo/real 승인 가드)는 diff에서 건드리지 않았다. 앱 `AI_GENERATION_QUALITY=4`와 맞는다. ✅
- PR6 조기 스냅샷: `initialSlotDescriptors`가 모든 슬롯을 만든다(kit/배경은 `default`, bubble의 partner id는 비어 있음). 이후 `applyKitToSnapshot`(auto면 값 종류와 무관하게 교체)과 `autoApply`(배경 default→asset, bubble partnerAssetId)가 채운다. 최종 결과는 기존 "kit 우선" 결과와 같다. ✅

## 5. 지적 사항

### Major (머지 전 수정 또는 운영 합의 권장, 비차단)

**M1. 단건 삭제가 소유자 단위 tombstone을 써서, 실패하면 그 사용자의 모든 신규 생성이 막힌다**
- 위치: 엔진 `src/pipeline/runtime.ts:287`(`deleteJobData`가 `deleteOwnerData(..., jobId)`를 재사용), `src/store/owner-delete.ts:26-42`, `src/pipeline/engine-api.ts:332-343`
- 현상: `deleteOwnerData`는 `onlyJobId`가 있어도 `acquireTombstone(ownerRef)`를 잡는다. 파괴 작업이 시작된 뒤 오류가 나면 tombstone을 `failed`로 남긴다. `assertOwnerAdmission`은 이 키가 있으면 막기 때문에, 관리자 단건 삭제 한 번이 실패하면 **해당 사용자의 모든 신규 생성과 수정이 409**가 된다. 관리자가 재시도해 성공할 때까지 이어진다. 성공 중에도 삭제 시간 동안 같은 사용자의 생성이 막힌다. 또 소유자 전체 삭제 경로와 달리 `reconcileJob`을 먼저 부르지 않는다.
- 수정 방안 (둘 중 하나)
  1. 단건 삭제는 owner tombstone 대신 job 단위 fence(`execution guard.claim(id,"deleting")` + `deletions/<id>` 매니페스트)만 쓴다. `onlyJobId`일 때 `acquireTombstone`/`updateTombstone("failed")`를 건너뛴다.
  2. 최소한 `onlyJobId` 경로의 실패는 tombstone을 `failed`로 남기지 않고 release한다. job 단위 `deletions/<id>` 매니페스트가 남아 재시도로 복구할 수 있다.
  - 그리고 `deleteJobData` 앞에 `runtime.reconcileJob?.(jobId)`를 추가한다. 이 경로를 다루는 테스트도 추가한다.

### Nit / 후속

- **N1**: 위 2절. PGlite 검증 스크립트를 npm script나 CI에 연결하고, `npx supabase db reset` 결과를 남긴다.
- **N2** (factory) `src/pipeline/snapshots.ts:47`: `patch`가 왔는데 `latest`가 없으면 patch 슬롯만으로 revision 1을 만든다. 이후 `ensureInitialSnapshot`이 "이미 있음"으로 보고 전체 슬롯을 만들지 않는다. 지금 Editor는 `!snapshot`이면 막지만 API 수준에서는 열려 있다. `!latest && request.patch`는 409(`StoreError("exists")`)로 거부하는 편이 안전하다.
- **N3** (factory) `app/editor/Editor.tsx:227`: `!value`(서버 null)이면 이미 알고 있던 스냅샷을 null로 덮는다. 조건을 `value && (!known || value.revision >= known.revision)`로 바꾸고, null은 `known`이 없을 때만 받는다.
- **N4** (앱) `useAiResultApply.ts:167, 219` 등: 자동저장이 conflict나 failed여도 draft·aiProject·undo는 이미 바뀐 상태에서 `ok:false`를 돌려준다. 패널은 `markApplied`를 하지 않으므로 "적용됨" 표시와 실제 draft가 어긋난다. `reason:"autosave"`는 "적용은 됐지만 저장 실패"로 따로 표시하거나 `markApplied`를 유지하는 쪽을 권한다.
- **N5** (앱) `useAiResultApply.ts:321`: `canResetAiRole`이 ref(`originalRef`)를 읽어서, 적용 직후 다시 렌더링되기 전까지 버튼 노출이 늦을 수 있다. state로 올리는 것을 권한다.
- **N6** (계약 명명) 엔진 `engine-compose.ts:46`: `artStyleKo`에 planner의 `artStyle`(영어일 수 있음)을 그대로 넣는다. 계약 주석에도 "text may be English"라고 되어 있다. 앱은 지금 표시하지 않지만, UI에 노출하기 전에 필드명이나 번역 정책을 정해야 한다.
- **N7** (엔진, 기존 패턴): kit 그룹 수정(`kit.ts:721`)이 `startStep(kit-n)`을 열면 `isJobActive`가 true가 되어, 수정이 진행되는 동안 부모의 `done`이 false로 돌아간다. 이미 있던 `rebuildProfile`(616)과 같은 패턴이다. 정산은 멱등이라 비용 문제는 없지만, 앱 폴링 UI가 `done` 재하강을 "생성 중"으로 보이지 않는지 확인할 필요가 있다.
- **N8** (factory) `mergeSlotPatch`: `updatedAt` 비교가 클라이언트 시계 문자열 비교이고, bubble 슬롯 patch는 값 전체를 바꾼다. 그래서 그 사이 auto로 바뀐 `characterAssetId`를 operator patch가 덮을 수 있다(설계상 "operator 우선"). 문서화해 두면 충분하다.
- **N9** (앱) 엔진 DELETE의 409(진행 중)를 앱은 일반 502 "다시 시도"로 보여준다. 관리자에게 "진행 중" 사유를 구분해 주면 좋다.

## 6. 검증

- 수행: 양쪽 diff 전체 정독. 계약 필드와 enum 대조(`StyleTemplateId`, `EditableKind`, `EngineRevisionState`, `JobStatus`). 정산·스윕·DB 함수 경로 추적. owner-delete와 coordination tombstone 의미 확인.
- 미수행: `npm test`, `npx tsc --noEmit`, `npx supabase db reset`, 엔진 vitest. 읽기 전용 지시 때문에 실행하지 않았다. 머지 전에 각 저장소 CI와 `db reset` 결과를 확인해야 한다.
