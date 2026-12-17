# AWS Lightsail 배포

## 사전 점검

프로젝트 기본 리전은 시드니(ap-southeast-2)다. 서울(ap-northeast-2)은 프로젝트 지원과 비용 승인 후에만 선택한다. 아래 두 명령에서 같은 리전을 지정한다. 로컬 CLI에서는 AWS_PROFILE=dreamers-stage를 내보낸다. --apply는 원격 feature/player-memory 최신 커밋에서만 실행한다.

새 Ubuntu 24.04 서버 한 대를 위한 절차다. AWS 계정에서 선택한 리전의 Lightsail 사용 권한과 기존 인스턴스를 먼저 확인한다. 기존 운영 서버에는 초기 설치 스크립트를 실행하지 않는다. 도메인 없이 고정 IPv4로 시작할 수 있다.

AWS CloudShell에서 아래 명령으로 설치 후보를 확인한다. 이 단계는 Lightsail 리소스를 만들지 않는다.

```sh
git clone --depth 1 --branch feature/player-memory https://github.com/kureum/Stellive_TCG_Web.git
cd Stellive_TCG_Web
python3 deploy/lightsail/provision.py --region ap-southeast-2
```

월 7달러의 IPv4 포함 Linux 플랜, 메모리 1GB, SSD 40GB 이상, 선택한 리전, 인스턴스 이름 dreamers-stage-tcg를 확인한다. 세금, 초과 트래픽 및 별도 서비스는 추가 과금될 수 있다.

## 유료 인스턴스 생성

아래 명령은 실제 비용이 발생한다. 같은 요청을 중복 실행하지 않는다. 발신 전용 Gmail **주소만** 입력한다. 주소는 인스턴스 시작 데이터에 포함된다. 관리자 코드와 Gmail 앱 비밀번호는 이 단계에서 입력하지 않는다.

```sh
python3 deploy/lightsail/provision.py --region ap-southeast-2 --apply
```

계정의 SSH 기본 키와 Lightsail 콘솔 SSH를 사용한다. 방화벽은 웹 80/443과 Lightsail 브라우저 SSH만 허용하도록 설정한다. 설치 도중 연결이 끊기거나 실패하면 인스턴스 및 고정 IP의 연결 상태와 과금을 먼저 확인한다. 중지한 인스턴스나 분리된 IP에도 비용이 발생할 수 있다. 자동 삭제는 수행하지 않는다.

## 운영 확인과 발신자 설정

Lightsail 콘솔의 인스턴스에서 브라우저 SSH를 연다. 초기 설치 완료 후 아래 명령을 실행한다.

```sh
sudo cloud-init status --wait
sudo systemctl is-active dreamers nginx
sudo /snap/bin/certbot certificates
sudo /snap/bin/certbot renew --dry-run
sudo dreamers-configure admin
sudo dreamers-configure gmail
```

