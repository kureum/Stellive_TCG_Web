# 개발 현황과 이식 차이

2026-11-29 기준. Unity 원본 `85eacec`, 웹 동작 기준 `3703bea`, 직전 문서 기준 `e2a3792`. **M5 진행 중**이며 핵심 로컬 시안은 테스트되었고 권위 매치 경계가 남아 있다. **M6의 첫 로컬 서버 경로**는 방송 설치, 출연 및 연속 패스 후 턴 진행까지 연결됐다. 기존 정적 로비와 대전 화면은 후속 통합 자산이다.

상태는 `NOT_STARTED` 미착수, `DESIGNED` 설계, `IMPLEMENTED` 코드, `INTEGRATED` 연결, `TESTED` 해당 범위 코드 테스트, `VERIFIED` 실제 1:1 검증, `BLOCKED` 선행 작업 또는 결정 대기를 뜻한다. 웹의 `TESTED (로컬)`은 온라인 완료 상태를 의미하지 않는다.

| 기능 | Unity 상태·의도 | 웹 상태와 필요한 작업 | 관련 코드 | 의존성 / 우선순위 |
| --- | --- | --- | --- | --- |
| 카드 데이터·덱 | JSON 및 덱 편집. 카드 정의와 매치 인스턴스를 분리 | `TESTED (로컬)` 카드 로딩, 편집 및 프리셋. 서버 덱 검증 및 안정적인 인스턴스 ID 필요 | Unity `CardData.cs`, `DeckBuilderManager.cs` · 웹 `dist/cards.js`, `dist/deck-rules.js`, `dist/deck/` | 데이터 고정 → 권위 초기화 / P0 |
| 방송 설치·행동권·턴 | 양측 설치권, 선공, 연속 패스와 준비 단계 | `TESTED (로컬)` 설치·드로우·시청자. 상대는 같은 탭에서 자동 실행. 온라인 양측 명령으로 전환하고 행동권 전환 시점을 대조 | Unity `BattleManager.cs`, `BattleActionValidator.cs` · 웹 `dist/battle-engine.js`, `dist/battle.js` | 단일 명령·턴/선택 분리 / P0 |
| 출연·이동·합방·승패 | 소유권과 좌표, 뒷면 및 반격, 시청자 승리 | `TESTED (로컬)` 기본 흐름. 출연 트리거, 연속 이동, 특수 합방, 양측 종료 화면·판정 검증 필요 | Unity `SummonManager.cs`, `MovementManager.cs`, `CollaborationManager.cs` · 웹 `dist/battle-engine.js` | 안정적인 인스턴스·슬롯 ID / P0 |
| 방·참가·동기화 | Photon 방, 호스트 결과, 공개·비공개 Delta 및 선택 요청 | `TESTED (로컬 서버)` 별도 검수 화면에서 방 생성·참가, 설치 명령·투영과 새로고침 복구를 검증. 기존 로비 연결, 영속화 및 원거리 배포 필요 | Unity `PhotonLobbyManager.cs`, `OnlineBattleSession.cs`, `BattleActionResult.cs` · 웹 `dist/lobby/`, `.openai/hosting.json` | 명령·투영 계약, 런타임 선택 / P0 |
| 효과 표준화 | `effectRef`, 타이밍, 입출력 매트릭스 및 공통 서비스 | `DESIGNED` 공통 선택·이벤트 구조 문서화. 현재 효과는 매치 클래스에 개별 분기 | Unity `EffectManager.cs`, `Docs/OnlineEffectIOMatrix.md` · 웹 `dist/battle-engine.js` | 선택권·재개·공개 정책 / P0 |
| 카드별 효과 | 로컬·온라인 구현과 검증 수준이 효과마다 다름 | `INTEGRATED (일부 로컬)` 직접 수치, 영역 이동, 일부 액티브 등. 조합별 상태는 효과 표 참조 | Unity `EffectManager.cs` · 웹 `dist/battle-engine.js`, `dist/effect-display.js` | M6 코어 후 전체 통합 / P1 |
| 화면·연출 | 타이틀, 덱, 로비, 대전 및 합방 연출 | `INTEGRATED (로컬)` 화면과 연출 연결. 상대 행동·대기·재접속·결과 화면 검증 필요 | Unity `Assets/Scenes/` · 웹 `dist/index.html`, `dist/battle/`, `dist/battle.css` | 권위 이벤트 및 브라우저 환경 / P1 |
| AI·운영 | Unity 테스트 상대. 계정·매칭·전적·공개 서비스는 장기 방향 | `NOT_STARTED` 제품 AI 및 운영 기능. 현재 웹 상대는 규칙 검수용 자동 행동 | Unity `TestEnemy.cs` · 웹 `dist/battle.js` | M6 실대전 및 이후 별도 결정 / P2 |

