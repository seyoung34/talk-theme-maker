# 편집기 흐름·슬롯 모델 비교와 수정 요청 반영 타이밍 조사

작성: 2026-12-10 · 읽기 전용 코드 조사(저장소 수정·실행·실생성 없음)

## 0. 조사 기준과 한계

| 항목 | 내용 |
|---|---|
| 원본 앱 | `kakaotalk-theme-maker` 워크트리 `research-editor-flow`, `origin/develop` = `4007471` (#228) |
| factory | `talktheme-factory-v2` `origin/develop` = `97e4afe`. `E:/talktheme-factory-v2` 작업 트리는 `56c63cf`라서 **전부 `git show 97e4afe:<경로>`로 읽었다** (`F:` 접두 = factory, `A:` 접두 = 앱) |
| 읽은 문서 | `HANDOFF.md`, `flow-v47.json`(노드·시나리오·불확실 메모), 앱 `factory-port-inventory.md` |
| 한계 | 코드만 읽었다. 런타임 재현, 실생성, DB 실행은 하지 않았다. 아래 "위험"은 코드상 가능한 경로이며 재현으로 확인한 것이 아니다. `src/pipeline/editIntent.ts`(수정 문장 해석)와 `app/api/jobs/[id]/assets/edit` 내부는 훑지 않았다. |
| 용어 | 지도의 `E8-1` = 배경 재생성 입구(`F:src/pipeline/regenerate.ts:28-82`, 지도는 37행 근처), `C16` = 슬롯 스냅샷(`F:snapshots.ts`), `C19` = 미리보기 |

---

## 1. 핵심 요약 (먼저 읽기)

**구조 차이 5가지**

1. **정본이 다르다.** factory는 작업 폴더의 `edits/slots-N.json` 한 파일 계열이 정본이다. 값은 `asset | default | color | palette | bubble`, 소유자 표시는 `setBy: auto | operator`다(`F:src/contracts/project.ts:123-140`). 앱은 `RoleDraft`(role별 색·선택·업로드·말풍선 geometry)가 정본이고, 사용자 수정 여부는 AI 적용 시점 지문(`baseline`) 대조로 사후에 추정한다(`A:lib/theme/engineResult/aiProject.ts:6,24-37`). **"누가 정한 값인지"를 저장하는 쪽과 계산하는 쪽이 다르다.**
2. **엔진 → 앱 경계에서 정보가 줄어든다.** 엔진 결과 매니페스트의 `plan`에는 `mode`(다크)·`artStyle`·팔레트 링크가 없고 팔레트 문자열과 말풍선 모드만 있다(`A:lib/theme/engineResult/manifest.ts:76-90`). 색은 이미 `#rrggbb` 또는 `app-default`로 풀려서 온다(`F:src/pipeline/engine-result.ts:56-61`). 그래서 앱 편집기는 "다크 테마인지", "이 색이 팔레트 몇 번 링크인지"를 알 수 없다.
3. **앱은 요청 입력도 좁다.** `createAiJob` 입력은 컨셉·품질·말풍선 구조·참조 사진뿐이고 그림체 템플릿 id를 보내지 않는다(`A:lib/theme/engineResult/client.ts:104-110`, `A:lib/theme/aiPromptTemplates.ts:9-13`: 카드는 예시 문장만 채운다). 지도 A1("템플릿 값도 함께 보내는 방향")은 아직 앱에 없다.
4. **수정 요청 입구가 다르다.** factory는 재생성 버튼형(`POST /api/jobs/:id/assets`)과 문장형(`/assets/edit`)이 있고 대상은 캐릭터·상대·배경·일체형 에셋이다. 앱은 엔진 `revisions` 한 입구만 쓰며, 수정 가능 대상은 캐릭터·상대·채팅 배경뿐이다. 탭 아이콘·프로필·잠금·홈 배경·말풍선(일체형)은 "직접 편집" 안내다(`A:lib/theme/engineResult/editTargets.ts:14-30`).
5. **검토(diagnose) 화면이 앱 운영 화면에는 없다.** factory는 편집기 "검토" 탭이 상시이고(`F:app/editor/Editor.tsx:332`) 앱의 검토 패널은 `NODE_ENV !== "production"`에서만 켜진다(`A:components/project/localReview.ts:7-9`, `A:ProjectImporterClient.tsx:153`).

**수정 타이밍 충돌 위험 (가장 중요한 4개)**

| # | 위험 | 한 줄 근거 |
|---|---|---|
| R1 | **앱: 최초 결과 적용이 사용자 편집을 전부 덮는다.** 생성 중 "자유롭게 편집 가능"이라고 안내하지만, 적용은 `RoleDraft` 전체 교체 + 1단계 되돌리기뿐이다. | `A:AiSidePanel.tsx:529`, `A:useAiResultApply.ts:128-135` |
| R2 | **factory: 편집기가 서버의 자동 갱신을 사용자 편집 위에 덮어쓴다.** 스냅샷이 바뀌면(자동 반영 포함) 로컬 `edits`를 서버 값으로 통째로 교체한다. | `F:Editor.tsx:204-213`, `F:snapshots.ts:53-97` |
| R3 | **factory: 슬롯 저장은 단일 비행 + 409 시 사용자 변경 폐기.** 저장 중 편집은 거부되고, 서버가 먼저 새 리비전을 쓰면 409로 사용자의 변경이 사라진 채 서버 값으로 되돌아간다. | `F:Editor.tsx:406-416` |
| R4 | **비용 규칙이 두 곳에 갈라져 있다.** 앱은 수정 요청 접수 시점에 크레딧을 예약하고, 엔진은 "첫 결과 전"·"진행 중" 요청을 409/busy로 거절한다. 거절·미실행 응답마다 환불 분기가 따로 있다. | `A:app/api/ai/jobs/[id]/revisions/route.ts:21-50`, `F:engine-revisions.ts:143-150` |

---

## 2. 편집기 흐름 & 슬롯/역할 모델 비교표

### 2-1. 흐름

| 단계 | 원본 앱 | factory 편집기 | 차이·메모 |
|---|---|---|---|
| 시작 | `/template`에서 갤러리 또는 AI 프롬프트바(`components/template/TemplateAiPromptBar.tsx`). 작업 id를 `sessionStorage`(`aiStartHandoff`)로 넘기고 `/edit`로 이동(`A:aiStartHandoff.ts:3-14,23-42`) | `/` 새 테마 폼 → `/jobs/:id`(진행 화면) → `/editor`(편집). `shouldAutoSave`가 검토 리비전 1을 자동 저장(`F:app/jobs/[id]/autoSave.ts:15-18`) | 앱은 엔진 작업 시작을 서버 프록시가 하고, 결과를 가져와 편집기에 적용하는 2단계. factory는 작업 폴더가 곧 편집 대상 |
| 생성 중 표시 | 폴링(3~5초)으로 `progress` 수신, 준비된 에셋만 미리보기 레이어에 표시. `RoleDraft`·자동저장에는 쓰지 않음(`A:useAiJob.ts:182-205`, 주석 `AiPartialPreview`) | SSE(`/events`) + 5초 폴링 폴백으로 재조회(`F:projectClient.ts:44-82`) | 앱은 결과를 **끝난 뒤에만** 반영, factory는 에셋이 생기는 대로 스냅샷에 반영(autoApply) |
| 결과 반영 | 사용자가 "테마에 적용하기" 클릭(`A:AiSidePanel.tsx:406-412,833`). 생성 중에는 버튼 비활성(`:838` 안내) | 스냅샷이 생기면 곧바로 편집 가능. 새 에셋은 `auto` 슬롯에 자동 연결 | 앱 = 명시적 적용(커밋 지점 있음), factory = 암묵적 지속 반영 |
| 편집 UI | 섹션 6개(`친구·메인/채팅·탭바/채팅방/더보기/잠금화면/공통`, `A:projectModel.ts:62-79`) → 그룹(배경/헤더/목록/탭바/아이콘/말풍선/입력바/프로필/실행화면/패턴 등, `:82-97`) → 슬롯 | 섹션 6개 + `검토`(`F:Editor.tsx:39,332`) → 그룹 → 슬롯(`SlotEditor`) | 섹션 구성은 동일. 앱은 모바일 시트·퀵패널·섹션 내비 별도(`MobileEditSheet`, `MobileSectionNav` 등), factory는 데스크톱 폭 기준 레일+드로어 |
| 저장 | 자동저장: 편집 후 2.5초 디바운스, IndexedDB/로컬 레코드, 다른 탭이 쓰면 이 탭은 중단(`A:useEditorAutosave.ts:15,80-119`) | 슬롯 저장: 변경마다 `PUT /slots`(전체 슬롯 + `basedOn`), 말풍선 상세는 800ms 디바운스(`F:Editor.tsx:362,412`) | 앱 = 브라우저 로컬 정본, factory = 서버 파일 정본. 앱의 서버 정본은 엔진 결과(읽기)와 크레딧 장부뿐 |
| 내보내기 | 앱 자체 Android/iOS 패키저(`lib/theme/android`, `lib/theme/ios`), 일일 무료 내보내기 | `export-package.ts`(`slots.json`, `colors.json`, `checklist.html`)로 가져오기용 패키지 | 앱의 내보내기가 최종 제품. factory 패키지는 "이후 가져오기 패키지의 기준"(`F:export-package.ts:104`) |
| 검토 | 로컬 검토 패널(대비·채움률·AI 요약)이 **개발 환경 전용** | 검토 탭(후보 판정 표, 이미지·키트 검사, 승인 버튼, 이력) | 위 1장 5번 |

### 2-2. 슬롯/역할 모델

| 항목 | 원본 앱 | factory | 영향 |
|---|---|---|---|
| 정본 단위 | `RoleDraft` schema 2: `colors / selections / uploads / remoteUploadRefs / bubble{geometry,flipX,designs,decorationSources,legacy} / shadow` (`A:lib/theme/role/projection.ts:35-52`). role 키는 플랫폼 공통, 별칭은 `resolveRoleAlias`로 합침 | `ProjectSnapshot{revision, basedOn, slots[]}`, 슬롯 id는 플랫폼별 앱 매니페스트 슬롯 id(`F:project.ts:136-148`) | role(앱) ↔ slotId(factory). 엔진 결과가 이 변환을 이미 해 준다(`F:engine-result.ts:26,98`, `A:toRoleDraft.ts`) |
| 값 종류 | 색 = 직접 hex 또는 자동 배색 후보(`auto-color:main-palette-v2`), 이미지 = 선택 후보 id/업로드 | `asset`, `default`, `color`, `palette(index)`, `bubble` | **팔레트 링크가 앱에는 없다**(엔진이 hex로 풀어 보냄) |
| 소유자 표시 | 없음. AI 적용 시 role별 지문을 `baseline`에 저장 → 현재 지문과 다르면 "사용자 수정"(`A:aiProject.ts:24-37`) | 슬롯마다 `setBy: auto/operator` 저장 | 앱은 **적용 이후 다시 바꿔서 같은 값이 된 경우**도 수정 아님으로 본다. factory는 같은 값이어도 operator면 고정 |
| 자동 배색 | `roleAutoColorRecipes`(role → 레시피 이름, `A:lib/theme/role/autoColorRecipes.ts:5-33`) + 이미지 팔레트로 값 계산(`A:lib/theme/autoColor.ts:10-70`, `useProjectAutoColors.ts`) — 사용자 이미지에 반응해 **클라이언트에서 재계산** | `deriveThemeColors`가 팔레트+모드로 chat/shell/lock/slots 색을 서버에서 도출(`F:src/harness/colors/derive.ts`, 지도 E3-1) | 같은 목적(읽기 좋은 색)을 서로 다른 입력(이미지 평균 vs 계획 팔레트)으로 계산. 앱 쪽은 AI 결과 이후에도 레시피가 이미지 변경에 반응할 수 있는지 **별도 확인 필요** |
| 말풍선 | 말풍선 4종은 엔진이 완성 파일이 아니라 **재료**(`bubble-material`)를 주고 앱이 브라우저에서 합성(`A:applyToEditor.ts:44-80`, 합성 실패 시 기본 말풍선 폴백 + 재시도) | `BubbleSlotValue{axes, continuation, partner, characterAssetId, partnerAssetId, adjust}` + 빌더 | 말풍선 편집이 결과 반영 단위가 다르다: 앱 = `geometry/designs`, factory = `adjust`. 상호 변환은 엔진 `bubbles.compose`가 담당 |
| 일체형(integrated) | 일체형이면 말풍선·캐릭터가 한 그림이라 말풍선 AI 수정 불가 안내(`A:editTargets.ts:9,18`) | `integrated` 에셋 종류, 재처리 API 존재(`F:regenerate.ts:237-263`) | 일체형 재처리는 factory 전용 |
| 모드(다크) | **없음** (`mode` 필드 무) | `plan.mode === "dark"`면 색 도출·배경이 다크 규칙(`F:src/harness/mode/mode.ts:2`, `F:previewPalette.ts:13-21`) | 2장 참고 |
| 템플릿 | `baseTemplateId + overrides`(AGENTS.md 핵심 규칙), 시스템/사용자 템플릿 분리 | 작업 단위. `styleTemplateId`·`artStyle`이 계획에 반영(`flow` A6) | 앱의 "템플릿"과 factory의 "스타일 템플릿"은 **다른 개념**(앱: 완성 에셋 묶음, factory: 그림체 지시문) |

### 2-3. 앱의 자동저장·적용 주변 상태 목록

| 상태 | 위치 | 비고 |
|---|---|---|
| `RoleDraft` / `ThemeDraft`(플랫폼 투영) | `useRoleEditorState`, `useThemeDraft` | `projectDraftToPlatform`으로 활성 플랫폼 뷰 계산 |
| `aiProject`(`jobId, appliedRevision, baseline, pendingRevisionId, prompt`) | `ProjectImporterClient.tsx:338-351`, 자동저장 서명에 포함(`:558`) | 새로고침해도 이어서 수정 요청 가능 |
| `staged`(받은 결과), `partial`(진행 중 미리보기), `revisionPhase` | `useAiJob.ts` | 메모리 상태. 일부는 `sessionStorage`(`ai-active-job`, TTL 30분, `:17-60`) |
| 되돌리기 1단계 | `useAiResultApply.ts:78-90,128-130` | 적용 직전 `RoleDraft`·뷰·`aiProject` 보관 |

---

## 3. factory에서 가능하지만 앱에서 다르거나 막힌 구조

| # | factory | 앱 현재 | 막히는 지점(코드) | 성격 |
|---|---|---|---|---|
| D1 | **다크 테마**: 계획 `mode: dark`, 다크 색 도출·다크 가독성 지시·다크 배경 | 매니페스트에 `mode` 없음. 색 슬롯은 hex로 오니 값은 그대로 들어가지만, `app-default` 슬롯은 **밝은 템플릿 기본값**으로 채워진다 | `A:manifest.ts:76-90`(plan 필드), `F:engine-result.ts:61`(`app-default` 통과) | 계약 확장 필요(`plan.mode` 읽기) + 앱 UI에서 다크 표시·경고 |
| D2 | **팔레트 링크**: 슬롯이 `palette[index]`를 가리켜 팔레트 칩으로 바꾸면 연결 색이 함께 움직임(`F:Editor.tsx:267-280`) | 링크 개념 없음. 색은 개별 hex. 자동 배색 후보가 가장 가까운 대체 | `F:project.ts:126,133`, `A:projection.ts:35-52` | 앱 쪽 구현 여부는 제품 결정 필요(링크 UI를 가져올지, 칩만 가져올지) |
| D3 | **링크 해석 불일치**: 미리보기는 유효하지 않은 링크를 `#ffffff`(`F:appPreviewAdapter.ts:41-43`), 내보내기는 `app-default`(`F:slots.ts:100,117`, `F:export-package.ts`) | 앱은 엔진이 내보내기 쪽 해석(`app-default`)을 보낸 결과를 받는다 | 지도 C18/C19, 공용 함수 추출은 확정, `#ffffff` vs `app-default` 통일은 별도 결정 | factory 안의 불일치. 앱은 `app-default`만 본다 |
| D4 | **탭·배경·키트 재생성**: `queueAssetEdits`/`regenerateAssets`로 character·partner·background·integrated, 키트는 `/kit` 별도 API(`F:src/pipeline/kit.ts`, `app/api/jobs/[id]/kit/*`) | 수정 대상이 캐릭터·상대·채팅 배경 3종뿐(`A:editTargets.ts`) | 앱 청크 표: 탭 아이콘·프로필·잠금·홈 배경은 "아직 말로 바꿀 수 없어요" | **정책**(엔진은 지원하는 대상을 앱이 막고 있음). 엔진 `EditableKind`가 3종으로 고정된 점은 `F:engine-revisions.ts:13,108` 참고 |
| D5 | **검토 결과 표시**: 판정 표(`JudgmentTable`), 이미지/키트 검사, 승인 | 운영 환경에서는 표시 없음, 엔진 `review` 프록시 라우트는 있음(`A:app/api/ai/jobs/[id]/review`) | `A:localReview.ts:7-9`, `ProjectImporterClient.tsx:153` | 제품 선택(사용자에게 검토를 보여줄지). 지도 결정은 "판정은 기록용" |
| D6 | **그림체 템플릿(`artStyle`)** 계획·이후 이미지 단계 재사용 | 요청에 템플릿 id를 보내지 않고 문장만 전달 | `A:client.ts:104-110`, `A:aiPromptTemplates.ts` | 계약 확장 필요(`styleTemplateId` 전달 + 앱 카드 → id 매핑) |
| D7 | **슬롯 단위 값 갱신이 서버에서 일어남**(`auto` 슬롯 추적) | 앱은 결과를 한 번 가져와 로컬에 고정. 수정 요청 이후는 `since` 리비전 차이만 가져옴(`A:useAiJob.ts:30-39`) | `F:snapshots.ts:53-97`(applyKit/autoApply) | 모델 차이. 5장 개선안과 연결 |
| D8 | **초기 스냅샷 시점**: 스냅샷이 선택 후보·계획이 생기면 바로 생성(`ensureInitialSnapshot`). 앱은 엔진 `isResultReady`(전 단계 종료) 이후에만 결과 조회 | `F:engine-job-state.ts:11`, `F:engine-revisions.ts:147` | PR6(조기 스냅샷) 후에도 **앱이 쓰는 "결과 준비" 판정은 별개**여야 한다 |
| D9 | **수정 횟수 상한**: 엔진 작업당 20회(`ENGINE_MAX_REVISIONS_PER_JOB`, `F:engine-revisions.ts:148-150`) | 앱은 별도로 "무료 수정 2회/작업"(`generation_limits.free_revisions_per_job` 기본 2, 이후 `revision_cost` 크레딧) | `supabase/migrations/20261206175805_generation_jobs_and_credits.sql:11,86-90` | 서로 다른 한도가 한 요청에 걸림 |

---

## 4. 사용자 수정 요청 반영 타이밍 & 상태 충돌 분석

### 4-1. 세 가지 시점별 동작 추적

#### (a) 초기 생성 진행 중 수정 요청

| | 원본 앱 | factory |
|---|---|---|
| 문장형 수정 | **불가.** 생성 중에는 제출 버튼 비활성(`A:AiSidePanel.tsx:338,653`), 서버도 부모 작업이 `settled`일 때만 수정 허용(`...credits.sql:86`), 엔진도 `isResultReady` 전에는 409 "첫 결과가 아직 준비되지 않았어요"(`F:engine-revisions.ts:147`) | `POST /assets`(재생성)는 **진행 중에도 가능**하되 종류별로 이미 실행/대기 중이면 기존 것을 반환(`blocksNewRequest`, `F:regenerate.ts:184-198`). 문장형은 `busy` 종류가 있으면 통째로 거절(`:206-212`) |
| 직접 편집 | 생성 중에도 가능. 안내 문구 "생성 되는 동안 자유롭게 편집 가능해요"(`A:AiSidePanel.tsx:529`). 결과는 끝난 뒤 별도 `staged` | 스냅샷이 생긴 뒤부터 가능. 새 에셋은 `auto` 슬롯만 갱신(`F:snapshots.ts:73-97`), `operator` 슬롯은 보존 |
| 저장 | 자동저장 2.5초 디바운스(`A:useEditorAutosave.ts:15`), 생성 결과는 자동저장 대상이 아님 | 슬롯 저장이 곧바로 서버 파일 |

**포인트:** 앱은 "생성 중 직접 편집"을 허용하면서 "결과 적용"에서 그 편집을 보호하지 않는다(R1).

#### (b) 생성 완료 후 재생성 (`E8-1` / AI 사이드패널 수정)

| | 원본 앱 | factory |
|---|---|---|
| 입구 | 사이드패널 → `requestAiRevision`(dryRun으로 대상 판정) → 대상 확인(`confirm`) → `revisions` 큐 → 폴링 → 결과 다운로드(`since` 차이) → **비교 화면**에서 적용(`A:useAiJob.ts:51-90`, `A:AiSidePanel.tsx:845-860`, `A:AiRevisionCompare.tsx`) | `PlanRequests`·`AssetDrawer`·`GenerationHistory`에서 재생성/문장 수정, 결과는 자산 버전(`character-2` 등)으로 쌓임 |
| 사용자 편집 보호 | **있음.** `userModifiedRoles`로 사용자가 고친 role을 찾아 기본 제외하고 `AiRevisionCompare`에서 "내가 고친 요소"를 체크하면 덮어씀(`A:applyToEditor.ts:19-36`, `A:aiProject.ts:35-51`). 조립 중에도 편집을 허용하므로 **적용 직전 정본으로 다시 판정**(`A:useAiResultApply.ts:176-184`) | **부분적.** 새 에셋은 `auto` 슬롯만 따라감(`F:snapshots.ts:73-97`). 캐릭터가 `operator` 말풍선 슬롯에 **고정**돼 있으면 `selectedCandidate`도 갱신하지 않음(`F:regenerate.ts:154-158`) |
| 배경 문장 | 계획 모델이 사양으로 변환, 정해진 단어만 직접 적용, 그 외는 모델이 변환(지도 E8-2). 변환 실패면 "문장은 반영되지 않았어요" 안내(`F:engine-revisions.ts:43-46`) | 같음(같은 엔진) |
| 비용 | 앱이 `reserveGeneration("revision")`로 크레딧 예약 → 엔진 접수 성공(`queued`)이면 `attach`, `ready/confirm/unsupported/nothing/busy`면 환불, 5xx면 `reconcile`, 4xx면 환불(`A:revisions/route.ts:21-50`). 엔진 수정이 `failed`면 환불, `succeeded/partial`이면 정산(`A:generationCredits.ts:88-101`) | 크레딧 없음. 이미지 호출 수를 `imageCalls`로 기록(`F:engine-revisions.ts:55`). 작업당 20회 한도(`:148-150`) |
| 무료 횟수 | 작업당 무료 2회(기본값, 운영에서 변경 가능), 환불된 것은 무료 횟수에서 제외(`...credits.sql:87`) | 해당 없음 |

**포인트:** 앱의 재생성은 "서버 → 비교 → 사용자 선택 → 적용" 3단 커밋이 있고 사용자 편집 보호 장치가 가장 잘 갖춰진 구간이다. factory의 `auto/operator` 분리는 같은 의도를 **쓰기 시점**에 하고, 앱은 **읽기(적용) 시점**에 한다.

#### (c) 직접 슬롯 편집 (C단계)

| | 원본 앱 | factory |
|---|---|---|
| 편집 → 저장 | `RoleDraft` 변경 → 서명 변경 → 2.5초 뒤 로컬 저장, 낙관적 동시성 = 레코드 `updatedAt`(다른 탭이 쓰면 이 탭 중단, `A:useEditorAutosave.ts:90-96`) | `PUT /slots`에 **전체 슬롯 배열 + basedOn 리비전**(`F:Editor.tsx:406-412`, `F:snapshots.ts:41-51`). 서버는 `basedOn`이 최신과 다르면 `exists` 충돌 |
| 동시 편집 | 한 탭 전제 | 저장 중이면 새 편집을 **받지 않고 토스트**("슬롯을 저장하는 중입니다", `:407`) |

### 4-2. 덮어쓰기·충돌 위험 상세

| ID | 위험 | 시나리오(코드 근거) | 영향 | 심각도 |
|---|---|---|---|---|
| **R1** | **앱: 최초 AI 결과 적용이 편집을 모두 교체** | 사용자가 생성 중에 템플릿 위에서 색·이미지를 고친다(`AiSidePanel.tsx:529`) → 완료 후 "테마에 적용하기" → `seedRoleDraft(assembled.roleDraft)`+`replaceDraft(assembled.platformView)`로 전체 교체, `baseline`을 새 값으로 캡처(`useAiResultApply.ts:132-135`). 되돌리기는 1단계(`:128-130`)이고 확인 대화상자 없음(`AiSidePanel.tsx:406-412`) | 사용자의 직접 편집 손실. 이후 `userModifiedRoles`는 새 baseline 기준이라 **손실된 값은 기록에도 남지 않음** | **높음** |
| **R2** | **factory: 서버 갱신이 로컬 편집 상태를 교체** | `useEffect([jobId, loadedProject.latestSnapshot])`가 스냅샷을 다시 받아 `setEdits(전체 교체)`(`F:Editor.tsx:204-213`). 스냅샷 리비전은 사용자 저장뿐 아니라 `applyKitToSnapshot`·`autoApply`로도 증가(`F:snapshots.ts:68-71,94-96`). 키트나 새 에셋이 도착하는 순간 아직 저장 전인 로컬 `edits`가 서버 값으로 되돌려진다 | 편집 직후 몇 초 안에 키트/배경이 도착하면 사용자가 보던 값이 바뀜 | 중간~높음 |
| **R3** | **factory: 저장 요청이 서버의 자동 리비전과 경쟁** | `changeSlot`은 로컬 `snapshot.revision`을 `basedOn`으로 보낸다(`F:Editor.tsx:412`). 그 사이 서버가 자동 갱신하면 409 → `setSlotError` 후 최신 스냅샷을 받아 `setEdits`로 **사용자 변경 폐기**(`:412-416`). 재시도·병합 없음 | 사용자의 한 번의 편집 소실(토스트만 표시) | 중간 |
| **R4** | **factory: 슬롯 저장이 단일 비행(거절형)** | `if (!snapshot \|\| slotSaving) → 오류 반환`(`F:Editor.tsx:407`)이라 빠른 연속 편집은 큐잉되지 않고 버려진다. 말풍선 상세는 `detailInFlight`+800ms 디바운스 별도 경로(`:364-405`) | 빠른 편집 손실 + 두 경로(`changeSlot`/`flushBuilder`)가 서로 다른 락 사용 | 낮음~중간 |
| **R5** | **조기 스냅샷(PR6) 후 후속 갱신** | 초기 스냅샷은 `setBy: auto`로 시작(`F:snapshots.ts:22-24`). 조기에 만들면 사용자가 곧 편집할 수 있고, 이후 도착하는 키트·배경은 `auto` 슬롯만 갱신하므로 **편집한 슬롯은 보호됨**. 하지만 ① 사용자가 편집하지 않은 슬롯이 늦게 바뀌어 화면이 흔들리고 ② R2(`setEdits` 교체)와 겹치며 ③ `operator`로 바뀐 순간 그 슬롯은 영영 자동 갱신에서 빠진다(되돌리기 UI는 `onReset`뿐, `F:SlotEditor.tsx:13`) | 편집 의도 없이 한 번 만진 슬롯이 이후 AI 결과에서 소외됨 | 중간 |
| **R6** | **앱: 판정(diagnose)·done 신호 순서** | HANDOFF에 이미 기재: 정산은 `done`에서 `usage.costUsd`를 읽는다(`A:generationCredits.ts:88-93`). 조기 스냅샷+판정 분리 시 `done`이 판정 비용 집계 **뒤**에 나가야 함. 앱의 `isResultReady`/`links.manifest` 시점(`F:engine-api.ts:280`)도 같은 기준을 써야 한다 | 비용 누락 또는 결과를 너무 일찍 다운로드 | 중간 |
| **R7** | **수정 요청과 초기 생성 구분** | 앱은 수정 접수 전 `dryRun` 한 번(`A:AiSidePanel.tsx:349-350`)과 실제 요청 두 번을 엔진에 보낸다. 엔진은 접수·거절 단계마다 다른 에러를 반환하고 앱은 각각 환불/정산을 선택한다(`A:revisions/route.ts:37-50`). 환불 경로가 `refundGeneration`과 `reconcileGeneration`으로 갈려 운영 중 불일치 가능성 | 크레딧 이중 차감/미환불 | 중간 |
| **R8** | **자동저장 충돌(앱)** | 다른 탭이 같은 레코드를 쓰면 `stale` → 이 탭의 자동저장이 영구 중단(`A:useEditorAutosave.ts:83,91-96`). AI 적용은 직후 `flushAutosave()`(`useAiResultApply.ts:143`)를 부르는데, 중단 상태면 `conflict`만 받고 흐름은 성공으로 계속된다 | 탭 간 충돌 시 AI 적용 결과가 **저장되지 않은 채 성공 표시** 가능 | 중간 |
| **R9** | **앱의 두 가지 "수정 중" 상태가 함께 켜지는 경우** | `isBusy`는 플랫폼 전환만 본다(`A:ProjectImporterClient.tsx:313,394,862`). AI 적용 `applying`과 플랫폼 전환이 동시에 일어나지 못하게만 막고, **사용자 직접 편집**은 막지 않는다. `applyEngineRevision`은 조립 후 재확인(`:176-184`)으로 방어하지만 `applyEngineResult`는 방어 없음 | R1과 동일 원인 | 중간 |

### 4-3. 수정 요청 비용·무료 수정 횟수 처리 지점

| 단계 | 지점 | 코드 | 비고 |
|---|---|---|---|
| 예약 | `reserve_generation_credit(kind='revision', parent)`: 부모가 `settled`인지, 사용자 동시 활성 한도(`per_user_active` 기본 1), 일일 한도, 무료 횟수 판정 | `...credits.sql:78-90` | 무료 횟수 = `is_free_revision`이고 `status<>'refunded'`인 자식 수 < `free_revisions_per_job`(기본 2) |
| 사전 판정 | 엔진 `dryRun`은 예약하지 않음(`if (!body.value.dryRun)`) | `A:revisions/route.ts:21` | 대상 확인·`confirm`은 **무료로 반복 가능**. 환불 로직은 `ready/confirm/...`일 때 환불 |
| 접수 | `queued`면 `attach`, 그 외 환불, 5xx면 `reconcile`(수동 정산 대기) | `:37-50` | |
| 정산 | 상태 조회 시 `revisions[].state`로 정산/환불(부모 작업 상태 조회 때 같이 처리) | `A:generationCredits.ts:95-101` | **사용자가 폴링을 멈추면(`pauseRevisionPolling`, `useAiJob.ts:86-90`) 정산 시점이 다음 조회까지 늦어진다.** 서버 쪽 스윕은 `lib/ops/generationSweep.ts`(미읽음) |
| 표시 | `AiBillingPopover`(보유 크레딧·무료 잔여) | `A:AiBillingPopover.tsx:24` | 설정값이 서버 `/api/ai/config`에서 옴 |
| 엔진 한도 | 작업당 최대 수정 20회, 소유자 활성 작업 한도 | `F:engine-revisions.ts:148-157` | 앱의 무료 2회와 별개 |

---

## 5. 사용자 경험 중심 개선안과 모듈 경계 초안

목표: **"귀엽고 예쁜 카카오톡 테마를 AI로 편하게 만들고 취향껏 편집"**. 앱 = 안정적 서비스, factory = 실험실. 같은 구조·같은 계약을 쓰되 실험 결과가 앱으로 **계약을 깨지 않고** 흘러가야 한다.

### 5-1. 개선 방향 (사용자 경험 순)

| 우선 | 방향 | 이유 | 대응 위험 |
|---|---|---|---|
| 1 | **"내가 고친 값"을 저장해 보호하는 단일 규칙**: 앱 `RoleDraft`에도 role별 `setBy`(또는 `userTouched`)를 두고, 최초 적용·수정 적용·재합성·자동 배색 모두 같은 보호 규칙을 쓴다 | 지금은 최초 적용(R1)만 보호가 없고, 수정 적용은 지문 대조로 사후 추정. 두 경로 규칙을 하나로 | R1, R5 |
| 2 | **최초 적용도 비교 화면 경유**: 생성 중 편집이 있으면 `AiRevisionCompare`와 같은 "내가 고친 요소 유지/덮어쓰기" 선택, 편집이 없으면 지금처럼 바로 적용 | 사용자가 "생성 중 편집 가능"을 믿고 만진 값이 사라지는 일을 막음. 앱 코드에 이미 있는 UI 재사용 | R1, R9 |
| 3 | **슬롯 변경을 서버 쓰기에서 "필드 단위 병합 요청"으로**: `PUT /slots`가 전체 교체 + `basedOn` 대신 변경된 슬롯만 보내고(`SaveSnapshotRequest` 확장), 서버가 충돌 시 `operator` 값을 우선해 병합 | 사용자 편집 우선 정책이 서버에서 한 번만 구현됨. 409 폐기(R3) 제거 | R2, R3, R4 |
| 4 | **편집기 로컬 상태는 서버 스냅샷을 받을 때 "미저장 편집은 유지"하고 병합**(`setEdits` 전체 교체 금지) | 키트/배경이 늦게 도착해도 사용자 화면이 흔들리지 않음 | R2, R5 |
| 5 | **수정 요청 문장 접수 규칙 단일화**: "(a) 생성 중 요청 = 완료 후 자동 실행 대기열에 넣기 또는 거절" 중 제품 결정 필요(아래 6장) | 현재는 앱은 막고 factory는 일부 허용 | (a) |
| 6 | **비용·무료 횟수는 앱 한 곳에서**: 엔진은 `revisions`에 `imageCalls`와 실패 사유만 돌려주고 예약·환불·무료 횟수는 앱이 전담(지금과 같음). 엔진 쪽 20회 한도는 안전망으로만 | 정산 근거를 한 곳에 | R4, R7 |
| 7 | **다크·그림체를 매니페스트 계획에 노출**: `plan.mode`, `plan.artStyleKo`(표시용), `styleTemplateId`를 계약에 추가하고 앱은 읽기만 한다 | 앱 편집기가 다크 경고·배색 레시피 선택·"이 테마 그림체" 표기를 할 수 있음 | D1, D6 |
| 8 | **검토 결과를 사용자 언어로**: 엔진 검사 결과(`CheckOutcome`)를 "확인 필요" 목록으로 앱 편집기 알림에 연결(운영 환경 포함) | 귀엽고 예쁘다는 품질 판단을 사용자가 마지막에 확인할 수 있음 | D5 |

### 5-2. 모듈 경계 초안

```
                     ┌──────────────────────────────┐
  입력(컨셉·참조·템플릿) │ ① plan (계획)               │ 계획 계약: ThemePlan(+mode, artStyle)
  ──────────────────▶ │  프롬프트 조립·재시도·검증    │ ──▶ plan.json
                     └──────────────┬───────────────┘
                                    ▼
           ┌─────────────────────────────────────────────┐
           │ ② images (이미지 레인)                       │ 공급자·큐·폴백·후처리
           │  캐릭터 → 상대 / 탭 시트 → 키트 / 배경 / 잠금 │ ──▶ AssetVersion[]
           └──────────────┬──────────────────────────────┘
                          ▼
           ┌─────────────────────────────────────────────┐
           │ ③ kit (키트·배경 묶음)                       │ 탭 가공 결과 공유, 검사 결과 정리
           └──────────────┬──────────────────────────────┘
                          ▼
           ┌─────────────────────────────────────────────┐
           │ ④ slots / snapshot (슬롯 스냅샷) ◀── 공유 핵심 │  SlotValue{value, setBy}, ProjectSnapshot
           │  초기 스냅샷·자동 반영·사용자 편집·병합 규칙   │  = 앱 RoleDraft와 같은 의미로 번역 가능해야 함
           └───────┬───────────────────────────┬─────────┘
                   ▼                           ▼
       ⑤ resolve (색·슬롯 해석)         ⑥ preview (미리보기)
       paletteLink 공용 함수             같은 resolve를 호출
                   └──────────┬──────────────┘
                              ▼
                  ⑦ export (플랫폼별 패키지)
```

| 모듈 | 책임 | 공유 방식 | 앱 ↔ factory 경계 계약 |
|---|---|---|---|
| ① plan | 컨셉·참조·템플릿 → `ThemePlan`(palette, mode, artStyle, generationMode…) | factory 소유. 앱은 계약 타입만 사용 | `plan` 표시용 필드(`mode`, `artStyleKo`)를 매니페스트에 추가 |
| ② images | 에셋 레인, 공급자 폴백, 큐 | factory 소유(실험 대상) | 에셋 종류/상태/호출 수(`AssetVersion`, `imageCalls`) |
| ③ kit | 탭 시트·프로필·잠금 키트, 검사 | factory 소유 | `CheckOutcome` 요약을 매니페스트에 선택 필드로 |
| ④ slots/snapshot | 슬롯 값·소유자·리비전·병합 | **양쪽이 같은 스키마와 병합 규칙 사용**(순수 함수 패키지로 분리 후보). 앱 `RoleDraft`는 role ↔ slotId 번역 + 같은 `setBy` 의미 | `SlotValue`, `SaveSnapshotRequest`(부분 병합), 리비전 번호 |
| ⑤ resolve | 팔레트 링크·모드별 색 → 최종 hex/`app-default` | **순수 함수, 공유**(미리보기·내보내기가 같은 함수를 호출하도록 지도 C단계에서 확정) | `paletteLinkRaw`, `resolveColor` 입출력 + `app-default` 의미 정의 |
| ⑥ preview | 이미지·색을 화면에 적용 | 렌더러는 이미 앱에 이식됨(`factory-port-inventory.md`). 입력 어댑터만 각자 | `AppPreviewInput` ↔ 앱 프로젝트 상태 |
| ⑦ export | 플랫폼 패키지 | 앱이 최종 제품. factory는 가져오기 기준 패키지 | `slots.json`(슬롯 id별 상태) |
| 경계 | **결제·크레딧·무료 횟수** | 앱 전용(엔진·factory는 알지 못함) | `status`, `usage.costUsd`, `unpricedCalls`, `revisions[].state` |

**원칙:** (1) 계약 타입(`contracts`)은 읽기 전용으로 양쪽이 공유하고, 하위 호환을 깨는 변경은 앱이 먼저 읽을 수 있는 선택 필드로 추가한다. (2) 사용자 편집 보호 규칙은 한 곳(④)에서 정의한다. (3) 비용은 앱에서만 계산하고 엔진은 사용량을 보고만 한다. (4) 실험(프롬프트·하네스)은 ①②③ 내부에서만 바꾸고 ④⑤의 입출력 의미는 바꾸지 않는다.

---

## 6. 소유자 결정이 필요한 선택지 (추천 포함)

| 질문 | 선택지 | 장단점 | 추천 |
|---|---|---|---|
| **생성 중 수정 요청**을 어떻게 다룰까 | A) 지금처럼 막는다(앱) / B) "완료 후 자동 실행"으로 접수만 받는다 / C) 진행 중 즉시 반영 | A: 단순·예측 가능, 대기 길어짐. B: 사용자는 기다림 없이 요청, 구현은 중간(엔진 수정 규칙 + 크레딧 예약 시점 결정 필요). C: 가장 빠르나 R2·R5와 겹쳐 충돌 폭증 | **A 유지 + B를 후속 검토.** 먼저 R1·R2를 해결한 뒤 |
| **최초 결과 적용 시 생성 중 편집** | A) 지금처럼 덮어씀 / B) 편집된 role은 기본 유지, 비교 화면에서 선택 / C) 생성 중에는 편집을 막음 | A: 손실. B: 앱에 있는 `AiRevisionCompare` 재사용. C: 단순하지만 "자유롭게 편집" 약속 철회 | **B** |
| **`auto` 슬롯 복귀 UI** | A) 없음(지금) / B) 슬롯별 "자동으로 되돌리기" | `operator`가 영구 고정되는 문제(R5)를 해결. UI 추가 필요 | **B** |
| **무료 수정 횟수 단위** | A) 요청 단위(지금) / B) 성공한 수정만 차감 | 환불이 이미 무료 횟수에서 제외되므로 현재도 사실상 B. 문구만 정리하면 됨 | 현행 유지 + 문구 명확화 |
| **팔레트 링크를 앱에 도입** | A) 도입 안 함(엔진이 hex로 풀어줌) / B) 칩만 노출(적용=hex) / C) 링크 보존 | A: 현재. C: 팔레트 변경이 연결 색 전체에 전파되지만 앱 모델 확장 큼 | **A→B 단계적** |
| **다크를 앱에서 열지** | HANDOFF: 앱은 다크 보류 | D1 해소 전까지 다크 결과가 앱에서 어색하게 보일 수 있음 | 보류 유지, 단 `plan.mode`는 매니페스트로 먼저 노출 |

