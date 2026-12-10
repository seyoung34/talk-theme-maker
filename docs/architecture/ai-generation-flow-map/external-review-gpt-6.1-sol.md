읽기 전용 설계 검토 보고
기준 origin/develop=97e4afe12a0c5e8fdf67f292f1c58288ea7252a1은 지도 meta.commit과 일치합니다. 코드/파일 변경, 테스트, 빌드, 실생성은 하지 않았습니다. 이미 결정된 여섯 항목과 의도적으로 생략한 분기는 오류로 세지 않았습니다.

의도하지 않은 지도 오류
1. [중요] A8/A9, e7 — 위치: src/pipeline/prepare.ts:217, :218. e6은 characterMissing || artStyleMissing인데 정상 진행 e7은 !needCharacter && !needLight입니다. 그림체만 빠지면 재시도와 정상 진행 조건이 동시에 참일 수 있습니다. A8의 inputs/outputs/plainIn/plainOut, A9.inputs에도 사진+다크/needLight가 남았습니다. 제안: needCharacter/needArtStyle로 통일하고 사진+다크 시나리오도 사진 때문에 반드시 재시도하는 것으로 표시하지 마십시오.
2. [중요] E4-3→E3-3(L27) — 위치: src/pipeline/kit.ts:483, :484, :487; kit-sheet.ts:92, :140. 지도는 시트 쌍 불량이면 글리프로 대체한다고 하지만 generateKit은 시도한 glyph 중 icons에 없는 슬롯을 suppressed로 정해 저장에서 제외합니다. 전체 시트 호출 실패도 icons={}를 반환하므로 해당 슬롯 누락 또는 이전 스냅샷 값 유지가 실제 동작입니다. buildKit 내부의 글리프 대체만 보면 놓칩니다. 제안: 현재 설명을 수정하고 목표에서 글리프 저장으로 바꾸려면 별도 행동 변경으로 명시하십시오.
3. [중요] E8-3 시작 연결 — 위치: flow.json S-tab-bg/L15/L16; src/pipeline/prepare.ts:393, :395, :396. 초기 배경 실행 연결이 !dark && backgroundDecoration !== none인 S-tab-bg뿐이어서 다크·무장식 초기 배경 길이 없습니다. E8-1은 재생성 입구입니다. 현재 코드는 이 경우에도 배경을 그리고 탭 읽기만 생략합니다. E3-1도 입력 연결 없이 E3-2로만 이어집니다. 제안: 실행 트리거와 데이터 의존선을 구분하고 다크·무장식·시트 실패의 배경 시작 및 합류를 추가하십시오.
4. [참고] E8-3 메인 배경 설명 — 위치: src/pipeline/prepare.ts:404, :416; regenerate.ts:45; export-package.ts:58, :59. renderMainBackground는 options.main이 있을 때만 호출되는데 확인한 초기·재생성 호출은 main을 주지 않습니다. export는 mainBackgroundPath=chatBackgroundPath입니다. 제안: 현재는 채팅 배경을 메인에도 공유한다고 쓰고, 독립 메인 파일·HEADER_LIMITS 경로를 켜는 것은 별도 목표로 표시하십시오.

