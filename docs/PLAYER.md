# 플레이어 계정과 카드 짝 맞추기

## 로컬 실행

Node.js 24에서 저장소 루트로 이동해 실행한다.

```sh
npm ci
npm test
npm run dev
```

http://127.0.0.1:3000/player/ 에서 회원가입한다. 터미널에 표시되는 `.player-dev/*.txt` 파일의 링크를 브라우저에서 열고 이메일 인증을 누른다. 로그인 후 덱 편집에서 계정 덱을 저장하거나 카드 짝 맞추기를 시작할 수 있다. 비밀번호 찾기도 같은 로컬 메일함을 사용한다. 테스트 주소와 테스트 비밀번호만 사용한다. 이 모드는 루프백 전용이며 링크와 비밀키가 들어 있는 디렉터리를 공유하지 않는다.

## 운영 환경

기존 정적 배포 설정은 dist만 제공한다. 계정 기능에는 같은 출처에서 정적 파일과 API를 함께 제공하는 Node 서버와 영구 디스크가 필요하다. 환경 변수를 설정한 다음 `npm start`로 실행한다. 계정 설정을 모두 생략하면 기존 검수 서버가 실행되고 계정 API는 503을 반환한다.

| 변수 | 값 |
| --- | --- |
| APP_ORIGIN | 경로와 마지막 슬래시가 없는 공개 HTTPS 출처 |
| BETTER_AUTH_SECRET | 최소 32자, 안전한 난수로 생성하고 재시작 시 유지 |
| PLAYER_DB | dist 외부의 영구 디렉터리에 있는 SQLite 파일 절대 경로 |
| SMTP_URL | 인증된 SMTP 전송 URL. 운영에서는 TLS를 사용한다 |
| MAIL_FROM | 발신 권한이 확인된 주소 |
| PORT, STELLIVE_HOST | 기존 서비스 포트와 바인딩 주소 |

Better Auth가 기동 시 인증 테이블을 마이그레이션한다. 버전 변경 전 SQLite 백업을 수행한다. WAL 파일도 영구 디스크에 둔다. 운영은 단일 Node 프로세스를 가정한다. 인증 요청은 소켓 IP와 이메일별, 게임은 사용자별로 프로세스 내에서 제한한다. 프록시 뒤에서는 동일 IP 제한을 공유할 수 있어 운영 전 프록시에서 실제 접속자 기준 제한을 검토한다. 로그, 메일, 비밀키와 DB는 접근을 제한한다. SMTP 전달률과 외부망 지연은 운영 환경에서 확인한다.

## 저장 구조와 변경 지점

* Better Auth의 user.id가 계정 키이며 user.createdAt을 계정 생성일로 사용한다. account, session, verification은 인증 라이브러리에서 관리한다. 사용자 이메일과 인증 정보는 플레이어 응답에 포함하지 않는다. 검증된 사용자에게만 개인 API를 허용한다.
* profiles는 형용사, 명사, 음수가 아닌 잔액을 보관한다. 공개용 닉네임은 두 단어를 조합한다. 최초 접근 시 무작위로 선택하고 변경할 수 있다. server/nicknames.json의 unique 기본값은 false다. 활성화 전 기존 중복을 정리하고 조합 수를 확보해야 한다.
* inventory는 사용자와 카드 ID별 수량을 보관한다. presets는 사용자별 슬롯 0~4, 이름, 카드 ID 배열을 저장한다. 아이돌·방송·메인 구분은 기존 deckRules.groupOf와 inspect를 따른다. 미완성 덱 저장을 허용한다. 검수용 샘플은 보유 카드로 지급되지 않는다. 게스트용 stellive.deck-presets.v1은 자동 이관하지 않는다.
* games는 사용자당 한 행에 현재 또는 직전 게임, 설정, 만료 시각을 저장한다. 새 게임은 종료된 행만 교체한다. ledger는 고유 출처 키, 사용자, 부호가 있는 금액, 시각을 기록한다. 게임 ID를 출처 키로 사용한다. 종료 처리, 원장 추가와 잔액 변경은 동일한 BEGIN IMMEDIATE 트랜잭션에서 실행한다. 연결이 끊겨도 서버가 1초마다 만료 게임을 처리하며 재시작 후에도 재개한다.
* server/memory.cjs의 rules에서 시간과 보상을 조정한다. bonuses는 기준 쌍 수 내림차순으로 배치한다. 처음 충족한 항목 하나만 적용한다. 무작위 추첨은 전체 cards.js를 사용한다. BRST-STL005와 BRST-STL007은 이미지가 없어 이름과 ID를 표시한다.

