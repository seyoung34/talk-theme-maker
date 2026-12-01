# 제3자 라이선스 고지

디자인 개편에서 UI가 직접 쓰는 의존성의 라이선스 정보다. 법적 판단이 아니라 사실 기록이며, 배포 시 각 라이선스가 요구하는 고지 방식은 운영자가 확인한다. 출처와 참고 범위는 [docs/design-provenance.md](docs/design-provenance.md)에 있다.

| 패키지 | 버전 | 라이선스 | 저작권 표기(패키지 파일 기준) | 상태 |
| --- | --- | --- | --- | --- |
| pretendard (글꼴) | 1.3.9 | OFL-1.1 (SIL Open Font License 1.1) | Copyright (c) 2021, Kil Hyung-jin (https://github.com/orioncactus/pretendard), with Reserved Font Name Pretendard. | 도입 예정(승인됨). 아직 `package.json`에 없음 |
| motion (애니메이션) | 14.14.0 | MIT | Copyright (c) 2024 Motion B.V. (https://motion.dev) | 도입 예정(승인됨). 아직 `package.json`에 없음 |
| lucide-react (아이콘) | 1.73.0 | ISC | Copyright (c) 2026 Lucide Icons and Contributors | 사용 중(`package.json` `^1.17.0`) |
| react-colorful (색 선택기) | 5.8.1 | MIT | Copyright (c) 2020-present Vlad Shilov | 사용 중(`package.json` `^5.7.0`, `ThemeColorPicker`) |

- pretendard·motion의 버전과 저작권 표기는 factory-v2가 2026-11-29에 설치된 패키지 파일에서 읽은 값이다. 이 저장소에는 아직 설치되지 않아 도입 시 설치된 버전으로 다시 확인해 고친다.
- lucide-react·react-colorful의 저작권 표기는 2026-12-01에 이 저장소 `node_modules`의 LICENSE 첫 줄을 읽은 것이다. 표의 버전은 factory-v2에서 읽은 값이며, 이 저장소의 설치 버전과 다를 수 있다.

## 확인 필요

- Pretendard는 Inter, Source Han Sans, M PLUS 1p를 바탕으로 한다고 패키지 README가 밝힌다. 하위 라이선스의 세부 조건은 읽지 않았다.
- OFL이 글꼴 파일 재배포 시 요구하는 고지 위치는 확인하지 않았다. npm 패키지를 그대로 불러오고 글꼴 파일을 저장소나 내보내기 결과물에 복사하지 않는 방식을 전제로 한다.
- 그 밖의 전이 의존성(Next.js, React 등)의 고지는 이번 범위가 아니다.