**이번 점검** — 로컬 코드 테스트 세 묶음에서 방송 설치, 출연·플립, 이동, 합방, 카드 선택 및 슬롯 이미지 렌더링을 다시 확인했다. 테스트는 작업용 VM 스크립트로 실행했다. 독립 브라우저 1:1, 재접속, 온라인 페이로드 비공개 검증은 미실행이다. 이번 변경은 프로젝트 문서에 한정한다.

[아키텍처 진단](GAME_ARCHITECTURE.md) · [다음 작업과 완료 조건](DEVELOPMENT_ROADMAP.md) · [결정 및 확인 사항](DECISION_LOG.md)

## M5 권위 매치 첫 구현

`server/matches.cjs`가 매치와 두 참가자의 자격, 카드 인스턴스 ID, 단일 설치 행동, 요청 중복 제거 및 버전을 관리한다. `server/index.cjs`에서 로컬 HTTP 검수 화면과 API를 제공한다. `node --test tests/online-setup.test.cjs`로 양쪽 수신 정보, 권한, 오래된 요청, 중복 적용과 설치 완료를 검증했다. 실제 Chrome 탭 두 개로 방 생성·참가, 양쪽 설치 완료 및 새로고침 후 상태 복원도 확인했다. 범위는 방송 설치부터 본게임 진입까지이며, 서버 재시작 후 복구와 원거리 실대전은 미검증이다.

## 권위 서버 본게임 검수 범위 확장

방송 설치 이후 앞면·뒷면·플립 출연과 행동 종료·패스를 기존 Node.js 명령 경로에 연결했다. 두 Chrome 탭에서 설치 완료, 뒷면 공개 제한, 연속 패스 후 2턴의 시청자·손패 수 일치, 플립 후 양측 공개 및 비용 차감을 확인했다. HTTP 통합 테스트는 앞면 출연과 상대 응답의 비공개 인스턴스 ID 제외까지 확인한다.

온라인 명령에 이동, 합방, 합방 후 콘텐츠 사용과 선택 종료를 연결했다. 두 Chrome 탭에서 이동 후 슬롯 반영, 합방 카드 이미지 및 체력 변화, 상대 선택 대기, 새로고침 후 선택 복원, 누룽지 사용 및 체력 회복을 확인했다. HTTP 통합 테스트는 선택 후보 비공개, 중복 요청 시 비용과 휴식 존 이동 1회 적용, 시청자 10만 명 도달 시 양쪽 승패 일치를 검증한다. 서버 재시작 복구와 원거리 배포 검증은 남아 있다.

## 재접속 유예와 항복

로컬 온라인 검수 서버에서 연결 감지 이후 60초 유예, 기존 매치 재접속, 항복 확인, 승패 연출 및 검수 로비 복귀를 연결했다. Chrome 두 좌석에서 항복 취소, 탭 종료 후 상대 대기 표시, 새 탭의 재접속 버튼, 양측 Win/Lose 표시와 로비 복귀를 확인했다. HTTP 테스트에서 유예 중 행동 차단, 기한 직전 복원, 기한 도달 시 패배, 행동권 없이 항복 및 중복 요청 처리도 검증했다. 서버 재시작 복구와 원거리 검증은 남아 있다.

## Node.js 검수 서버 배포 준비

Node.js 24 웹 서비스용 설치·시작 명령, 호스팅 포트 바인딩, `/healthz` 및 검수 화면으로의 루트 이동을 적용했다. 배포용 시작 명령으로 서버를 실행해 HTTP 응답을 확인했으며, 통합 테스트 4개에서 방 생성·참가부터 승패까지 검증했다. 외부 호스팅 배포와 원거리 접속은 검증 전이다.
