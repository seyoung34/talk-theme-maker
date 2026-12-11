# TalkTheme 원본 앱·factory 통합 구현 완료 보고 및 릴리스 노트

작성: 2026-12-11  
관련 문서:
- [01-engine-app-contract.md](./01-engine-app-contract.md) — 엔진↔앱 계약 층 조사
- [02-editor-flow-comparison.md](./02-editor-flow-comparison.md) — 편집기 흐름·슬롯·수정 타이밍 비교 조사
- [03-unified-architecture-and-roadmap.md](./03-unified-architecture-and-roadmap.md) — 통합 설계서 및 로드맵
- [04-unified-cross-review.md](./04-unified-cross-review.md) — Claude Opus 5.5 통합 교차 리뷰 (`APPROVE WITH NITS`, 차단 0건)
- 브라우저 QA 캡처: `E:/TalkTheme-자료/design-map/qa/` (`qa-template-desktop.png`, `qa-edit-desktop.png`, `qa-edit-mobile.png` 등)

---

## 1. 구현 완료 브랜치 및 커밋 요약 (`develop` 미병합, 피처 브랜치 누적 상태)

### A. 엔진 (`seyoung34/talktheme-factory-v2`) — `feat/unified-engine-architecture` (HEAD `c338a08`)
기준 `origin/develop` (`97e4afe`) 대비 9개 체크포인트 커밋:
1. `31ac8f1f` **(E-1a)**: `DELETE /api/engine/jobs/:id` 구현(B3), `styleTemplateId` 입력 수신(D6), `snapshotReady` 신호 분리(PR6 선결), 매니페스트 `plan.mode`/`artStyleKo` 및 에러 코드 계약 확장.
2. `b114912` **(E-1b-1 / PR2)**: 팔레트 링크 해석 공용 순수 함수 및 역할별 스타일·다크 프롬프트 조립 순수 추출(기존 186개 밝은 래스터 동결 100% 보존).
3. `77128bf` **(E-1b-2 / PR3)**: 신규 계획 `artStyle` trim 필수 검증·재시도 통일 및 옛 계획 읽기 호환성 분리.
4. `6d5ac96` **(E-2a-1 / PR4)**: 캐릭터 실패 시 후속 초기 자산 `skipped` 종결·미완료 step 잔류 제거(`failed` 전액 환불 계약 보장), 부분 성공 종결(`awaiting-approval` + `done=true`), 공개/엔진 생성 최고 품질(4) 고정(`qualityMode` 및 1~4 검증 유지).
5. `dc377dc` **(E-2a-2 / PR5)**: 최종 탭 가공 결과(`FinalTabArt`) 공용 입력 추출 및 배경 조기 실행(다크·무장식·시트 실패 포함, 순환 의존 없음).
6. `3ed0f9d` **(E-2b / PR6)**: 조기 스냅샷 + 마스크 기반 방향 고정 + 판정(`diagnose`) 수명 분리(`done`은 판정·키트·배경·usage 기록 완료 후에만 `true`).
7. `bc9921f` **(E-3)**: `PUT /slots` 서버 측 패치 병합(`mergeSlotPatch`, `operator` 우선) 및 factory 편집기 순차 큐(`slotQueue.ts`)로 409 편집 손실·폴링 덮어쓰기(R2/R3/R4) 해소.
8. `33c1486` **(D4)**: `tab-icons`, `profile`, `lock-screen`을 `POST /api/engine/jobs/:id/revisions` 정식 수정 대상으로 확장(`operator` 슬롯 보호 및 `imageCalls` 집계 포함).
9. `c338a08` **(교차 리뷰 M1·N2·N3 반영)**: 단건 삭제(`onlyJobId`)에서 소유자 전체 tombstone 제거(job 단위 fence + `reconcileJob` 선행 호출로 실패 시 사용자 전체 409 차단 방지), `saveSnapshot` 초기 스냅샷 부재 시 patch 409 거부, `Editor.tsx` null 덮어쓰기 가드.

