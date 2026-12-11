# TalkTheme 원본 앱·factory 생성 구조 및 편집기 통합 설계서

작성: 2026-12-10  
기준 문서: `HANDOFF.md`, `flow-v47.json`, `external-review-gpt-6.1-sol.md`, `01-engine-app-contract.md`, `02-editor-flow-comparison.md`  
기준 커밋: 원본 앱 `kakaotalk-theme-maker` `origin/develop` (`4007471`) / 엔진 `talktheme-factory-v2` `origin/develop` (`97e4afe`)

---

## 1. 통합 목표와 설계 원칙

1. **구조 일치**: 원본 앱(안정 서비스)과 factory(프롬프트·하네스 실험 공간)가 동일한 AI 생성·편집 구조를 공유해, factory에서 검증한 구조적 개선을 원본 앱에서도 그대로 사용할 수 있게 한다.
2. **사용자 경험 중심**: 사용자가 귀여운·예쁜 카카오톡 테마를 AI로 부담 없이 생성하고, 생성 전후·완료 후에도 **자신이 직접 손본 요소가 망가지지 않은 채** 취향대로 편집할 수 있게 한다.
3. **응집도·결합도 개선**: 임시 우회(옆가지치기) 대신 계약 스키마·순수 함수 추출·소유권 경계를 명확히 분리한다.
4. **누적 피처 브랜치 개발**: 잦은 `develop` 병합으로 인한 CI·리뷰 비용을 줄이기 위해 양 저장소의 장기 피처 브랜치에서 마일스톤 단위로 누적 개발·검증 후 일괄 병합한다.

---

## 2. 자율 확정된 구조 결정 (추천안 채택)

소유자의 "웬만하면 추천대로 진행하고 정말 필요한 결정만 질문" 원칙에 따라 아래 구조·UX 방안을 확정한다.

| 영역 | 확정 방안 | 근거 및 해소 위험 |
|---|---|---|
| **생성 중 수정 요청** | 생성 중 문장형 AI 수정은 비활성 유지(직접 슬롯 편집만 허용). 추후 "완료 후 실행 대기열"을 붙일 수 있도록 요청 인터페이스는 확장 가능하게 유지 | 생성 중 동시 재생성은 스냅샷 덮어쓰기(R2)·소유권 충돌(R5) 및 과금 복잡도를 급증시킴 |
| **최초 AI 결과 적용 시 편집 보호** | 생성 중 사용자가 직접 슬롯을 수정한 이력이 있으면 **기존 `AiRevisionCompare` 비교 화면("내가 고친 요소 유지/덮어쓰기")을 경유**하고, 직접 편집이 전혀 없으면 바로 적용 | R1(전체 덮어쓰기·기록 소실) 및 R9 방어. 이미 있는 비교 UI를 재사용해 이질감 제거 |
| **사용자 편집 소유권 정본 (`setBy`)** | 원본 앱 `RoleDraft`에도 role별 `userTouched` / `setBy('auto' \| 'operator')`를 명시적으로 저장하고, 각 슬롯에 **"AI 기본값으로 되돌리기(`auto` 복귀)"** 제공 | 사후 지문 비교(baseline) 한계 해소 + 한 번 만진 슬롯이 이후 AI 갱신에서 영구 소외되는 문제(R5) 방지 |
| **factory 슬롯 저장·폴링 병합** | 서버 스냅샷 갱신 수신 시 미저장 로컬 편집을 통째로 덮어쓰지 않고 병합하며, `PUT /slots`는 변경된 슬롯 단위로 전송해 `operator` 우선 병합(409 편집 폐기 제거) | R2, R3, R4 해결 |
| **부분 성공 과금 원칙** | 캐릭터 실패 = `job.status='failed'` + 전액 환불, 캐릭터·상대 핵심 성공 후 일부 키트/배경 누락 = `awaiting-approval` + `done=true`(정상 1크레딧 정산 + 누락 슬롯 `app-default` 채움, 무료 수정 2회로 보완) | 정수 크레딧 체계와 `HANDOFF.md` 조기 종결 규칙 일관 유지 |
| **팔레트 링크 단계적 도입** | 1차로 매니페스트에 팔레트 칩·모드 정보를 전달해 앱 자동배색·프리뷰와 연동하고, 영구 링크 객체(`palette(index)`) 편집 UI는 추후 확장 대상으로 분리 | 결합도 급증 방지 및 앱 `RoleDraft` 안정성 유지 |
| **품질 점검 결과 사용자 안내** | `CheckOutcome` 요약을 매니페스트 선택 필드로 전달해, 문제가 있을 때만 비차단 알림("확인 필요")으로 표시 | 운영 환경 사용자도 최종 가독성·대비 문제를 인지하고 손볼 수 있음 |
| **그림체 템플릿 연결** | `/template`의 AI 생성 템플릿(손그림·색종이·픽셀 등) 클릭 시 예시 문장뿐 아니라 `styleTemplateId`를 엔진 요청에 함께 전송하고, 매니페스트에 표시용 `artStyleKo`를 포함 | D6 해결 — factory 스타일 생성 구조와 완전 일치 |