## HTTP 계약

모두 같은 출처에서 `POST /api/player/{action}`으로 JSON 객체를 보낸다. 세션은 HttpOnly 쿠키로 관리한다. owner는 현재 화면의 사용자 ID와 세션을 대조하기 위한 값이다. DB 조회와 변경 대상은 세션에서만 결정한다.

| action | 입력과 결과 |
| --- | --- |
| signup, login | email, password. 인증된 이메일만 로그인 가능 |
| verify, resend | 각각 token 또는 email |
| forgot, reset | 각각 email 또는 token과 새 password. 재설정 시 기존 세션 폐기 |
| logout | 현재 세션 종료 |
| me, presets | 본인 계정 요약과 최근 원장 20건 또는 프리셋 전용 응답 |
| nickname | owner, adjective, noun |
| preset | owner, slot, name, ids |
| start, state | owner. state에는 id를 지정할 수 있다. 동시 시작은 같은 게임 반환 |
| ready | owner, id, version. 리소스 준비 후 한 번만 제한시간 시작 |
| flip | owner, id, version, index(0~29). 서버가 일치 여부, 시간, 보상, 종료를 판정 |

assets에는 위치와 무관하게 정렬된 ID만 담는다. faces는 공개된 카드만 제공한다. 클라이언트는 첫 선택의 응답 대기 중 두 번째 입력 하나만 보류하며 왕복 시간의 절반으로 시계를 보정한다. 중복·역순 요청은 버전으로 거절한다. 재접속 시 state로 동기화한다. 카드 지급이나 임의 재화 변경용 HTTP 경로는 없다.

## 관리자 접속과 메일 준비

[배포 및 백업 안내](HOSTING.md)에서 환경 구성을 확인한다. 서버에 `ADMIN_CODE`를 16~128자로 설정하고 `/admin/`에 접속한다. 개발 서버는 별도로 준비한 `.player-dev/admin.hash`의 Better Auth 비밀번호 해시도 지원한다. 변수가 우선이며 둘 다 없으면 코드 로그인이 차단된다.

관리자는 이메일 가입 없이 `POST /api/player/admin`에 코드만 제출한다. 서버는 Better Auth의 비밀번호 해시 검증을 통과한 경우에만 전용 사용자에 연결한 세션을 발급한다. `stage_admin`의 고유 사용자 ID로 권한을 구분한다. 이메일 로그인과 복구에는 사용하지 않는 내부 주소를 사용한다. 관리자 로그인은 소켓 IP당 분당 5회, 전체 분당 30회로 제한한다. 세션은 30분간 유효하고 재시작하면 폐기된다. 관리자도 자신의 프리셋과 게임만 변경한다. 관리자 전용 화면에는 일반 플레이어 프로필 수와 진행 중인 짝 맞추기 수만 추가로 표시한다.

`GET /api/player/config`는 메일 기능의 활성 여부만 반환한다. SMTP_URL과 MAIL_FROM을 모두 생략하면 가입·인증 메일 재발송·비밀번호 찾기는 중지되고 기존 로그인과 관리자 로그인을 사용할 수 있다.

닉네임 후보는 [공식 소속 명단](https://stellive.me/talents)의 14개 개별 프로필에 적힌 팬네임을 사용한다. [설정 파일](../server/nicknames.json)에 출처와 아티스트 이름을 함께 기록했다. 명단 변경 시 fandoms를 갱신하면 서버 검증과 선택 목록에 함께 반영된다.

## AWS용 Gmail 발송

[Lightsail 서버 설치와 메일 설정](LIGHTSAIL.md)을 따른다. GMAIL_ADDRESS만 지정하면 메일은 비활성 상태다. GMAIL_APP_PASSWORD 설정 시 해당 주소를 발신자로 사용한다. 기존 SMTP_URL과 MAIL_FROM은 다른 SMTP 서버를 위한 설정이며 Gmail 전용 방식과 동시에 사용할 수 없다.
