# e2e

Playwright E2E 스위트(TEST-002). Vitest가 닿지 못하는 **여러 컴포넌트·API·브라우저 저장소를 가로지르는
흐름**만 다룬다. 순수 함수와 저장소 계약은 계속 `*.test.ts`(Vitest)가 담당한다.

```powershell
npm run test:e2e            # 빌드 → 기동 → 전체 실행
npm run test:e2e:ui         # 선택 실행·디버깅
npm run test:e2e:report     # 마지막 실행 리포트
```

## 실행 환경

`playwright.config.ts`가 **Supabase 설정을 비운 채로** 빌드·기동한다.

- 결정성: 시스템 템플릿·계정·크레딧이 원격 DB 상태를 따라 흔들리지 않는다.
- 안전: 개발자 `.env.local`은 운영 Supabase를 가리킨다. E2E가 그쪽에 쓰거나 크레딧을 소모할 경로를
  만들지 않는다.

**이 빌드는 기본 `.next`를 덮는다.** E2E를 돌린 뒤 `npm run start`로 앱을 띄우려면 `npm run build`를
다시 실행해야 한다(그러지 않으면 로그인 불가 상태로 뜬다). 별도 `distDir`로 분리해 봤지만 Next가
`next-env.d.ts`와 `tsconfig.json`을 그 경로로 다시 써서 추적 대상 파일이 실행할 때마다 뒤집혔다.

서버는 매 실행마다 새로 빌드한다. 스펙 선택자만 다듬는 동안에는 `E2E_REUSE_SERVER=1`로 건너뛸 수
있지만, **소스를 고친 뒤에는 쓰지 않는다**(이전 빌드를 검사하게 된다).

## 규칙

- 스펙은 `./fixtures/test`의 `test`를 쓴다. `@playwright/test`에서 직접 가져오지 않는다.
  공용 fixture가 `/api/session`과 `/api/theme-assets/recommended`를 비로그인 정상 응답으로 고정한다.
- 로그인이 필요한 화면은 클라이언트 컴포넌트가 `/api/*`만 읽으므로 `page.route`로 계약을 검증한다.
  **서버의 소유권·만료·권한 판정은 이 스위트의 범위가 아니다.** 라우트 핸들러 쪽에서 따로 덮는다.
- 갤러리처럼 환경에 따라 목록이 달라지는 화면은 내용을 단정하지 말고, 화면에서 읽은 값을 대조한다.
- 업로드 이미지는 `fixtures/image.ts`로 생성한다. 고정 바이너리를 두지 않는 이유는 복원된 이미지가
  올린 이미지와 **같은 바이트인지** 비교해야 하기 때문이다.
- 프로젝트는 `desktop`과 `mobile`로 나뉜다. 모바일 편집기는 레이아웃이 달라 전용 스펙
  (`mobile-editor.spec.ts`)만 `mobile`에서 돌린다.
- 갤러리 카드는 `fixtures/gallery.ts`의 `templateCard`/`templateCards`로 찾는다. 스펙마다 선택자를
  적어 두면 `TemplateCard` 마크업이 바뀔 때 여러 곳이 한꺼번에 어긋난다(실제로 `article[role="button"]`이
  그렇게 남았다).
- **버튼은 보이는 글자가 아니라 접근성 이름으로 찾는다.** 모바일 액션바처럼 `aria-label`이 따로 붙은
  버튼은 화면에 "저장"이라고 쓰여 있어도 이름은 "템플릿 저장"이다.
- 같은 정보를 레이아웃별로 두 번 그리는 UI(`AutosaveStatusBadge`는 보이는 배지 + `sr-only` 배지)는
  `getByText`로 찾으면 strict mode에 걸린다. `role`로 좁히고 필요하면 `.first()`를 쓴다.

## 스펙이 덮는 것

| 스펙 | 대상 |
|---|---|
| `public-pages.spec.ts` | 랜딩 → 갤러리 → 편집기 진입, 정책 페이지, 404 복귀 경로 |
| `editor-autosave.spec.ts` | UX-001/SQ-20~25 자동 저장·이어하기·정리, UX-002/SQ-11 조건부 이탈 경고 |
| `ai-history-resume.spec.ts` | 서버 AI 이력에서 시작. 직전 템플릿이 보이거나 덮어써지지 않는지, 실패 화면과 재시도, `/edit?aiJob` 직접 진입의 최근 작업 확인, 갤러리의 합성 썸네일·모달. 계정 API는 `page.route`로 대신하고, 읽기 플래그를 켠 빌드에서만 돈다 |
| `account-redownload.spec.ts` | UX-003/SQ-26~29 완료·만료·진행 중·iOS 이력의 복구 경로 |
| `mobile-editor.spec.ts` | 좁은 화면 편집 진입·시트 조작·업로드, 랜딩 가로 스크롤, 플랫폼 토글(플래그 켠 빌드) |
| `editor-platform-toggle.spec.ts` | 플랫폼 토글·기기 프레임(2b-2b). `NEXT_PUBLIC_PLATFORM_TOGGLE_ENABLED=1`과 `NEXT_PUBLIC_ROLE_DRAFT_READ_ENABLED=1`을 켠 빌드에서만 노출 시나리오가 돌고, 토글 플래그를 끈 빌드에서는 "관리자여도 없음"만 돈다. 관리자 세션은 `page.route`로 `/api/session`을 덮어 만든다 |
| `template-start-handoff.spec.ts` | 갤러리 → 편집기 인계. 내 템플릿이 기본 테마를 거치지 않고 열리는지, 미리보기 blob URL을 이어 쓰는지, 삭제된 템플릿의 복구 화면, 기본 시작 뒤 첫 편집 전까지 최근 작업 보존 |
| `template-first-frame.spec.ts` | 갤러리 모달에서 보던 화면이 편집기 첫 장면으로 열리는지, 두 폰의 안쪽 화면 비율, 첫 장면 준비 기록(`tt-edit-preview-ready`). 데스크톱·모바일 폭 모두 |
| `template-phone-transition.spec.ts` | 갤러리 폰이 편집기 자리로 이어지는 전환. 누른 직후 출발, 준비가 늦을 때의 편집기 준비 화면과 걷히는 순서, 프레임마다 폰이 하나로 보이는지, 착지 오차, 복제본과 원본의 배치, 움직임 줄이기, 느린 이동의 3초 해제, 뒤로 가기·잠금·오류·최근 작업 선택에서의 정리, 반복 왕복 뒤 잔여물. 왕복 횟수는 `PHONE_TRANSITION_ROUND_TRIPS`로 늘린다 |
| `template-phone-scrollbar.spec.ts` | 폭을 차지하는 스크롤바에서 전환의 예상 자리와 실제 폰 자리, 갤러리의 당겨서 새로고침. 스크롤바는 브라우저 실행 옵션이라 파일을 나눴다 |
| `role-draft-side-record.spec.ts` | role 모델 S2 `roleDraft` 보조 레코드. 읽기 플래그를 켠 빌드에서만 본 시나리오가 돌고(구버전의 레코드 덮어쓰기는 IndexedDB 직접 `put`으로 흉내), 끈 빌드에서는 보조 키가 생기지 않는 것만 본다 |

`editor-autosave.spec.ts`의 바이트 비교가 이 스위트의 핵심이다. 자동 저장은 업로드한 `File`을
IndexedDB에 structured clone으로 넣는데, Vitest가 쓰는 `fake-indexeddb`는 `File`을 메타데이터만 남은
객체로 낮춘다. **이미지가 실제로 복원되는지는 실제 브라우저에서만 확인할 수 있다.**