---

## 3. 엔진↔앱 계약 층 정리

### 3.1 즉시 해결할 계약 불일치 버그 (B1 ~ B4)

| ID | 문제 | 해결 설계 |
|---|---|---|
| **B1** | 엔진 `/api/engine/health`는 `queue.paused: boolean` 반환, 앱 `engineQueue.ts`는 `queue.status`를 읽어 P1 일시정지 알림이 작동 안 함 | 공유 health 타입 정의 + 앱이 `queue.paused`를 우선 읽고 테스트 모의 응답도 실제 엔진 스키마와 일치시킴 |
| **B2** | DB `generation_jobs.engine_job_id`가 전역 UNIQUE인데 수정 행이 `rev-1` 등을 그대로 저장해 2번째 잡 수정부터 충돌 위험 | 수정 자식 행은 `${parentEngineJobId}:${revisionId}` 복합 키 저장 + `findGeneration`/sweep 조회 매칭 통일(forward-only 마이그레이션 포함) |
| **B3** | 앱 관리자 정리(`aiOperations.ts`)가 `DELETE /api/engine/jobs/:id` 호출하나 엔진 라우트 미구현(405 실패) | 엔진에 소유자/관리 토큰 검증을 포함한 `DELETE /api/engine/jobs/:id` 구현(진행 중 작업 거절/중단 규칙 포함) |
| **B4** | 앱 `settleGenerationStatus`의 `moderation_blocked`·`interrupted` job 상태 분기가 죽은 코드이고 에러 코드 enum 부재 | 엔진 `errorCode` / `issues[].kind` 계약 enum 명시화 + 앱 정산 분기를 실제 엔진 `status` 5종 기준으로 단순화 |

### 3.2 `done` vs `snapshotReady` 분리 및 PR4·PR6 계약

1. **신호 분리 (PR6 선결)**:
   - `snapshotReady: boolean` (또는 `progress` 단계): 초기 스냅샷·부분 에셋·마스크 추정 방향이 준비되어 편집·미리보기가 가능한 시점.
   - `done: boolean`: **판정(diagnose)·키트·배경 호출과 `usage` 파일 기록이 전부 완료되어 앱이 정산(`settle_generation_job`)해도 되는 최종 시점.**
   - 초기 노출(`ready[]`)된 자산은 불변 경로 원칙(mutable overwrite 금지)을 지키며, 판정(`diagnose`)이 스냅샷 이후에 완료되더라도 `runThemeJob` 반환(소유권·워커 종료) 전 수거해 비용 누락을 원천 차단한다.
2. **종결 일관성 (PR4 선결)**:
   - 캐릭터 실패: 후속 미완료/생성 중 초기 자산은 `skipped`로 종결, `pending/running` step 잔류 금지, `job.status = 'failed'` + `issues[].kind` 기록 → 앱 폴링 종료 및 전액 환불.
   - 부분 성공: `job.status = 'awaiting-approval'`, `done = true`, 누락 슬롯은 매니페스트 `missing`/`app-default`로 표현.
   - `quality` 파라미터는 엔진이 최고 품질로 고정하더라도 구 클라이언트 호환을 위해 `1~4` 입력 검증은 유지.
3. **계약 확장 필드 (하위 호환 optional 추가)**:
   - 요청(`POST /api/engine/jobs`): `styleTemplateId?: string` 추가.
   - 매니페스트 `plan`: `mode?: 'light' | 'dark'`, `artStyleKo?: string` 추가.
   - 상태(`EngineJobStatus`): `snapshotReady?: boolean`, `usage` 내 `revisionCosts` 또는 호출 단위 구분.

---

## 4. 모듈 경계 설계 (7 + 1 구조)