- 설치 실패 시 /var/log/cloud-init-output.log와 `sudo journalctl -u dreamers`를 확인한다. 고정 IP 할당 지연 등으로 인증서 발급만 실패했다면 연결 상태를 확인한 뒤 `sudo dreamers-https 고정IPv4`로 다시 시도한다.
- 관리자 코드는 영문과 숫자 16~128자로 입력한다. 노출된 코드는 새로 발급한다. 설정 변경 시 서비스가 재시작되어 메모리에 있는 대전과 관리자 세션이 종료된다.
- 전용 Google 계정에서 [2단계 인증](https://myaccount.google.com/security)을 먼저 켠다. [앱 비밀번호](https://myaccount.google.com/apppasswords)에서 Dreamers Stage용으로 생성한 16자리를 Gmail 설정 프롬프트에만 입력한다. 계정 정책에 따라 앱 비밀번호가 제공되지 않을 수 있다. Google 계정 비밀번호나 인증 정보를 저장소, 명령줄, 채팅에 입력하지 않는다.
- Gmail 설정은 smtp.gmail.com의 465번 포트에서 TLS 인증을 검증한 후 적용한다. 설정은 /etc/dreamers 아래 root 전용 파일로 보관한다. 인증 실패 시 이전 설정은 유지된다. 설정 전에는 가입과 복구 메일 기능이 비활성화된다.
- 외부에서 HTTPS 주소의 /healthz, /admin/, /player/를 확인한다. 테스트 메일함에서 가입과 재설정 링크를 확인한다. /api/player/config의 mailEnabled는 설정 여부만 표시한다.

## 도메인 연결

일반 .com 등록 이름에는 밑줄을 사용할 수 없다. [Route 53](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/domain-register.html)의 등록된 도메인 메뉴에서 후보를 검색하고 등록·갱신 가격, 등록자 정보, 자동 갱신과 개인 정보 보호 설정을 확인한다. 등록 후 이메일 인증을 완료한다.

1. Route 53이 자동 생성한 호스팅 영역을 그대로 쓰거나 Lightsail DNS 영역을 만든다. Lightsail DNS로 변경할 때는 필요한 DNS 레코드와 등록 도메인의 네임서버를 모두 이관하고 전파를 확인한다. 미사용 Route 53 호스팅 영역은 계속 과금될 수 있다.
2. 사용할 도메인의 A 레코드를 Lightsail 고정 IPv4로 연결한다. 이 구성에서는 AAAA 레코드를 추가하지 않는다.
3. DNS가 반영된 후 브라우저 SSH에서 `sudo dreamers-https 선택한도메인`을 실행한다. Nginx HTTPS 인증서와 APP_ORIGIN이 변경된다. 기존 IP 주소의 로그인 세션과 이전 메일 링크를 다시 확인한다.
4. IP 인증서는 유효기간이 짧아 Certbot 자동 갱신과 만료 상태를 점검한다. 도메인 전환 이후 사용하지 않는 IP 인증서는 Nginx 설정을 확인한 후 정리한다.

## 저장과 복구

SQLite 경로는 /var/lib/dreamers/player.sqlite이다. 매일 UTC 18시 15분(한국 시각 다음 날 03시 15분)에 온라인 백업을 실행하고 무결성 검사를 통과한 최근 7개 날짜의 파일을 /var/backups/dreamers에 유지한다. 수동 실행은 `sudo dreamers-backup`을 사용한다. 같은 디스크의 사본은 인스턴스 삭제나 디스크 손상을 막지 못한다. 외부 암호화 백업은 별도로 설정해야 한다.

복구 시 대전을 끝내고 서비스를 중지한다. 기존 DB와 WAL, SHM을 함께 별도 디렉터리로 보관한 뒤 복사본을 player.sqlite로 설치한다. 소유자를 dreamers, 권한을 0600으로 설정하고 서비스를 시작한다. 계정, 재화 원장, 덱, 미니게임 만료 처리를 검증한다. 대전 자체는 서버 메모리에만 저장된다.

## 백업과 비용 확인

별도 비용 승인을 받은 경우에만 계획과 생성 명령 모두에 `--daily-snapshots`를 추가한다. UTC 19시(한국 04시) 자동 스냅샷에 서버 설정과 비밀정보도 포함되므로 접근을 제한한다. 로컬 백업 성공 여부를 매일 확인한다. 장애 시 스냅샷에서 새 인스턴스를 생성하고 방화벽과 데이터 무결성을 검증한 뒤 고정 IP를 옮긴다. 복구 중 두 서버의 동시 쓰기를 방지한다. 추가 서버에도 비용이 발생한다.

[Lightsail 요금](https://aws.amazon.com/lightsail/pricing/) 기준 월 7 USD에 서울 2 TB, 시드니 1 TB 전송량이 포함된다. 스냅샷은 월 GB당 0.05 USD로 증분을 포함한 과금 용량에 따라 달라진다. 40 GB 과금 가정 시 총 9 USD이며 상한은 아니다. 전송 초과, 세금, 도메인은 별도다.

한국에서 서울과 시드니의 실제 왕복 지연을 비교한다. 12쌍에 최소 24번의 순차 요청이 필요한 경우 왕복 100ms 차이는 총 2.4초에 해당한다. 카드 정적 파일은 브라우저 캐시를 우선 사용하고 전송량 증가 시 S3와 CloudFront를 검토한다. EC2는 서버 관리와 IPv4, 디스크 비용을 따로 고려해야 한다. Fargate의 임시 디스크에는 운영 SQLite를 두지 않는다. 여러 서버가 필요해지면 RDS로 계정 저장을 이전하고 대전 상태 공유를 설계한다. DynamoDB는 현재 SQL 트랜잭션 및 인증 저장 구조의 재설계가 필요하다.

GitHub Actions의 Verify deployment는 테스트만 수행한다. 자동 배포는 계정과 리전 확정 후 GitHub OIDC 신뢰 대상을 해당 저장소의 보호된 운영 환경으로 제한하고 배포 경로와 롤백을 검증한 뒤 활성화한다. 대전이 진행 중인 서버를 재시작하지 않는다.

## 초기화 셸 주의사항

Lightsail Ubuntu 24.04에서 cloud-init은 사용자 스크립트 앞에 자체 sh 명령을 붙일 수 있다. provision.py는 Bash를 명시적으로 호출해 pipefail을 지원한다. 초기화에 실패하면 먼저 `sudo cloud-init status --long` 및 `sudo tail /var/log/cloud-init-output.log`로 실패 지점을 확인한다. 설정과 DB를 보존하기 위해 이미 설치된 서버에 초기화 전체를 다시 실행하지 않는다.

AWS Free 플랜과 Lightsail 번들은 별개다. `aws freetier get-account-plan-state --region us-east-1 --query '[accountPlanType,accountPlanStatus,accountPlanRemainingCredits,accountPlanExpirationDate]'`로 상태를 확인한다. 크레딧 소진 및 만료 중 빠른 시점 전에 외부 백업과 유료 전환 여부를 결정한다.