설계 누락 및 구현 위험
5. [차단] E4-3→E8-3 배경 조기 실행의 입력 계약 — 위치: src/pipeline/prepare.ts:362, :370, :335, :337, :398; kit.ts:169 부근, :477, :485. 배경은 manifest의 최종 iOS generated-sheet 파일을 읽습니다. 시트 분리 직후 icons를 바로 주면 buildKit의 대비 외곽선 등 최종 가공이 빠질 수 있습니다. 탭이 없고 character motif로 대체될 때는 other-character 상대 이미지도 읽습니다. 제안: 조기 실행 결정은 유지하되 최종 탭 이미지·순서·실패 결과를 키트와 배경의 공용 입력으로 정의하고, 대체 sprite에 상대가 필요한 경우에만 상대 완료 의존성을 남기십시오. seed와 순서를 보존하고 키트 완료를 기다리는 순환 의존은 만들지 마십시오.
6. [차단] C16/diagnose의 수명 및 소비처 — 위치: src/pipeline/startThemeJob.ts:126, :130, :133; runner.ts:65, :68, :70; engine-worker.ts:63, :64, :69; engine-compose.ts:31; engine-progress.ts:74, :80. diagnose를 void 호출로 바꾸고 runThemeJob을 반환하면 runner가 저장·소유권 반환을 마치고 워커가 종료할 수 있습니다. 판정 방향은 합성 입력에 쓰이며 judged는 bubbles.final 조건입니다. 완전히 표시용인 데이터가 아닙니다. 제안: 스냅샷은 즉시 저장하되 소유권 반환 전 판정을 수거하거나 영속 후속 작업으로 관리하십시오. 방향을 미리 고정할지 늦은 판정으로 새 합성 revision을 만들지도 정하십시오. 스냅샷이 판정을 기다리지 않는 결정은 그대로 유지합니다.
7. [중요] A8→A12→A13 그림체 재시도 후 실패 — 위치: src/contracts/plan.ts:140, :141; src/pipeline/prepare.ts:221, :265, :273; production.ts:55, :56. artStyle은 optional이고 빈 문자열을 거부하지 않아 두 번째 답도 비면 ThemePlan이 통과합니다. 제안: 새 계획에는 trim된 artStyle을 필수 검증하고 실패 비용을 기록하는 A13 경로를 넣으십시오. 옛 계획 읽기 호환성과 신규 계획 검증은 분리하십시오. 실사/사람/일러스트 판정 필드도 스키마·기본값·소비처를 함께 정의해야 합니다. A12의 확신도 기준 제거 설명과 현재 코드의 확신도 판단 설명도 현재/목표를 구별해야 합니다.
8. [중요] E1-5/E3-3→C16 상태 종결·부분 성공 — 위치: src/pipeline/assets.ts:createInitialAssets/recordAssetPhase; startThemeJob.ts:101, :124, :132; kit.ts:505, :510, :518. 캐릭터 실패 후 early return만 넣으면 이미 만든 partner-1/background-1이 queued로 남을 수 있습니다. 키트·배경 실패를 잡고 계속하는 현재 경로에 대응하는 목표 합류 규칙도 없습니다. 키트 파일은 그룹별 생성 후에도 전체 완료 전 running입니다. 제안: 캐릭터 실패 시 후속 초기 자산을 skipped로 종결하고 job=failed로 끝내십시오. 키트/배경은 성공·대체 성공·실패 결과를 구분해 스냅샷 작성 조건을 정하고 미완성 키트 자산 노출을 막으십시오.
9. [중요] E9-2/E9-3 폴백과 pause 책임 — 위치: src/models/gateway.ts:20, :82; src/pipeline/imageQueue.ts:13, :17, :99, :103; runtime.ts:152, :157, :177. 게이트웨이는 rate_limited를 다음 공급자로 넘기고 큐는 최종 오류만 봅니다. 첫 공급자 quota 소진 후 다른 공급자가 성공하면 첫 공급자 pause를 기록하지 못하며, 전체 큐 pause는 정상 공급자까지 묶을 수 있습니다. timeout은 큐 재시도 대상이 아닙니다. 현재 V2_IMAGE_CONCURRENCY는 1/2/unlimited만 해석해 4를 넣어도 4가 되지 않습니다. 제안: 다중 이미지 공급자 PR에서 공급자별 pause·동시성·시도 계측 책임과 순회/지연 재시도 상한을 함께 정하십시오. 현재 단일 이미지 공급자는 의도된 전환 범위로 인정했습니다.
10. [중요] E9-2/E3-2 호출 수 의미 — 위치: src/pipeline/imageBudget.ts:4, :9; generateCandidates.ts:58, :59; generatePartner.ts:70; runtime.ts:175, :176; kit.ts:503. MAX_IMAGE_CALLS=5는 mascot/partner/part/background step만 세며 키트 4장과 실제 재시도/폴백은 포함하지 않습니다. 최고 품질 경로는 캐릭터+상대+키트4장으로 이미 6회입니다. kit.calls와 runtime 카운트도 단위가 다릅니다. 제안: 지도에 예산 노드를 다시 넣을 필요는 없지만 구현은 논리 요청·실제 시도·청구 사용량을 구분하십시오. 요청 수 상한은 단순하지만 재시도 비용 통제가 약하고, 실제 시도 상한은 통제가 정확하지만 중간 대체가 늘 수 있습니다. 실제 시도 기록을 먼저 통일하고 한도값은 소유자가 정하는 안을 추천합니다.
11. [중요] E9-2/A15/C16 resume — 위치: src/pipeline/imageQueue.ts:41, :87, :101; startThemeJob.ts:61 부근, :92 부근; prepare.ts:288; runtime.ts:252, :259. pause 중 호출은 실패하고 만료는 큐 상태만 풉니다. startThemeJob의 resume는 기존 job 조회를 허용하지만 runThemeJob은 고정 경로 planning/theme.json부터 다시 쓰며 성공 체크포인트를 건너뛰지 않습니다. 중단 정리는 step을 failed, asset을 skipped로 만듭니다. 제안: 큐 재개/실패 슬롯 새 버전 생성/초기 실행 재개를 구분하고 초기 resume 지원 시 성공 계획·자산 재사용 규칙을 정의하십시오. 완전한 초기 resume는 확인하지 못했습니다.
12. [중요] E3-2/E1-1/C16 바이트 동결 — 위치: scripts/freeze-driver.ts:16; src/pipeline/production.ts:56; composition.ts:107, :122. 동결 고정물은 quality:0과 artStyle 없는 fixedPlan입니다. 최고 품질 고정은 산출물을 바꾸고 템플릿 대체 제거는 옛 계획의 프롬프트를 바꿀 수 있습니다. qualityMode=demo/real은 생성 수준 quality와 별개이며 fake 판정 승인 금지에 쓰입니다. 제안: 순수 추출 PR은 기존 바이트 동결을 유지하고 결정된 행동 변경은 별도 고정물·허용 차이로 관리하십시오. 최고 품질 고정 때 qualityMode까지 없애지 말고 동결값을 일괄 재기록하지 마십시오.