---

## 7. 부록: 근거 코드 목록

**앱 (`A:`)**: `components/project/hooks/useAiJob.ts`(51-90, 159-276, 345-393), `useAiResultApply.ts`(103-196), `useEditorAutosave.ts`(15-150), `components/project/AiSidePanel.tsx`(338-372, 406-412, 529, 653, 833-860), `AiRevisionCompare.tsx`, `lib/theme/engineResult/{aiProject,applyToEditor,editTargets,toRoleDraft,manifest,client}.ts`, `lib/theme/role/{projection,autoColorRecipes}.ts`, `lib/theme/autoColor.ts`, `app/api/ai/jobs/[id]/revisions/route.ts`, `lib/billing/generationCredits.ts`, `supabase/migrations/20261206175805_generation_jobs_and_credits.sql`, `components/project/localReview.ts`.

**factory (`F:`, 리비전 `97e4afe`)**: `app/editor/Editor.tsx`(103-172, 204-213, 332, 364-416), `app/lib/projectClient.ts`, `app/jobs/[id]/autoSave.ts`, `src/pipeline/{snapshots,regenerate,engine-revisions,engine-job-state,engine-result,export-package}.ts`, `src/harness/export/slots.ts`, `src/preview/appPreviewAdapter.ts`, `app/editor/previewPalette.ts`, `src/contracts/project.ts`.

**미확인(후속 조사 후보)**: `useProjectAutoColors`가 AI 결과 적용 이후 이미지 변경에 반응해 엔진 색을 재계산하는지, 앱 `generationSweep` 정산 타이밍, factory `editIntent.ts`의 대상 판정, `PUT /slots` 충돌을 재현하는 실제 타이밍(런타임 필요).