### B. 원본 앱 (`seyoung34/talk-theme-maker`) — `feat/unified-app-architecture` (HEAD `bea4994`)
기준 `origin/develop` (`4007471`) 대비 6개 체크포인트 커밋:
1. `764b7021` **(A-1a)**: B1(`health.queue.paused` boolean 우선 파싱), B2(수정 자식 행 부모 스코프 복합 `engine_job_id` + forward-only SQL 마이그레이션 `20261210140000_scope_revision_engine_ids.sql` + PGlite 검증), B4(`failed`/`errorCode`/`issues` 정산 정리), `snapshotReady`/`plan.mode`/`artStyleKo` optional 수신.
2. `6797f9d` **(A-1b-1)**: `/template` 그림체 카드 → `styleTemplateId` 핸드오프 및 `POST /api/ai/jobs` 전달(Undo·빈 입력 해제 포함).
3. `5bb09df` **(A-1b-2)**: `RoleDraft` `setBy` 영속화, 직접 색·이미지·말풍선 편집 추적, 생성 중 편집 이력 있으면 최초 AI 적용 시 `AiRevisionCompare` 비교 화면 경유(없으면 즉시 적용), 선택 role AI 기본값 복귀(`auto`), 자동저장 `conflict`/`stale` 안내(R1/R5/R8/R9, 변조 실험 검증 완료).
4. `5be03f7` **(A-2a / D1)**: 다크 테마(`plan.mode === 'dark'`) 보존, `app-default`/missing 다크 폴백 색(`lib/theme/themeMode.ts`), 다크 대응 자동 배색(`useProjectAutoColors`/`autoColor`), 투영 회귀 테스트.
5. `f5dfb4f` **(A-2b / D4)**: `tab-icons`, `profile`, `lock-screen`을 `EditableKind` 및 편집기 AI 수정 가능 칩으로 활성화, 한국어 라벨 및 `operator` 편집 보호 비교 연동.
6. `bea4994` **(교차 리뷰 N4·N5 반영)**: 자동저장 실패 시 적용 완료·저장 미완료 상태 일치 및 경고 안내, `canResetAiRole` React state 전환으로 적용 직후 즉시 복귀 버튼 노출.

---

## 2. 검증 결과 요약

- **엔진 (`feat/unified-engine-architecture`)**: `typecheck`, `check:boundaries`, `lint`(기존 img 경고 1건), `check-frozen`, 밝은 `freeze-compare` 186개 일치, 전체 217개 파일 2,293 tests 통과 + M1/N2/N3 219 tests 통과.
- **앱 (`feat/unified-app-architecture`)**: root·Android·iOS `tsc`, `eslint`(0 errors, 기존 37 warnings), `check:text`, `check:slot-keys`, `check:all`, 관련·전체 Vitest 통과, PGlite B2 SQL 검증, `operator` 보호 변조 실험 통과.
- **브라우저 스모크 QA (`ego lite`, 포트 3410)**: `/template` 1440px(템플릿 카드 채움·Undo 토스트), `/edit` 1440px·390px(콘솔/런타임 오류 0건, 가로 넘침 0건, `탭 아이콘`·`프로필`·`잠금 화면` AI 수정 칩 정상 표시).
- **통합 교차 리뷰 (Claude Opus 5.5)**: **APPROVE WITH NITS** (차단 0건, 계약 6개 항목 1:1 일치 확인, Major M1 및 N2~N5 수정 반영 완료).

---

## 3. 배포 및 후속 체크리스트 (필독)

1. **[중요 · M2 배포 순서]**: `talk-theme-maker` 운영 배포 시 **반드시 DB 마이그레이션(`20261210140000_scope_revision_engine_ids.sql`)을 먼저 적용한 직후 신규 앱을 배포**해야 합니다(백필된 `parent:rev-N` 형식과 구버전 앱 간 일시적 정산 지연 방지).
2. **로컬 전체 DB reset 검증 (N1)**: 현재 작업 환경에서 Docker daemon 부재로 PGlite 격리 검증만 완료했으므로, `develop` 병합 전후 Docker가 켜진 상태에서 `npx supabase db reset` 1회 확인 권장.
3. **실생성/실엔진 통합 검증**: 실제 Gemini/OpenAI API 모델 호출 및 로컬 엔진↔앱 연동 실생성은 미수행 상태입니다.
4. **흐름 지도 Artifact 갱신**: `develop` 병합 확정 시 `프롬프트/하네스` 봇에게 최신 커밋 기준 흐름 지도(v48) 갱신 요청 가능.
5. **워크트리·디스크 정리**: 이번 작업에서 사용한 임시 워크트리 4개(`research-engine-contract`, `research-editor-flow`, `review-unified-both`, `unified-engine`, `unified-app`) 전부 정리 완료.
