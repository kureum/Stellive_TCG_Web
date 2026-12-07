# 카드 효과 입출력과 웹 이식 상태

Unity 기준 `85eacec`와 웹 `3703bea`의 카드 데이터에서 44개 effectRef, 45개 effectRef·타이밍 조합을 확인했다. 효과가 없는 저스트 채팅의 빈 ref는 집계에서 제외했다. Unity 입출력과 공개·비공개 처리 상세는 [원본 매트릭스](https://github.com/kureum/Stellive_TCG_Unity/blob/85eacec/Docs/OnlineEffectIOMatrix.md)를 참조한다.

연결은 웹 엔진에 로컬 처리 경로가 있음을 뜻한다. 효과별 완전한 동작이나 온라인 검증을 보장하지 않는다. 온라인 검증 결과는 아래 상태에 별도로 표시한다.

## 남은 카드

디렉터가 확정한 판정은 [결정 기록](DECISION_LOG.md)에 기록했다. 채팅 밴은 대상·턴 상태와 해당 타이밍의 캐릭터 효과 후보 차단을 적용한다. 현재 카드풀에는 이 조건에 해당하는 필드 캐릭터 효과가 없다.


| effectRef | 타이밍 | 카드 ID | Unity 분류 / 우선순위 | 웹 상태 |
| --- | --- | --- | --- | --- |
| `broadcast.always.disableIdolActiveAndLockMoveOnEnter` | Always | BRST-STL005 | PersistentStatus / D | INTEGRATED (로컬) |
| `broadcast.always.gainViewersWhenOccupantLeaves` | Always | BRST-STL008 | ManualTriggerCandidate / F | INTEGRATED (로컬) |
| `broadcast.always.noFaceDownSummonAndDisablePreCollabEffects` | Always | BRST-STL003 | PersistentStatus / D | 합방 참가 슬롯 양쪽에서 합방 전 콘텐츠 차단. 엔진 회귀 검증. |
| `broadcast.always.prepViewersAndHealBonus` | Always | BRST-STL010 | IncludedInHostCalculation / E | INTEGRATED (로컬) |
| `broadcast.always.prepViewersAndOccupantHpDelta` | Always | BRST-STL004 | IncludedInHostCalculation / E | INTEGRATED (로컬) |
| `broadcast.always.taggedOccupantPrepViewersBonus` | Always | BRST-STL007 | IncludedInHostCalculation / E | INTEGRATED (로컬) |
| `character.active.adjacentHpDownAndTensionUpForTag` | CharacterActive | CHTR-PST002 | AutoPublicMultiTargetDelta / A | Unity 기준 인접 앞면 #타비 전체 처리 · 복수 대상 및 비용 자동 검증. |
| `character.active.adjacentOppCollabTensionDeltaThisTurn` | CharacterActive | CHTR-STR007 | PersistentStatus / D | 엔진 검증 · 인접 상대 전체, 비용과 턴 만료. |
| `character.active.discardOneThenFetchContentByTagFromDeck` | CharacterActive | CHTR-STR008 | PrivateSelection / C | 구현 연결 · 버릴 카드 선택 후 비공개 덱 탐색. 개별 검수 대기. |
| `character.active.forceBattleTargetAnywhere` | CharacterActive | CHTR-STR009 | PublicSelectionAutoSingle / B | 구현 연결 · 상대 앞면 대상 선택 또는 단일 후보 자동 확정. 대상이 공격자로 합방. 상세 검수 대기. |
| `character.active.modifyTaggedOnBoard` | CharacterActive | CHTR-PST007 | PublicSelection / B | 현재 체력과 최대 체력 +4, 텐션 -2. |
| `character.active.peekTopAndTakeTaggedContents` | CharacterActive | CHTR-STR005 | PrivateSelection / C | 구현 연결 · 비공개 확인, 장당 비용 및 선택 순서 적용. Unity와 차이 기록. |
| `character.fetchCardsToHandByTags` | OnAppear | CHTR-STR002 | PrivateSelection / C | 구현 연결 · 출연 후 비공개 덱 탐색. 개별 검수 대기. |
| `character.fetchCardsToHandByTags` | Rest | CHTR-STR010 | PrivateSelection / C | 온라인 HTTP 검증 · 린아가 퇴장 후 비공개 덱 탐색. |
| `character.onAppear.adjacentOppCollabTensionDeltaThisTurn` | OnAppear | CHTR-STR004 | PersistentStatus / D | 엔진 검증 · 앞면 출연, 양쪽 앞줄 인접, 턴 만료. |
| `character.onAppear.callFromRestByTagToEmptyPlatforms` | OnAppear | CHTR-STR003 | MultiStepRestZoneSelection / F | 구현 연결 · 휴식 존 카드와 방송을 차례로 선택. 최대 3장. |
| `character.passive.adjacentCollabTensionDeltaForTag` | Passive | CHTR-PST001 | IncludedInHostCalculation / E | INTEGRATED (로컬) |
| `character.passive.doubleStepMoveNoJump` | Passive | CHTR-STR001 | PersistentStatus / D | 구현 연결 · 첫 이동 후 인접 이동, 합방 또는 종료. 첫 도착 방송의 이동 잠금 적용. 개별 검수 대기. |
| `character.passive.reduceOwnerPrepViewers` | Passive | CHTR-STR006 | IncludedInHostCalculation / E | 방송 소유자의 준비 시청자 감소. 엔진 회귀 검증. |
| `character.passive.viewersBonusIfAdjacentToTag` | Passive | CHTR-PST005 | IncludedInHostCalculation / E | INTEGRATED (로컬) |
| `character.rest.gainViewers` | Rest | CHTR-PST003 | SimplePublicDelta / A | INTEGRATED (로컬) |
| `character.rest.loseViewers` | Rest | CHTR-PST004 | SimplePublicDelta / A | INTEGRATED (로컬) |
| `character.rest.reduceOpponentCollabTensionOnCollab` | Rest | CHTR-PST006 | PersistentStatus / D | 엔진 검증 · 합방으로 휴식 시 생존 상대의 텐션 영구 감소. |
| `content.collabClicheSpendBuffRefund` | PreCollab | CNTS-STR014 | ManualTriggerCandidate / F | 구현 연결 · 양측 발동 기회, 시청자 소비 및 생존 보상. 엔진 회귀 검증. |
| `content.drawThenDiscard` | Content | CNTS-STR012 | PrivateSelection / C | 온라인 검증 · 선택권자 전용 후보, 새로고침 후 선택 재개 |
| `content.forbidOpponentAttackUntilNextTurn` | PostCollab | CNTS-STR013 | PersistentStatus / D | 다음 턴까지 공격·방어 양쪽 제한. 일반·강제·재합방 대상 검사. |
| `content.forceOpponentFlipOrSack` | Content | CNTS-STR007 | OpponentChoiceSelection / F | 온라인 검증 · 상대 전용 비용·응답, 거절, 재접속, 중복 요청. 발동자 소유 방송의 상대 컨트롤 카드도 엔진 검증. |
| `content.forceOpponentSummonOrSackFromHand` | Content | CNTS-STR011 | PrivateSelection / C | 온라인 명령 연결 · 무작위 공개, 가능한 출연 거절 차단, 불가능 시 휴식 존 이동 검증. |
| `content.invertNegativeAmountForTagThisTurn` | Content | CNTS-STR001 | PersistentStatus / D | 턴 한정 음수 반전. 표독한 뿡댕이의 상시 효과 포함. 엔진 회귀 검증. |
| `content.lasting.buffTagTensionAndHp` | Content | CNTS-STR015 | PersistentStatus / D | 설치와 보정 적용. 보정 체력의 피해 흡수, 보정 해제 후 생존·퇴장 엔진 검증. |
| `content.lockBroadcastIdNoMoveNoKOUntilNextEnd` | Content | CNTS-STR003 | PersistentStatus / D | 앞면 타비 방송 설치. 이동·합방 개시·퇴장 제한, 다음 턴 종료 시 해제. |
| `content.moveOwnCharToEmptyOrBattleIfTagged` | Content | CNTS-STR002 | PublicSelection / B | 구현 연결 · 출발·도착 선택. 비 #타비 이동 허용 판정 확인 대기. |
| `content.peekTopAndTakeTaggedCharacterOrBottom` | Content | CNTS-STR004 | PrivateSelection / C | 양쪽 공개. 후보가 있으면 선택 여부와 관계없이 덱 전체 셔플. 후보가 없으면 하단 순서 지정. |
| `content.postCollabHealOwnParticipant` | PostCollab | CNTS-STR008 | ManualTriggerCandidate / F | INTEGRATED (로컬) |
| `content.postCollabTabiBoostAndRebattle` | PostCollab | CNTS-STR005 | ManualTriggerCandidate / F | 양측의 앞면 뿡댕이 합산, 생존 참가자 재합방. |
| `content.redrawIfBehindAndUniverseOnly` | Content | CNTS-STR006 | PrivateSelection / C | 온라인 명령 연결 · Unity 조건 대조 대기 |
| `content.removeAllLastingContentsOnBoard` | Content | CNTS-STR010 | SimplePublicDelta / A | 온라인 명령 연결 · 개별 검증 대기 |
| `content.returnUpToNFromRestToDeck` | Content | CNTS-STR016 | DeckOrderAuthoritySelection / C | 온라인 HTTP 검증 · 휴식 존 선택 및 조기 완료 |
| `content.silenceCharacterCollabThisTurn` | Content | CNTS-STR009 | PersistentStatusSelection / D | 대상과 턴 만료 처리. 해당 캐릭터 합방 전후 효과 후보만 차단. 현재 카드풀에는 적용 대상 효과 없음. |
| `idol.active.callFromRestByTagThenDonateViewers` | IdolActive | IDOL-STL09 | MultiStepRestZoneSelection / F | 구현 연결 · 휴식 존 출연과 출연 비용 절반 이전. 현재 카드풀에 대상 없음. |
| `idol.active.fetchTabiOrRestBoongAndFetchBoth` | IdolActive | IDOL-STL04 | PrivateSelection / C | 구현 연결 · 기본 탐색 또는 #뿡댕이 퇴장 후 비공개로 두 장 탐색. |
| `idol.active.fullHealOneControlled` | IdolActive | IDOL-STL10 | PublicSelection / B | 온라인 HTTP 검증 · 서버 대상 검증 및 비용 차감. 기존 웹 대상 선택 유지. Unity는 단일 후보를 자동 확정. |
| `idol.passive.allowActionOnAppearByTag` | Passive | IDOL-STL04 | IncludedInHostCalculation / E | INTEGRATED (로컬) |
| `idol.passive.collabNoKOByTag` | Passive | IDOL-STL09 | IncludedInHostCalculation / E | INTEGRATED (로컬) |
| `idol.passive.collabTensionByCurrentHpForTag` | Passive | IDOL-STL10 | IncludedInHostCalculation / E | INTEGRATED (로컬) |

[전체 카드 점검](CARD_EFFECT_AUDIT.md) · [현재 단계](DEVELOPMENT_STATUS.md) · [효과 처리 설계](EFFECT_SYSTEM.md) · [확인 사항](GAME_RULES.md)

| 효과 참조 | 타이밍 | 카드 | 입출력 및 검증 |
| --- | --- | --- | --- |
| `content.takeControlOnOwnBroadcast` | Content | CNTS-STR017 | 내 방송의 상대 컨트롤 캐릭터 슬롯 입력. 시청자 8,000 지불, 같은 카드 인스턴스의 컨트롤러 변경, 턴 종료 전 복귀. 두 HTTP 참가자와 임시 컨트롤 중 퇴장 검증. |

`content.forceOpponentSummonOrSackFromHand`은 발동자에게 공개 카드의 정의 ID 한 개를 별도 이벤트로 전달한다. 출연 응답 전후에도 이벤트 버전은 유지된다.

## 2026-12-07 카드

| 효과 | 타이밍 | 카드 ID | 검증 |
| --- | --- | --- | --- |
| `character.rest.fetchRicoMusicFromDeckOrRest` | Rest | CHTR-STR011 | 엔진·서버 스토어 검증. 두 해시태그, 후보 위치, 턴 1회와 선택권을 확인했다. |
| `content.preCollab.destroyAttacker` | PreCollab | CNTS-STR018 | 서버 스토어 검증. 수비자 전용, 비용 지불, 타격 생략, 공격자 퇴장 및 휴식 효과 연계를 확인했다. |
| 방송 슬롯 최대 4칸 | 설치 | IDOL-STL09 | 서버 스토어에서 양쪽 설치 종료 조건을 확인했다. |
