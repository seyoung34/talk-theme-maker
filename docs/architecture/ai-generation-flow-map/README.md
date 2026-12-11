# AI generation flow map

AI 생성 결과가 앱에서 편집기에 반영되는 흐름과 관련 계약, 통합 아키텍처, 검토 및 구현 기록을 보관한다.

## 보관 파일

- `HANDOFF.md`: 설계 자료 전달 안내
- `01-engine-app-contract.md`: 엔진과 앱 사이 계약
- `02-editor-flow-comparison.md`: 편집기 흐름 비교
- `03-unified-architecture-and-roadmap.md`: 통합 아키텍처와 로드맵
- `04-unified-cross-review.md`: 교차 검토
- `05-implementation-summary-and-release-notes.md`: 구현 요약과 릴리스 기록
- `external-review-gpt-6.1-sol.md`: 외부 검토
- `flow-v48.json`: 흐름 지도 데이터
- `flow-viewer.html`: 흐름 지도 뷰어

흐름 지도 Artifact: https://claude.ai/artifact/VMH29oFQr6KL9aqo3KR65M

## 갱신 규칙

구조 변경 시 `flow.json`(`flow-v48.json` 등)을 갱신하고 같은 Artifact 주소에 재게시한다.

2026-12-11: Step 1에서 AI 프롬프트 템플릿 DB·관리자 API·공개 API를 추가했다. 변경 감사는 DB 트리거로 같은 트랜잭션에 기록하며, Docker 미실행 환경에서는 PGlite 검증을 사용한다. 썸네일은 전용 공개 버킷의 WebP 경로와 기존 정적 3종 경로를 지원한다.