이득이 큰 단순화 기회 4개
- [참고] E9-1, production.ts:55/kit-sheet.ts:65: 역할별 스타일·다크 조립을 문구+PromptRef 묶음으로 반환하면 실행 문구와 기록의 불일치를 줄입니다. 사진·수정·잠금 예외는 역할 옵션으로 유지하고 범용 워크플로 엔진까지 늘리지 않는 안을 추천합니다.
- [참고] E3-3/E8-3, kit.ts:477/prepare.ts:362: 최종 탭 가공 결과 하나를 키트·배경이 공유하면 manifest 조기 저장과 순환 의존을 피할 수 있습니다. 최종 순서·실패 glyph·색 입력을 함께 담는 안을 추천합니다.
- [참고] C16~C20, snapshots.ts:41/export-package.ts:20/appPreviewAdapter.ts:35: 팔레트 링크 해석만 순수 공용 함수로 모으고 표시 기본값은 호출자 정책으로 두십시오. #ffffff와 app-default 통일은 별도 행동 결정이며 함수 추출과 섞지 않는 안을 추천합니다.
- [참고] E1-5/E3-3/C16, assets.ts:recordAssetPhase/kit.ts:489: 단계 결과를 성공·대체·실패·건너뜀으로 반환하고 job 종결과 snapshot 준비를 한 곳에서 결정하면 중첩 catch와 queued 누수를 줄입니다. 검사 불합격과 생성 실패는 구별하는 안을 추천합니다.

안전한 PR 순서와 의존성
PR 1: 지도 조건·데이터 계약 정리 및 회귀 근거 추가입니다. 다크/무장식/시트 실패, 재시도 후 빈 그림체, 최고 품질을 고정물에 포함하되 기존 바이트 동결을 유지합니다.
PR 2(PR 1 후): 역할별 규칙·기록과 슬롯 색 해석의 순수 추출입니다. 기존 출력과 행동을 보존합니다.
PR 3(PR 1·2 후): 계획 계약 전환입니다. artStyle 재시도 후 검증, 새 판정 필드, 명시 모드와 스키마, 옛 계획 읽기 정책을 함께 처리합니다.
PR 4(PR 1·3 후): 캐릭터 실패 후속 skipped, 부분 성공 종결, 최고 품질 고정입니다. qualityMode 보호를 유지하고 결정된 행동 변경의 고정물을 사용합니다.
PR 5(PR 2·4 후): 최종 탭 결과 공유와 배경 조기 실행입니다. 필요한 상대 의존성만 남기고 seed·아이콘 순서·PNG 바이트를 비교합니다.
PR 6(PR 4·5 후): 조기 스냅샷과 판정 수명 분리입니다. snapshot-ready와 worker-done을 나누고 늦은 방향 판정의 합성 소비처·중단·저장 충돌을 검증합니다.
별도 PR: 공급자별 pause와 실제 시도 계측을 먼저 정한 뒤 이미지 폴백을 연결합니다. 배경/스냅샷 순서 변경과 한 PR에 섞지 않습니다.

확인하지 못함: 배포 공급자 순서·실제 quota/청구액, 모델 출력 품질·알파 안정성, 기기 가독성, 실제 레이스 재현은 확인하지 않았습니다. 이번 보고는 정적 코드 근거에 한정합니다.
구현 시작 가능 여부: 지도·계약 정리와 동등성 보존 추출은 시작 가능하지만 배경 입력 계약과 판정 수명·방향 소비처를 정하기 전에는 실행 순서 변경 PR 병합을 보류하는 것이 안전합니다.