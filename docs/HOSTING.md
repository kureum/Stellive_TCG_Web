# Stellive TCG 배포와 저장소 선택

현재 선택한 배포 대상은 [AWS Lightsail 서울](LIGHTSAIL.md)이다. 아래 Render 구성은 대안으로 유지한다.

## 선택 기준

현재 Node 24 프로세스 하나가 정적 파일, 계정, 미니게임, 1:1 매치를 처리한다. 계정과 미니게임은 SQLite에 저장하며 대전은 메모리에만 남는다. 한국 이용자의 카드 선택마다 요청이 발생하므로 공개 전에는 한국의 유선망과 모바일망에서 실제 `flip` 응답 시간의 중앙값과 95백분위, 입력 누락, 재접속을 측정한다. 아래 금액은 공개 요금표 기준 USD 월 추정치다. 세금, 도메인, 백업, 메일과 추가 전송량에 따라 달라진다.

| 서비스 | 추천 구성과 비용 | 운영 시 고려할 점 |
| --- | --- | --- |
| [Render](https://render.com/pricing) | 싱가포르 Starter 512MB $7 + 디스크 1GB $0.25 | Git 연동과 HTTPS 지원. [무료 인스턴스](https://render.com/docs/free)는 영구 디스크와 일반 SMTP 포트를 지원하지 않는다. |
| [AWS Lightsail](https://aws.amazon.com/lightsail/pricing/) | [서울](https://docs.aws.amazon.com/lightsail/latest/userguide/understanding-regions-and-availability-zones-in-amazon-lightsail.html) Linux IPv4 1GB RAM, 40GB SSD $7 | 한국 대상 공개 시 우선 검토한다. OS 패치, 방화벽, Caddy 등 HTTPS 프록시, systemd, 백업과 배포를 직접 관리한다. |
| [Fly.io](https://fly.io/docs/about/pricing/) | [도쿄](https://fly.io/docs/reference/regions/) shared-cpu-1x 512MB 30일 약 $4.83 + 볼륨 1GB $0.15 | 단일 Machine과 볼륨 위치를 고정한다. 요금은 사용량과 리전에 따라 달라진다. 단일 볼륨의 복구를 준비한다. |
| [Railway](https://docs.railway.com/reference/pricing/plans) | 싱가포르 Hobby 최저 $5, 포함 사용량 초과 시 추가 과금 | [SMTP는 Pro 이상](https://docs.railway.com/networking/outbound-networking)에서 사용 가능하다. Hobby에서는 HTTPS 메일 API로 전환해야 한다. |

## Render 운영 절차

1. 기존 서비스와 디스크가 있는지 확인한다. 새 서비스는 GitHub의 `feature/player-memory` 브랜치 루트에 있는 [render.yaml](../render.yaml)을 Blueprint로 사용한다. 기본 브랜치에는 이 설정이 없을 수 있다.
2. 싱가포르 Starter 단일 인스턴스와 1GB 디스크를 확인한다. `ADMIN_CODE`를 Render의 비공개 환경 변수로 지정한다. 코드나 해시를 공개 저장소에 넣지 않는다. `BETTER_AUTH_SECRET`은 자동 생성 후 유지한다. `APP_ORIGIN`은 기본적으로 `RENDER_EXTERNAL_URL`을 사용한다. 사용자 지정 도메인을 쓰면 HTTPS 출처를 마지막 슬래시 없이 명시하고 해당 도메인으로 접속한다.
3. `npm ci && npm test` 성공 후 `npm start`로 기동한다. `/healthz`, `/admin/`, `/player/`, 덱 저장과 재시작 후 복원을 확인한다. 자동 배포는 꺼 두었다. [디스크를 연결한 서비스](https://render.com/docs/disks)는 배포 중 잠시 중단될 수 있다. 진행 중인 1:1 매치가 없을 때 배포한다.
4. 전용 발신 주소를 확보하면 SMTP_URL과 MAIL_FROM을 한 번에 설정하고 재배포한다. SMTP 465의 경우 `smtps://USER:APP_PASSWORD@HOST:465`를 사용하며 사용자명과 비밀번호는 URL 인코딩한다. 테스트 단계에서는 별도의 메일 계정과 2단계 인증, 공급자가 지원하는 앱 비밀번호를 권한다. 운영 발송량이 커지면 발신 도메인의 SPF, DKIM, DMARC와 반송 처리를 지원하는 트랜잭션 메일 서비스를 검토한다. 실제 외부 메일함으로 인증·재설정을 검증하기 전까지 신규 가입을 공개하지 않는다.

## 데이터와 백업

- 카드 이미지와 정의는 기존 dist에서 제공한다. 영구 디스크는 DB와 WAL 파일을 위해 사용한다. `/var/data/player.sqlite`가 실제 마운트 안에 있는지 매 배포 시 확인한다.
- 서비스 공개 전 하루 한 번 SQLite 온라인 백업으로 일관성 있는 복사본을 만들고 별도 저장소에 암호화해 보관하는 방안을 권한다. 실행 중 DB 파일만 복사하면 WAL의 변경분이 누락될 수 있다. 백업본의 무결성 검사와 별도 환경에서의 복원 테스트가 필요하다. 별도 저장소와 자동 백업은 이 설정에 포함되지 않는다.
- 디스크 여유 공간, 원장 증가량, 메모리, DB 잠금 지연을 관찰한다. 복수 인스턴스가 필요해지면 계정·게임을 PostgreSQL로 이전하고 대전 상태와 요청 제한을 공유 저장소로 옮긴 뒤 확장한다.
