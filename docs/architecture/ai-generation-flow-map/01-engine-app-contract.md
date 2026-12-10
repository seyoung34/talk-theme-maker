# 엔진↔앱 계약 층 조사 (읽기 전용)

- 기준: 앱 `kakaotalk-theme-maker` origin/develop `4007471` / 엔진 `talktheme-factory-v2` origin/develop `97e4afe` (엔진은 `git show origin/develop:<path>`로 읽음, 줄 번호는 그 기준)
- 범위: 정적 코드 읽기만. 서버 실행·테스트·실생성 없음. "미검증"은 코드 추론만 했다는 뜻.
- 표기: `A:` = 앱 저장소, `E:` = 엔진 저장소.

## 0. 핵심 요약

**지도 PR4/PR6를 안전하게 넣으려면 지켜야 할 계약 (가장 중요)**

1. **`done`은 "정산해도 되는 시점"이다.** 엔진 `done = !isJobActive(job)` (`E:src/pipeline/engine-job-state.ts:4-5`) 이고 `isJobActive`는 job.status(created/running) 또는 steps 중 pending/running 이 있는지만 본다. **asset 상태나 진단(diagnose)은 보지 않는다.** 앱은 `done` 첫 관측에서 `settle_generation_job`을 한 번 호출하고(`A:lib/billing/generationCredits.ts:91-94`), 이미 settled면 DB 함수가 아무것도 안 바꾼다(`A:supabase/migrations/20261206175805_generation_jobs_and_credits.sql:119-129`). 즉 **`done` 뒤에 쌓인 비용(판정 로그, 키트 이미지)은 영영 `cost_usd`에 안 들어간다.** → PR6에서 스냅샷을 먼저 내보내되, `done=true`는 판정·키트·배경 호출과 usage 파일 기록이 전부 끝난 뒤여야 한다. 스냅샷 준비(`snapshot-ready`)와 작업 종료(`done`)는 별도 신호여야 한다.
2. **결과 매니페스트·수정(revision)·정산이 모두 `done`에 묶여 있다.** `isResultReady`(=`!isJobActive && status ∈ awaiting-approval|approved`)가 매니페스트(409 NOT_READY)와 수정 요청(409 "첫 결과가 아직…")을 막고(`E:engine-result.ts:177-179,194`, `E:engine-revisions.ts:147`), 앱 DB는 부모가 `settled`일 때만 수정 예약을 허용한다(`reserve_generation_credit` 87행 부근). 조기 스냅샷으로 `done` 전에 결과를 쓰려면 progress 경로(`?progress=1`, `/assets` early)만 사용해야 하고, 수정은 `done` 이후로 유지된다.
3. **PR4(캐릭터 실패 후 skipped·부분 성공)의 종결 규칙.** 앱은 job.status `failed` → 전액 환불, `done`+그 외 → 전액 정산(부분 환불 없음). 따라서 "부분 성공"은 반드시 **`status=awaiting-approval` + `done=true`** 로 끝나고 누락 슬롯은 매니페스트의 `missing`/`app-default`로 표현해야 한다(과금 대상). "캐릭터 실패"는 반드시 **`status=failed`** 로 끝나야 환불된다. 둘 사이 중간 상태(예: 상대만 실패했는데 failed)는 환불/정산이 의도와 반대로 나온다. 또 `initial` asset이 `queued`로 남아도 `isJobActive`는 steps만 보므로 done이 되지만, 앱/에디터 쪽이 queued를 "진행 중"으로 읽을 수 있다 → skipped로 종결해야 한다(외부 검토 #8과 일치).
4. **엔진이 내는 job.status는 `created/running/awaiting-approval/approved/failed` 5개뿐이다** (`E:src/contracts/jobs.ts:24`). 앱 `settleGenerationStatus`의 `moderation_blocked`, `interrupted` 분기(`A:generationCredits.ts:89`)는 **엔진이 job 수준으로 절대 내지 않는 값**(죽은 분기). 안전 거부는 asset/step error 코드 문자열(`moderation_blocked` 포함)과 `issues[].kind`로만 나가고, 중단은 job `failed`로 기록된다(`E:runtime.ts:256`). 환불은 `failed` 하나로 다 처리된다.
5. **앱의 DB/모니터링에 계약 불일치 버그 후보 3건** (§5): ① 엔진 health는 `queue.paused:boolean`인데 앱은 `queue.status`를 읽음, ② `generation_jobs.engine_job_id`가 전역 UNIQUE인데 수정(revision)은 `rev-N`을 거기에 저장, ③ 앱 관리자 정리가 `DELETE /api/engine/jobs/:id`를 부르는데 엔진엔 그 라우트가 없음.

**위험 요소 한 줄 요약**: 정산이 "`done` 첫 관측 1회 + 이후 불변"이라서, PR6(조기 스냅샷)·PR4(조기 종결)에서 `done` 시점이 앞당겨지면 **비용 과소 기록과 부분 결과 과금**이 조용히 생긴다. 상태/usage/revisions 형식은 앱이 손으로 복제한 타입(`A:lib/theme/engineResult/client.ts`, `manifest.ts`)이라 엔진 변경이 컴파일 타임에 안 걸린다.

---

## 1. HTTP API & 호출 경로 표

### 1.1 인증·전송 공통

| 항목 | 앱 | 엔진 | 근거 |
|---|---|---|---|
| 기본 URL | env `TALKTHEME_ENGINE_URL` (끝 `/` 제거) | — | `A:lib/theme/server/aiEngineProxy.ts:58-71` |
| 공유 비밀 | `Authorization: Bearer ENGINE_API_TOKEN` | 상수시간 비교, 길이 24 미만/미설정이면 503 "닫힘" | A:73-81 / `E:src/pipeline/engine-api.ts:29-36` |
| Cloud Run IAM | `X-Serverless-Authorization: Bearer <OIDC ID token>` (SA 임퍼소네이션, audience=`ENGINE_OIDC_AUDIENCE` 또는 baseUrl origin). 프로덕션에서 SA 미설정이면 503 `ENGINE_AUTH_NOT_CONFIGURED`, 토큰 실패 502 `ENGINE_AUTH_FAILED`. 401/403 응답 시 토큰 캐시 무효화 | (Cloud Run 앞단) | A:82-92,142-145 |
| 소유자 식별 | `X-Owner-Ref: <ownerRef>` (Supabase user id, 개발 미리보기는 `dev-preview`, 헬스는 `ops-monitor`) | `OWNER_REF=/^[A-Za-z0-9_.:@-]{1,80}$/` | A:77 / E:engine-api.ts:56 |
| 타임아웃 | 요청마다 30초 AbortController, 본문 스트림 읽는 중에도 적용 → 초과 시 504 | — | A:132-176, 219-228 |
| 엔진 401/403 | 앱이 502로 바꿔 노출(`engineStatus`) | | A:191-193 |
| 응답 파일 | 32MB 제한, content-type 화이트리스트(png/jpeg/webp/json), nosniff | | A:195-215 |
| ID 검증 | `^[A-Za-z0-9._-]{1,100}$` + `..` 금지 (엔진 실제 jobId는 `YYYYMMDDTHHMMSSZ-xxxxxx`, `E:contracts/jobs.ts:5`) | | A:10,110-112 |

### 1.2 엔드포인트 계약

| # | 앱 라우트 (브라우저→앱) | 앱→엔진 호출 | 요청 | 응답 | 앱 후처리(과금) | 근거 |
|---|---|---|---|---|---|---|
| 1 | `POST /api/ai/jobs` | `POST /api/engine/jobs` (multipart) | `concept`(≤500), `ownerRef`, `idempotencyKey`(=예약 UUID), `quality`(1–4, 선택), `bubbleStructure`(선택, `auto`면 생략), `references`(≤4장, 각 ≤10MB, png/jpeg/webp, 매직바이트 검사) | 201/200 `{jobId, created}` | 예약→`beginGenerationDispatch`(reconciling)→성공 시 `attachGeneration`. 4xx면 즉시 환불(`engine_rejected`), ≥500이면 reconciling 유지(sweep이 처리), 네트워크 예외도 reconcile | A:`app/api/ai/jobs/route.ts:24-125` / E:`app/api/engine/jobs/route.ts:13-46`, engine-api.ts:92-203 |
| 2 | `GET /api/ai/jobs/:id[?progress=1]` | `GET /api/engine/jobs/:id[?progress=1]` | — | `EngineJobStatus`(§2.1) | **응답을 받을 때마다 `settleGenerationStatus` 실행** (폴링이 곧 정산 트리거) | A:`jobs/[id]/route.ts:17-53` / E:`app/api/engine/jobs/[id]/route.ts`, engine-api.ts:264-283 |
| 3 | `GET /api/ai/jobs/:id/manifest[?since=N]` | `GET /api/engine/jobs/:id/manifest[?since=N]` | `since`는 `^[1-9]\d{0,5}$`만 통과 | 매니페스트 JSON(+`changedSince/changedSlotIds`). job 미완료 409, 타 소유자 404 | 정산 없음 | A:`manifest/route.ts:28-31` / E:`manifest/route.ts`, engine-result.ts:192-206,256-262 |
| 4 | `GET /api/ai/jobs/:id/files/*path` | `GET /api/engine/jobs/:id/assets/*path` | 세그먼트 검증(`..`,`/`,`\` 금지) | 파일 바이트. **진행 중에는 progress ready 목록에 있는 파일만(early, immutable 캐시 헤더)**, 완료 후엔 매니페스트에 있는 파일만, sha 불일치 409 | 없음 | A:`files/[...path]/route.ts` / E:engine-result.ts:215-232 |
| 5 | `POST /api/ai/jobs/:id/revisions` | `POST /api/engine/jobs/:id/revisions` (JSON) | `instruction`(≤500), `selectedKind`, `confirmedKinds`(1–3), `dryRun`, `idempotencyKey`(dryRun 아니면 필수). 앱이 키를 예약 UUID로 교체 | 200/202 `EngineRevisionResponse`: `ready\|confirm\|unsupported\|nothing\|busy\|queued` | 비-dry-run: 예약(무료 수정 한도 판단 포함) → `queued`+`revision.id`면 attach, `ready/confirm/unsupported/nothing/busy`면 환불(`revision_not_queued`), 그 외 응답은 예외→reconcile | A:`revisions/route.ts:8-58`, `aiRevisionBody.ts` / E:`revisions/route.ts`, engine-revisions.ts:73-185 |
| 6 | `GET /api/ai/config[?jobId]` | 없음 (앱 DB만) | | `{engineConfigured, engineHost, billing:{generateCost,revisionCost,freeRevisionsPerJob,freeRevisionsRemaining,credits}}` | | A:`config/route.ts` |
| 7 | `GET/POST /api/ai/consent` | 없음 | | | AI 동의 기록(Supabase) | A:`consent/route.ts` |
| 8 | (개발 전용, 프로덕션 404) `GET /api/ai/jobs/:id/review`, `/review-files/*` | `GET /api/jobs/:id/review`, `/api/jobs/:id/files/*` | | | 엔진의 운영자용 경로(`/api/engine/*` 아님) | A:`review/route.ts:33`, `review-files/.../route.ts:44` |
| 9 | 관리자 정리 `lib/admin/aiOperations.ts` | `DELETE /api/engine/jobs/:id` | | 200/204(또는 404 재청구 시)면 성공 | `admin_claim_ai_cleanup`/`admin_finish_ai_cleanup` | A:`aiOperations.ts:156-185` — **엔진에 해당 DELETE 라우트 없음 (§5 B3)** |
| 10 | 계정 탈퇴 `lib/account/supabaseAccountDeletion.ts` | `DELETE /api/engine/owners/:ownerRef` | | 200/204만 성공. 엔진은 `{deletedJobs:number}` | | A:`supabaseAccountDeletion.ts:46-74` / E:`owners/[ownerRef]/route.ts` |
| 11 | 운영 모니터 `lib/ops/engineQueue.ts` | `GET /api/engine/health` | | 엔진: `{ok, queue:{paused:boolean}, activeJobs, storage}` 200/503 | 일시정지면 P1 알림 | A:`engineQueue.ts:12-41` / E:`engine-health.ts:3-23` — **필드 불일치 (§5 B1)** |
| 12 | 정산 스윕 `lib/ops/generationSweep.ts` | `GET /api/engine/jobs/:id` (부모 id) | | | §2.3 | A:`generationSweep.ts` |

### 1.3 취소·삭제·재시도·폴링

| 항목 | 현재 계약 | 근거 |
|---|---|---|
| **취소** | **엔진에도 앱에도 취소 API 없음.** 브라우저 `cancel()`은 폴링만 멈춘다(`useAiJob.ts:659-668`). 엔진 작업은 계속 돌고 정산은 다음 폴링/스윕에서 일어난다. 중단은 worker SIGTERM→`interruptJob`로만 | A:useAiJob.ts:659 / E:engine-worker.ts:51-59 |
| **폴링 주기** | 3초 시작, 3회마다 +1초, 최대 5초. 탭이 숨겨지면 2배. 클라이언트 active job TTL 30분 | A:useAiJob.ts:158,504-510 |
| **폴링 실패** | 상태 조회 예외 → 폴링 중단·실패 표시(재시도 없음). 파일 다운로드는 502/503/504·TypeError에 한해 최대 3회 지수 백오프, 동시 4개 | A:useAiJob.ts:520-530, client.ts:257-312 |
| **서버측 정산 보강** | 스윕이 한 틱에 2건만 처리. 대상은 `reserved/running/reconciling/failed` 중 `updated_at`이 10분 이상 지난 행. 엔진 미도달 reconciling은 15분 후 `dispatch_timeout_refund` | A:generationSweep.ts:7-36 |
| **멱등** | 앱 예약 UUID가 엔진 `idempotencyKey`(`^[A-Za-z0-9_.:-]{8,100}$`)가 된다. 같은 키 다른 소유자 409. 엔진 재호출은 `created:false`로 기존 job | E:engine-api.ts:57,119-150 |
| **엔진 용량 거절** | 429(소유자 동시 2개, 전역 4개, 일시정지)는 4xx라 앱이 즉시 환불 | E:engine-api.ts:70-73,200,312-314 |

---

## 2. 상태 전이 & 과금·정산 계약

### 2.1 엔진 → 앱 상태 JSON (`EngineJobStatus`)

엔진 정의 `E:engine-api.ts:236-252`, 앱이 손으로 복제한 타입 `A:lib/theme/engineResult/client.ts:79-94`.

| 필드 | 값/의미 | 앱이 쓰는 곳 |
|---|---|---|
| `status` | `created\|running\|awaiting-approval\|approved\|failed` | 폴링 종료 판단(`failed`), 정산 분기 |
| `done` | `!isJobActive` (status created/running **또는** step pending/running이면 false) | 폴링 종료, 정산 트리거 |
| `steps[]` | `{name,status}` — step status: `pending\|running\|succeeded\|failed\|skipped\|interrupted` | 진행 문구(`mapStepNameToPhase`의 정규식 `mascot/character/partner/integrated/kit/background/compose`) |
| `usage` | `{images, costUsd, unpricedCalls}` — 잡 폴더의 `planning/theme.json`, `failed-plan-*.json`, `logs/*.json`, `kit/**/model.json`, `judge/*.json`을 그때그때 합산(`E:usage-report.ts:64-104`) | 정산 시 `cost_usd`, `unpriced_calls` |
| `revisions[]` | 최근 20개 `{id:"rev-N", state:queued\|running\|succeeded\|partial\|failed, targets, failures[], imageCalls, links.manifest…}` | 수정 폴링·자식 정산 |
| `activeRevisionId`, `imageCalls`, `issues[]`(`image,kind,whatKo`), `links.manifest`(isResultReady일 때만), `progress`(?progress=1일 때만) | | UI |

> 주의: `usage`는 **호출 시점의 스냅샷 합계**이고 `costUsd`는 "알려진 비용의 합(하한)", `unpricedCalls>0`이면 하한이라는 뜻(`usage-report.ts:20-25`). 앱은 이 둘을 그대로 DB에 저장만 한다.

### 2.2 job 상태 전이와 앱 처리 (현재 코드)

| 엔진 관측 | 엔진 내부 근거 | 앱 처리 (`settleGenerationStatus`, `A:generationCredits.ts:88-103`) | DB 결과 |
|---|---|---|---|
| `status=failed` | `runThemeJob` 끝에서 `selected ? awaiting-approval : failed`(`E:startThemeJob.ts:132`), 캐릭터 후보가 없을 때 `selectCandidate`도 failed, SIGTERM·소유권 상실도 failed | `refundGeneration(job, "failed")` | refunded, 예약 크레딧 환불(`credit_cost>0`일 때만) |
| `status ∈ {moderation_blocked, interrupted}` | **엔진이 job 수준으로 내지 않음** | 환불 분기가 있으나 도달 불가(죽은 코드) | — |
| `done=true` (status awaiting-approval/approved) | 모든 step 종료 | `settle_generation_job(costUsd, unpricedCalls)` | settled, **크레딧은 이미 예약 때 차감됐으므로 추가 차감 없음**, cost_usd 기록(1회) |
| `done=false` | | 아무것도 안 함 | running 유지 |
| 순서 | `failed` 체크가 `done` 체크보다 먼저 | failed+done=true면 환불 | |

### 2.3 revisions 정산

| 엔진 revision.state | 앱 처리 | 근거 |
|---|---|---|
| `succeeded`, `partial` | 자식 행 `settleGeneration(child)` — **비용 USD는 null로 정산**, 크레딧은 예약 시점 값 그대로(부분 성공도 전액 과금) | A:generationCredits.ts:95-101 |
| `failed` | 자식 행 환불(`revision_failed`) | 동일 |
| `queued`, `running` | 대기 | 동일 |
| 수정 요청 자체가 `ready/confirm/unsupported/nothing/busy`로 응답 | 그 자리에서 환불 | A:revisions/route.ts:48 |

- 엔진 revision 상태 산정: 대상 asset이 모두 queued면 queued, 일부 running이면 running, 대기 끝 후 `성공 수 == targets 수`면 succeeded, 일부면 partial, 0이면 failed (`E:engine-revisions.ts:35-58`).
- **무료 수정**: `generation_limits.free_revisions_per_job`(기본 2, 마이그레이션 11행). 수정 예약 시 `is_free_revision` 이면 `credit_cost=0`(87-88행). 환불된 수정은 카운트에서 제외(`status <> 'refunded'`). 따라서 무료 수정이 `failed`로 환불되면 횟수가 돌아온다. `partial`은 환불 안 되므로 무료 횟수를 소모한다. 부모 `generate`가 `settled`여야 수정 예약 가능(`generation_parent_not_found`).
- 수정 비용(`usage.costUsd`)은 부모 잡 폴더에 같이 쌓여 부모 `usage`에 섞이지만, **부모는 이미 정산된 뒤라 반영되지 않는다.** 자식 행의 `cost_usd`도 null. → 수정 원가는 DB 어디에도 정확히 기록되지 않는다(미검증: 운영 대시보드가 이 열을 쓰는지).

### 2.4 스윕 (`A:lib/ops/generationSweep.ts`)

| 행 상태 | 조건 | 동작 |
|---|---|---|
| `reconciling` + engine_job_id 없음 | updated_at 15분 경과 | `failed`로 선점 후 `dispatch_timeout_refund` 환불 (엔진이 실제로 작업을 받았어도 환불됨) |
| `reserved`/`failed` | 10분 경과 | `reservation_expired` 환불 |
| `running`/`reconciling` + engine id 있음 | 10분 경과 | updated_at 갱신 후 엔진 GET → `settleGenerationStatus`. revision이면 **부모** 엔진 id로 GET 후 `revisions[]`에서 자기 id를 찾아 `{status:state, done:succeeded|partial}`로 합성 |
| 엔진 조회 실패 | | `failures++`만, 다음 틱 재시도 (무한 running 방지 상한 없음) |

### 2.5 지도 v47 PR6/PR4가 지켜야 할 계약 조건 (체크리스트)

**PR6 (조기 스냅샷 + 판정 수명 분리)**

| # | 조건 | 이유(코드 근거) |
|---|---|---|
| P6-1 | `done`(=isJobActive 거짓)은 **판정(diagnose)·키트·배경이 모두 끝나고 usage 파일이 써진 뒤**에만 참이 된다. 스냅샷 저장/조기 결과는 `done`이 아닌 별도 신호(progress `bubbles.final`, 새 필드 등)로 | 정산 1회·불변(§2.2), usage는 폴더 합산(`usage-report.ts:64`) |
| P6-2 | diagnose를 `void`로 빼면 러너가 소유권을 반환하고 워커가 종료될 수 있다 → 판정 호출은 `runThemeJob` 반환 전에 수거하거나 영속 후속 작업으로 등록 | `runner.ts:63-74`, `engine-worker.ts:63-71`. `V2_CHARACTER_JUDGE=off`(기본)이면 모델 호출이 없어 비용 0이지만(`selectCandidate.ts:35-44`), on이면 `judge/candidates-N.json`이 usage에 잡힌다 |
| P6-3 | 현재 `awaiting-approval` 상태 기록(`startThemeJob.ts:132`) 뒤에 `ensureInitialSnapshot`(133)이 돈다 → **status가 스냅샷보다 먼저 awaiting-approval이 되는 구간이 이미 있다.** 이 구간에 `done`(steps 모두 종료)이면 앱이 정산하고 매니페스트를 요청 → 스냅샷 없으면 계획 기본값으로 만든 매니페스트가 revision 1로 굳는다(`readSlotValues`의 스냅샷 없음 경로, `export-package.ts:19-34`) | 조기 스냅샷 도입 시 이 순서를 정리해야 한다 |
| P6-4 | 방향(facing)을 스냅샷 전 마스크 추정으로 고정(확정 결정)하면 `bubbles.compose.characterFacing`는 "판정이 정한 값"이 아니라 "추정 값"이다. 늦게 판정이 달라지면 **새 매니페스트 revision**(내용 변경 시 revision+1, `engine-result.ts:184-186`)이 생기는데 앱은 `since`로만 변경을 받는다 → 정책(재합성 허용 여부) 필요 | 외부 검토 #6과 일치 |
| P6-5 | 앱이 progress의 `bubbles.final`을 한 번만 받아 **고정**한다(`useAiJob.ts:459` "compose bubbles exactly once"). `final`의 조건(캐릭터+상대 확정+judged)을 바꾸면 앱 합성 시점이 바뀐다 | `engine-progress.ts:74-80` |

**PR4 (캐릭터 실패 후 skipped, 부분 성공 종결)**

| # | 조건 |
|---|---|
| P4-1 | 캐릭터 실패 → job.status=`failed`, 이미 만든 후속 asset(partner/background/kit)은 `skipped`, **running/pending step을 남기지 않는다**(그래야 `done=true`가 되어 폴링이 끝나고 앱이 환불). 실패 이유는 `issues[]`로(`useAiJob.ts:478-483`이 `issues[0].kind`로 실패 분류). |
| P4-2 | 부분 성공 → status=`awaiting-approval`, `done=true`, 누락 슬롯은 매니페스트 `missing`/`app-default`(매니페스트 스키마가 허용). 이 경우 **전액 과금**이다(부분 환불 개념 없음). 제품 결정이 필요하면 앱 정산 규칙 변경이 따라야 하며 엔진만 바꾸면 안 된다. |
| P4-3 | 최고 품질 고정 시 앱이 보내는 `quality`(1–4)는 무시되더라도 **요청 검증(1–4가 아니면 400)을 유지**해야 구 클라이언트가 안 깨진다(`E:jobs/route.ts:21-23`). |
| P4-4 | skipped로 남기는 asset의 이미지 호출은 이미 usage에 반영돼 있어야 한다(만들었다가 버린 비용도 `costUsd`). |

---

## 3. 자산 전송·스냅샷·역할(Role) 데이터 계약

### 3.1 매니페스트 (`E:src/contracts/engine-result.ts` ↔ `A:lib/theme/engineResult/manifest.ts`)

- 엔진: zod 스키마 + 앱 슬롯 목록으로 검증(`engineResultManifestFor`, `E:engine-result.ts:26-27`). 슬롯 id/role 누락·불일치는 엔진에서 거른다.
- 앱: **zod를 쓰지 않고 손으로 쓴 파서**(`manifest.ts` `readPlan` 370-400 등). 두 정의가 별개 파일이라 필드 추가가 자동 전파되지 않는다.
- 슬롯 status: `generated | kit | code-background | color | app-default | bubble-material | missing`. 이미지 슬롯은 `assetPath`가 `assets[]`의 항목을 가리킨다.
- 에셋 파일은 불변(같은 경로=같은 바이트)이고 `sha256`을 앱이 캐시 키로 쓴다(`fetchReadyAssets`, `client.ts:268-312`).
- **role-only 전송**: `roles: { [role]: {assetPath,width,height,platforms[]} }` — 플랫폼 간 동일 바이트를 한 경로로 합치고 role별 최대 크기를 대표로 한다(`engine-result.ts:100-114`). 앱 `toRoleDraft.ts`가 두 플랫폼을 하나의 `RoleDraft`로 가져온다(한 플랫폼만 에셋이고 반대가 missing/app-default이면 그 에셋을 공유, `toRoleDraft.ts:18`).
- `bubbles`: `mode`(separated/integrated), `axes`, `continuation`, `partner`, `characterPath`, `partnerPath`, `adjust`, `compose`(archetype, generated, bodyShape, poseKind, poseContact, characterFacing, partnerFacing). 앱은 말풍선을 자기 브라우저에서 합성한다.
- 변경분: `?since=N` → `changedSince`, `changedSlotIds`(두 필드는 함께 존재해야 함). 앱 `useAiJob.ts:289-291`이 `since` 불일치를 에러로 취급.

### 3.2 점진 반영(progress) 계약

| 필드 | 의미 | 근거 |
|---|---|---|
| `seq` | plan·ready·bubbles 내용 해시(32비트). 바뀔 때만 앱이 처리 | `E:engine-progress.ts:87`, `A:useAiJob.ts:456-457` |
| `planReady`, `plan` | 계획이 저장되면 제목·팔레트·모드 등 | |
| `ready[]` | **succeeded(또는 그룹 생성 중인 키트 running) + 현재 적용된 asset만**, `{group: background\|character\|partner\|kit, role?, slotIds[], assetPath, assetId, sha256, bytes, width, height}`. 같은 바이트는 한 항목으로 | engine-progress.ts:21-25,53-64 |
| `bubbles.final` | 캐릭터 경로 있음 && 상대 확정(성공 또는 skipped/failed/interrupted로 settled) && **판정이 그 캐릭터 이미지에 대해 기록됨** | engine-progress.ts:72-80 |
| 파일 접근 | `/assets/<path>` 가 ready 목록에 있을 때만 early로 허용 | engine-result.ts:215-223 |

- 앱 `EngineProgress` 타입은 엔진 contract를 주석으로 "mirror"한다고 적어 놓은 **수동 복제**(`client.ts:64`).
- 스냅샷 파일(`edits/slots-N.json`)은 엔진 내부 저장물이고 **앱에 직접 전달되지 않는다.** 앱은 매니페스트(슬롯 값을 반영한 결과)만 본다. 따라서 "스냅샷 JSON 계약"은 엔진 내부 계약이며, 앱이 보는 것은 `readSlotValues`가 스냅샷 유무에 따라 다른 값을 낸다는 간접 효과뿐이다(스냅샷 있음: 스냅샷 값, 없음: 계획 기본값, `export-package.ts:19-34`).

### 3.3 팔레트 링크, 다크, 그림체

| 주제 | 엔진 | 앱 | 계약 상태 |
|---|---|---|---|
| 팔레트 링크 `#ffffff` vs `app-default` | 팔레트 인덱스(0 내 말풍선, 1 상대 말풍선, 2 외곽선, 3 포인트)가 없으면 `at(palette,i) ?? "#ffffff"`(`harness/colors/chat.ts:22-23`, `dark.ts:64-66`)이 흰색을 채운다. 반면 내보내기 슬롯 해석은 값 없으면 `app-default`(`harness/export/slots.ts:117,137`). `paletteLinkRaw`는 `raw[index]`만 돌려주는 단순 함수(`contracts/theme-colors.ts:7`) | 매니페스트에서 `color`(hex) 또는 `app-default`로만 받는다. `app-default`면 `importPlatform.ts:75`에서 앱 기본값 유지 | **미리보기 경로는 흰색, 내보내기 경로는 앱 기본**이 갈리는 지점. 어느 쪽이 매니페스트에 나가는지는 `resolveSlots` 경로(내보내기 쪽) |
| 다크 | `plan.mode` 는 **다크일 때만** 기록(`absent = light`, `engine-result.ts:85-86`). 서버가 `V2_DARK_THEME=on/1`일 때만 다크 작업 가능(`options.ts:37`, 에디터에 스위치 노출 `history.ts:100`) | 앱 `readPlan`은 `mode`를 **읽지 않는다**(`manifest.ts:370-400`에 해당 필드 없음). 다크 색은 `color` 슬롯 hex로만 전달됨. 앱 문서상 다크 보류 | 다크 켜진 엔진이 만든 결과도 앱은 "색 슬롯 값이 어두운 밝은 테마"로 읽는다. 앱이 다크를 지원하려면 `mode`를 읽고 대응하는 앱 쪽 슬롯(배경·텍스트 대비 등) 결정이 필요(앱 결정 D-1) |
| 템플릿 그림체 `artStyle` | `ThemePlan.artStyle`(optional, `trim().max(600)`, `plan.ts:141`) + `artStyleSource`. 프롬프트 조립(`production.ts:55-57`)이 `brief.styleTemplateId && plan.artStyle` 이면 템플릿 노트를 비운다 | **매니페스트 `plan`에 `artStyle`이 없다**(`EngineResultPlan`, `engine-result.ts:78-93`). 앱은 `styleTemplateId`·`photoTemplate`도 **엔진에 보내지 않는다**(`A:jobs/route.ts:51-70`은 concept/quality/bubbleStructure/references만). 엔진 라우트도 `styleTemplateId`를 파싱하지 않는다(`E:jobs/route.ts:36-39`) | **그림체 템플릿은 현재 앱→엔진 입력 경로가 없다.** `EngineJobInput.brief`의 타입(`styleTemplateId` 포함, engine-api.ts:65)만 열려 있다. "AI 생성 템플릿"을 앱에서 쓰려면 요청 필드 추가가 계약 변경이다 |

---

## 4. 엔진 내부 구조 중 계약에 새어나오는 부분 (PR1~PR6 영향)

| 엔진 변경(지도 PR) | 앱이 영향받는 계약 | 필요한 조치 |
|---|---|---|
| PR3: 계획 `artStyle` 필수 검증 | 매니페스트에 안 나감 → 앱 영향 없음. 옛 계획 읽기 호환 필수(`getProjectView`가 옛 job을 읽음) | 엔진 내부로 한정, 호환 시험만 |
| PR4: 캐릭터 실패 종결 | §2.5 P4-* | status/steps/asset 종결 일관성, `issues[]`의 `kind` 안정 |
| PR5: 최종 탭 결과 공유·배경 조기 | progress `ready[]`에 배경/키트가 일찍 나타남 → 앱 미리보기가 더 일찍 부분 결과를 받음 | 배경이 `ready`에 들어갈 때 이미 최종 바이트여야 함(early 파일은 immutable 캐시 `max-age=31536000`, `E:assets/route.ts:36`) → **조기 노출된 파일을 이후 같은 경로로 덮어쓰면 안 됨** |
| PR6: 조기 스냅샷 | §2.5 P6-* | `done` 분리 |
| 이미지 폴백/일시정지 | health의 `queue.paused` 의미, 429 | §5 B1 정정 필요 |
| 호출 수 단위(외부 검토 #10) | 앱이 보는 `imageCalls`, `usage.images`, `revisions[].imageCalls`의 단위가 서로 다름 | 앱은 `usage.costUsd`만 정산에 쓰므로 영향 작음. 대시보드 표기만 정의 |

---

## 5. 구조적 결합 지점 & 공유 계약 층 후보

### 5.1 확인한 불일치·버그 후보 (코드 근거, 실행 검증 없음)

| ID | 내용 | 근거 | 영향 | 수정 방향 |
|---|---|---|---|---|
| **B1** | 헬스 응답 필드 불일치. 엔진은 `queue:{paused:boolean}`(`engine-health.ts:23`)인데 앱은 `payload.queue.status === "paused"/"running"/"idle"`를 읽는다(`engineQueue.ts:28,35-38`). 앱 시험이 `{queue:{status:"paused"}}` 모의 응답을 써서(`engineQueue.test.ts:18,32`) 통과 | | 일시정지 P1 알림이 실제 엔진에서는 **발생하지 않음**(정상 200이면 "unknown", 503이면 "unavailable") | 공유 헬스 스키마로 양쪽 시험 |
| **B2** | `generation_jobs.engine_job_id`가 **전역 UNIQUE**(마이그레이션 23행)인데, 수정 행은 `revision.id`(`rev-1`…)를 저장(`revisions/route.ts:47`). `rev-N`은 job마다 1부터 시작 | | 두 번째 잡(누구든)의 첫 수정에서 `attach_generation_engine_job`이 unique 위반 → 앱은 `reconcileGeneration`으로 보류하는데 **엔진에는 이미 수정이 큐에 들어간 상태**. (추가 확인 필요: 앱 시험이 이 경로를 커버하는지, 운영에서 이미 발생했는지) | 자식 행에는 `engineId:rev-N` 같은 복합 키 저장 + `findGeneration`/sweep(`generationSweep.ts:52`)의 매칭 수정 |
| **B3** | 앱 관리자 정리가 `DELETE /api/engine/jobs/:id`를 호출(`aiOperations.ts:156-170`)하지만 엔진 `jobs/[id]/route.ts`는 GET만 export. 주석도 "삭제 엔드포인트가 미지원일 수 있다"고 인정 | | 정리 작업이 항상 405 → `cleanup_state=failed` | 엔진에 소유자 확인 삭제 라우트 추가 또는 앱 기능 제거 |
| **B4** | 죽은 상태 분기: 앱 `moderation_blocked`/`interrupted` job 상태(`generationCredits.ts:89`)는 엔진이 안 냄 | E:jobs.ts:24 | 혼동만 유발. 안전 거부 분류는 `issues[].kind`·에러 코드 문자열 정규식(`failureKind.ts:4`) | 엔진 에러 코드 enum을 계약으로 공유하고 앱 분기 제거 |
| **B5** | 파일 경로 라우트가 둘: 사용자용 `/api/engine/jobs/:id/assets/*`, 운영자용 `/api/jobs/:id/files/*`·`/review`. 후자는 앱에서 개발 환경 전용 | | 계약 표면이 이중 | 운영자 경로는 계약 밖으로 명시 |
| **B6** | 클라이언트 취소가 엔진을 멈추지 않음 → 사용자가 취소해도 크레딧은 정산되고 비용 발생 | useAiJob.ts:659 | 제품 결정 필요(취소 시 환불 정책) | 엔진 취소 API 추가 시 `status=failed`+`interrupted` 규칙 정의 |
| **B7** | 수정 원가가 어디에도 정확히 기록 안 됨(§2.3). 부모 정산 뒤에 쌓이는 비용은 영영 미반영 | | 원가 분석 왜곡 | usage를 revision 단위로 분리해 응답에 포함 |

### 5.2 암묵적 결합 목록

| 결합 | 양쪽 위치 | 위험 |
|---|---|---|
| 상태 타입 수동 복제 | `A:client.ts:10-94`(EngineJobStatus, Revision*, Progress) ↔ `E:engine-api.ts:236`, `contracts/engine-revision.ts`, `engine-progress.ts` | 필드 추가/이름 변경이 컴파일에 안 걸림. 앱은 파싱 없이 `as EngineJobStatus` 단언(`client.ts:245`) |
| 매니페스트 파서 이중 구현 | `A:manifest.ts`(수동) ↔ `E:contracts/engine-result.ts`(zod) | `plan.mode`, 신규 필드가 앱에서 조용히 버려짐(§3.3 다크). 앱 파서가 모르는 enum 값이면 거부해 전체 실패(예: 새 슬롯 status) |
| step 이름 규칙 | 앱 정규식 `mascot-N, partner-N, integrated-N, kit-N, background`(`client.ts:133-157`) ↔ 엔진 step 이름 | 새 step(예: 판정, 탭 시트)을 추가하면 앱은 기본값 "kit" 단계로 표시 |
| 슬롯 id/role | 엔진은 앱 슬롯 목록을 주입받아 검증(`engineResultManifestFor`, `engine-result.ts:26-27` — `@/harness`의 `exportSlotsOf`) ↔ 앱 `lib/theme/manifest` | 엔진이 쓰는 슬롯 목록이 **앱과 별도 복사본**인지 동기화 방식이 없다(미검증: 두 저장소 간 슬롯 목록 동기화 스크립트 존재 여부는 이번 조사에서 못 봄). 슬롯 키 불일치는 엔진에서 매니페스트 생성 실패(409)로 나타남 |
| 상수 중복 | 엔진: 컨셉 ≤500, 참고 이미지 ≤4장·10MB, 수정 지시 ≤500, 키 정규식, quality 1–4, ownerRef 정규식 ↔ 앱: 동일 숫자 재구현(`jobs/route.ts:47,73-76`, `aiRevisionBody.ts:13,22`) | 한쪽만 바꾸면 한쪽에서만 거절. 앱은 400으로 먼저 걸러 엔진 메시지와 다를 수 있음 |
| 에러 응답 형식 | 엔진 `{error: 한국어}`만, 코드 없음. 앱은 `{error, code?}` | 앱 `classifyAiFailure`(`failureKind.ts`)는 문자열 정규식. 안정적 에러 코드 없음 |
| 헬스 형식 | B1 | |
| 과금 상수 | 앱 DB `generation_limits`(generate_cost, revision_cost, free_revisions_per_job=2, 사용자/전역 한도) ↔ 엔진 `ENGINE_MAX_ACTIVE_PER_OWNER`(2)·`ENGINE_MAX_ACTIVE_JOBS`(4)·`ENGINE_MAX_REVISIONS_PER_JOB`(20) | 앱 한도가 엔진 한도보다 느슨하면 엔진 429→앱 즉시 환불, 정상 동작이지만 UX는 "한도 도달"로 보임 |

### 5.3 공유 계약 층 후보 (버전 관리 대상)

| 후보 | 담을 내용 | 현재 위치 | 비고 |
|---|---|---|---|
| **C1 job 상태·정산 신호** | `JobStatus` enum, `done` 의미("정산 가능"), `usage`, `issues[].kind`, 종결 규칙(§2.5), 에러 코드 enum | 엔진 `contracts/jobs.ts`, `engine-api.ts`; 앱 `client.ts`, `generationCredits.ts` | 가장 시급. `done`을 "정산 가능"으로 명문화하고 `snapshotReady` 같은 별도 신호를 추가하는 것이 PR6 선결 조건 |
| **C2 매니페스트·progress** | 이미 엔진 `contracts/engine-result.ts`·`engine-progress.ts`에 zod로 존재(앱 의존 없이 zod만 의존하도록 설계됨, 주석 `engine-result.ts:222`) | 두 저장소 | 앱은 수동 파서 유지 중. 공용 패키지(또는 버전 붙은 JSON Schema 생성물)로 내보내고 앱은 어댑터만 두는 방안 |
| **C3 수정(revision) 프로토콜** | `EngineRevisionRequest/Response/Summary`, 상태 enum, 무료·유료 규칙의 입력(어떤 응답이 환불 대상인지) | 엔진 `contracts/engine-revision.ts`, 앱 `aiRevisionBody.ts` + `client.ts` | 환불 대상 응답 목록(`ready/confirm/unsupported/nothing/busy`)이 앱 코드에만 있음 → 계약에 포함 |
| **C4 요청 입력 규칙** | concept/quality/bubbleStructure/references/styleTemplateId 한도·정규식 | 양쪽 중복 | 템플릿 그림체 전달 시 여기에 추가 |
| **C5 운영 신호** | health 스키마, 일시정지, 429 의미 | B1 | |
| **C6 계약 버전** | `ENGINE_RESULT_VERSION=1`만 있고 상태/요청 JSON 버전이 없음, 앱은 구 엔진을 위해 쿼리(`?progress=1`)를 "old engines ignore" 방식으로 처리(`jobs/[id]/route.ts:32`) | | 능력 협상(`GET /api/engine/capabilities` 등) 또는 응답 `contractVersion` 필드를 정산 신호와 함께 도입하면 PR4/PR6를 점진 롤아웃할 수 있다 |

**권장 순서**: C1(정산 신호·종결 규칙 명문화 + 시험)을 PR4/PR6 선결 조건으로 두고, B1·B2·B3은 엔진 구조 변경과 무관하게 앱에서 따로 처리. C2~C4는 공용 패키지 분리 시 한 번에 옮긴다.

---

## 6. 확인하지 못한 것

- 프로덕션 DB의 실제 `generation_jobs` 데이터, B2의 실제 발생 여부, 운영 대시보드가 `cost_usd`를 쓰는 방식.
- 엔진의 Cloud Run 배포 설정(`ENGINE_API_TOKEN` 등)과 실제 응답 지연.
- `V2_CHARACTER_JUDGE`의 운영 값(기본 off). on이면 판정 비용이 usage에 들어간다.
- 앱이 쓰는 슬롯 목록과 엔진 `exportSlotsOf` 간 동기화 절차.
- `ensureInitialSnapshot` 내부, 키트/배경 asset 종결 코드(`assets.ts`, `kit.ts`)는 이번에 전부 읽지 않았다(외부 검토 문서의 근거 줄 번호에 의존).
- 로컬 현재 엔진 워크트리 HEAD(`56c63cf`)는 origin/develop(`97e4afe`)과 다르므로, 엔진 코드는 모두 `origin/develop` 기준으로만 읽었다.