| 모듈 | 소유 저장소 | 책임 | 경계 입출력(계약) |
|---|---|---|---|
| **① `contracts`** | 양쪽 공유(단일 스키마 검증) | job 상태, 진행(progress), 매니페스트, 수정 프로토콜, 입력 한도/에러 코드, health 스키마 | TypeScript/Zod + 양쪽 동기화 검증 |
| **② `plan`** | factory 소유 | 컨셉·참조사진·템플릿·명시 모드 → `ThemePlan`(artStyle 필수 검증, mode, palette) | 입력 `ThemeBrief` → 출력 `ThemePlan` |
| **③ `images`** | factory 소유 | 캐릭터·상대·시트·배경 생성 큐, 공급자별 pause/재시도, 호출 단위(논리/실시도/청구) 분리 | `AssetVersion[]`, `imageCalls`, `usage` |
| **④ `kit`** | factory 소유 | 최종 탭 시트 가공 결과를 키트·배경이 단방향 공유, 검사 결과(`CheckOutcome`) 정리 | `TabResult`, `KitResult`, `CheckOutcome` |
| **⑤ `slots/snapshot`** | 공용 순수 규칙 + 양쪽 어댑터 | `SlotValue{value, setBy}`, `userTouched`, 슬롯 단위 병합(`operator` 우선), `auto` 복귀, 비교 대상 판별 | `ProjectSnapshot`, `RoleDraft` 매핑 |
| **⑥ `resolve`** | 공용 순수 함수 | 팔레트 링크 해석(`paletteLinkRaw`), 모드별 색 도출, `app-default` 정책 분리 | hex / `app-default` |
| **⑦ `preview` / `export`** | 앱(제품 패키저), factory(검증/내보내기 기준) | 동일 `resolve` + 스냅샷 입력 기반 렌더링 및 `.ktheme`/`.apk` 생성 | `slots.json` / `RoleDraft` |
| **⑧ `billing/credits`** | **앱 단독 소유** | 크레딧 예약·정산·환불·무료 수정 횟수·일일 무료 내보내기·스윕 | 엔진 `done`, `status`, `usage.costUsd`, `revisions[].state`만 참조 |

---

## 5. 누적 피처 브랜치 개발 로드맵 (잦은 develop 병합 지양)

- **엔진 브랜치**: `talktheme-factory-v2` → `feat/unified-engine-architecture` (기준 `origin/develop` `97e4afe`)
  - **E-Milestone 1 (계약 기반 & 지도 PR1·PR2)**:
    - 계약 스키마 정리(`snapshotReady`, `plan.mode`, `plan.artStyleKo`, `styleTemplateId`, `DELETE /api/engine/jobs/:id`, 에러 코드 enum).
    - 지도 PR1(다크/무장식/시트 실패 계약 정리 + 바이트 동결 회귀 유지) 및 PR2(역할별 스타일·다크 조립과 `paletteLinkRaw` 순수 함수 추출).
  - **E-Milestone 2 (파이프라인 구조 전환 — 지도 PR3·PR4·PR5·PR6)**:
    - PR3(`artStyle` trim 필수 검증 + 옛 계획 호환), PR4(캐릭터 실패 `skipped` 종결·부분 성공·최고 품질 고정), PR5(최종 탭 결과 공유·배경 조기 실행), PR6(조기 스냅샷 + `snapshotReady`/`done` 분리 + 판정 수거).
  - **E-Milestone 3 (편집기 스냅샷 병합 — R2·R3·R4)**:
    - `PUT /slots` 슬롯 단위 병합(`operator` 우선) + 서버 스냅샷 폴링 시 미저장 로컬 편집 보존 + `auto` 복귀 UI.
- **원본 앱 브랜치**: `kakaotalk-theme-maker` → `feat/unified-app-architecture` (기준 `origin/develop` `4007471`)
  - **A-Milestone 1 (계약 버그 B1/B2/B4 + 그림체 템플릿 전달 + R1/R8 편집 보호)**:
    - B1(`queue.paused`), B2(복합 `engine_job_id` + DB 마이그레이션), B4(정산 dead branch 정리).
    - `styleTemplateId` 전송 + `plan.mode`/`artStyleKo`/`snapshotReady` 계약 파싱.
    - `RoleDraft` `userTouched`/`setBy` 저장 + 최초 AI 적용 시 편집 이력 있으면 `AiRevisionCompare` 경유 + `auto` 복귀 버튼 + 자동저장 탭 충돌 방어(R8).
  - **A-Milestone 2 (다크 테마 UI + AI 수정 대상 확대 + 통합 QA)**:
    - 소유자 확정(2026-12-10): 다크 테마 생성·편집 UI를 원본 앱에 정식 개방(`plan.mode === 'dark'` 기반 배색/프리뷰/내보내기 검증).
    - 소유자 확정(2026-12-10): AI 수정 대상에 탭 아이콘·프로필·잠금화면을 포함(엔진 `EditableKind`/키트·잠금 수정 경로 + 앱 편집 대상 표·비교 UI·원가/무료수정 정합성 확장).
    - `ego lite`로 전체 생성·편집·내보내기 흐름 검증 후 `develop` 병합.

---

## 6. 소유자 확정 결정 기록 (2026-12-10, 항목 96)

1. **다크 테마(`D1`) 원본 앱 노출**: **계약 연결 후 이번 통합 후반부에 다크 UI까지 개방**으로 확정.
2. **AI 수정 가능 대상(`D4`) 확대**: **이번 통합에서 탭 아이콘·프로필·잠금화면 AI 수정도 함께 개방**으로 확정(추가 이미지 호출에 따른 크레딧/무료 수정 표시 정합성 포함 설계).
