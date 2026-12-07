const catalog = {
  "$schema": "./cards.schema.json",
  "idols": [
    {
      "id": "IDOL-STL09",
      "name": "유즈하 리코",
      "kind": "Idol",
      "charm": [
        "Lovely"
      ],
      "hashtags": [
        "#리코",
        "#클리셰",
        "#불굴"
      ],
      "image": "image/IDOL/IDOL-STL09",
      "rarity": "UR",
      "maxBroadcastSlots": 4,
      "baseViewersPerPrep": 7000,
      "activeCost": 0,
      "active": [
        {
          "id": "a1",
          "timing": "IdolActive",
          "description": "[턴당 1회] 휴식 존의 #리코 캐릭터를 1장 자신 방송 카드 위에 출연시킨다. 그 후 해당 캐릭터 카드의 요구 코스트 절반만큼의 시청자를 상대에게 넘긴다.",
          "ref": "idol.active.callFromRestByTagThenDonateViewers",
          "params": {
            "tag": "#리코"
          }
        }
      ],
      "passive": [
        {
          "id": "p1",
          "timing": "Passive",
          "description": "자신이 플레이하는 #리코 캐릭터는 합방 중에 한하여 체력이 0이 되어도 퇴장당하지 않는다.",
          "ref": "idol.passive.collabNoKOByTag",
          "params": {
            "tag": "#리코"
          }
        }
      ],
      "artVariants": {},
      "frameColor": "#8bdaa5",
      "passiveCondition": "상시"
    },
    {
      "id": "IDOL-STL10",
      "name": "아오쿠모 린",
      "kind": "Idol",
      "charm": [
        "Pure"
      ],
      "hashtags": [
        "#린",
        "#클리셰",
        "#접대"
      ],
      "image": "image/IDOL/IDOL-STL10",
      "rarity": "UR",
      "artVariants": {},
      "maxBroadcastSlots": 5,
      "baseViewersPerPrep": 5000,
      "activeCost": 10000,
      "passive": [
        {
          "id": "p1",
          "timing": "Passive",
          "description": "자신 방송에서 합방하는 #린 캐릭터의 합방 텐션은, 현재 체력만큼 상승한다.",
          "ref": "idol.passive.collabTensionByCurrentHpForTag",
          "params": {
            "tag": "#린"
          }
        }
      ],
      "active": [
        {
          "id": "a1",
          "timing": "IdolActive",
          "description": "[턴당 1회]자신 방송의 캐릭터 1체의 체력을 즉시 완전 회복한다.",
          "ref": "idol.active.fullHealOneControlled",
          "params": {
            "oncePerTurn": true
          }
        }
      ]
    },
    {
      "id": "IDOL-STL04",
      "name": "아라하시 타비",
      "kind": "Idol",
      "charm": [
        "Tricky"
      ],
      "hashtags": [
        "#타비",
        "#유니버스",
        "#출연"
      ],
      "image": "image/IDOL/IDOL-STL04",
      "rarity": "UR",
      "artVariants": {},
      "maxBroadcastSlots": 6,
      "baseViewersPerPrep": 4000,
      "activeCost": 5000,
      "passive": [
        {
          "id": "p1",
          "timing": "Passive",
          "description": "자신의 #뿡댕이 캐릭터는 출연한 턴에 행동할 수 있다.",
          "ref": "idol.passive.allowActionOnAppearByTag",
          "params": {
            "tag": "#뿡댕이"
          }
        }
      ],
      "active": [
        {
          "id": "a1",
          "timing": "IdolActive",
          "description": "[턴당 1회] 덱에서 #타비 카드 한 장을 패에 더한다. 혹은 자신 방송의 #뿡댕이 캐릭터 한 장을 퇴장시키고, #타비 카드와 #뿡댕이 카드를 한 장씩 패에 더할 수 있다.",
          "ref": "idol.active.fetchTabiOrRestBoongAndFetchBoth",
          "params": {
            "tag": "#타비",
            "bunnyTag": "#뿡댕이",
            "maxCount": 1,
            "oncePerTurn": true
          }
        }
      ]
    }
  ],
  "broadcasts": [
    {
      "id": "BRST-STL001",
      "name": "저스트 채팅",
      "kind": "Broadcast",
      "charm": [
        "Free"
      ],
      "image": "image/broadcasts/BRST-STL001",
      "rarity": "R",
      "viewersModifier": 0,
      "effects": [
        {
          "id": "e1",
          "timing": "Always",
          "description": "이 카드는 아무런 효과도 가지지 않습니다.",
          "ref": "",
          "params": {}
        }
      ]
    },
    {
      "id": "BRST-STL003",
      "name": "스텔섭",
      "kind": "Broadcast",
      "charm": [
        "Pure"
      ],
      "image": "image/broadcasts/BRST-STL003",
      "rarity": "R",
      "viewersModifier": 0,
      "effects": [
        {
          "id": "e1",
          "timing": "Always",
          "description": "이 방송 카드 위에는 뒷면 표시로 캐릭터를 출연시킬 수 없습니다.\n이 방송 카드 위에서 합방할 경우, 합방 전에 효과를 사용할 수 없습니다.",
          "ref": "broadcast.always.noFaceDownSummonAndDisablePreCollabEffects",
          "params": {
            "forbidFaceDownSummon": true,
            "disablePreCollabEffects": true
          }
        }
      ]
    },
    {
      "id": "BRST-STL004",
      "name": "생존게임",
      "kind": "Broadcast",
      "charm": [
        "Tricky"
      ],
      "image": "image/broadcasts/BRST-STL004",
      "rarity": "R",
      "viewersModifier": 2000,
      "effects": [
        {
          "id": "e1",
          "timing": "Always",
          "description": "[시청자 증가량 + 2000] 이 카드 위에 있는 동안, 모든 캐릭터 카드는 체력을 1 잃습니다.",
          "ref": "broadcast.always.prepViewersAndOccupantHpDelta",
          "params": {
            "viewersModifier": 2000,
            "hpMaxDelta": -1
          }
        }
      ]
    },
    {
      "id": "BRST-STL005",
      "name": "공포게임",
      "kind": "Broadcast",
      "charm": [
        "Cool",
        "Tricky"
      ],
      "image": "image/broadcasts/BRST-STL005",
      "rarity": "R",
      "viewersModifier": 3000,
      "effects": [
        {
          "id": "e1",
          "timing": "Always",
          "description": "이 카드 위에 캐릭터가 있을 경우, 해당 캐릭터의 플레이어는 아이돌 카드의 액티브 효과를 사용할 수 없습니다. 이 카드 위로 캐릭터가 이동했을 경우, 해당 캐릭터는 다음 턴에 이동할 수 없습니다.",
          "ref": "broadcast.always.disableIdolActiveAndLockMoveOnEnter",
          "params": {
            "disableIdolActiveForOccupantOwner": true,
            "lockMoveOnEnterUntilNextTurn": true
          }
        }
      ]
    },
    {
      "id": "BRST-STL007",
      "name": "커버 송",
      "kind": "Broadcast",
      "charm": [
        "Cool",
        "Pure"
      ],
      "image": "image/broadcasts/BRST-STL007",
      "rarity": "R",
      "viewersModifier": 0,
      "effects": [
        {
          "id": "e1",
          "timing": "Always",
          "description": "이 카드 위에 #파스텔 캐릭터가 있는 경우 1000의 시청자 증가량을 추가로 얻습니다.",
          "ref": "broadcast.always.taggedOccupantPrepViewersBonus",
          "params": {
            "tag": "#파스텔",
            "amount": 1000
          }
        }
      ]
    },
    {
      "id": "BRST-STL008",
      "name": "나락쇼",
      "kind": "Broadcast",
      "charm": [
        "Tricky"
      ],
      "image": "image/broadcasts/BRST-STL008",
      "rarity": "R",
      "viewersModifier": 0,
      "effects": [
        {
          "id": "e1",
          "timing": "Always",
          "description": "이 카드 위에서 캐릭터가 벗어날 경우, 해당 캐릭터의 플레이어는 즉시 1000 시청자를 얻습니다.",
          "ref": "broadcast.always.gainViewersWhenOccupantLeaves",
          "params": {
            "amount": 1000
          }
        }
      ]
    },
    {
      "id": "BRST-STL010",
      "name": "요리 방송",
      "kind": "Broadcast",
      "charm": [
        "Pure"
      ],
      "image": "image/broadcasts/BRST-STL010",
      "rarity": "R",
      "viewersModifier": -1000,
      "effects": [
        {
          "id": "e1",
          "timing": "Always",
          "description": "[시청자 증가량 - 1000] 이 카드 위에서 캐릭터가 회복할 경우, 2의 체력을 추가로 회복합니다.",
          "ref": "broadcast.always.prepViewersAndHealBonus",
          "params": {
            "viewersModifier": -1000,
            "healBonus": 2
          }
        }
      ]
    }
  ],
  "characters": [
    {
      "id": "CHTR-PST001",
      "name": "표독한 뿡댕이",
      "kind": "Character",
      "charm": [
        "Tricky"
      ],
      "hashtags": [
        "#뿡댕이",
        "#파스텔"
      ],
      "image": "image/characters/CHTR-PST001",
      "rarity": "N",
      "artVariants": {},
      "tension": 3,
      "hpMax": 3,
      "appearCost": 5000,
      "effects": [
        {
          "id": "c1",
          "timing": "Passive",
          "description": "이 캐릭터와 인접해 있는 동안 #타비 캐릭터의 합방텐션은 1 감소한다.",
          "ref": "character.passive.adjacentCollabTensionDeltaForTag",
          "params": {
            "tag": "#타비",
            "amount": -1
          }
        }
      ]
    },
    {
      "id": "CHTR-PST002",
      "name": "눈빛이 이상한 뿡댕이",
      "kind": "Character",
      "charm": [
        "Tricky"
      ],
      "hashtags": [
        "#뿡댕이",
        "#파스텔"
      ],
      "image": "image/characters/CHTR-PST002",
      "rarity": "N",
      "artVariants": {},
      "tension": 1,
      "hpMax": 4,
      "appearCost": 6000,
      "activeCost": 4000,
      "effects": [
        {
          "id": "c1",
          "timing": "CharacterActive",
          "description": "[한 턴에 한번]이 캐릭터와 인접한 #타비 캐릭터의 체력을 2 감소시키고 영구적으로 합방텐션을 2 증가시킨다.",
          "ref": "character.active.adjacentHpDownAndTensionUpForTag",
          "params": {
            "tag": "#타비",
            "hp": 2,
            "tensionDelta": 2,
            "oncePerTurn": true
          }
        }
      ]
    },
    {
      "id": "CHTR-PST003",
      "name": "뿡댕이 열사",
      "kind": "Character",
      "charm": [
        "Tricky"
      ],
      "hashtags": [
        "#뿡댕이",
        "#파스텔"
      ],
      "image": "image/characters/CHTR-PST003",
      "rarity": "N",
      "artVariants": {},
      "tension": 2,
      "hpMax": 2,
      "appearCost": 3000,
      "effects": [
        {
          "id": "c1",
          "timing": "Rest",
          "description": "자신의 시청자가 5000 증가한다.",
          "ref": "character.rest.gainViewers",
          "params": {
            "amount": 5000
          }
        }
      ]
    },
    {
      "id": "CHTR-PST004",
      "name": "겁 없는 뿡댕이",
      "kind": "Character",
      "charm": [
        "Free"
      ],
      "hashtags": [
        "#뿡댕이",
        "#파스텔"
      ],
      "image": "image/characters/CHTR-PST004",
      "rarity": "R",
      "artVariants": {},
      "tension": 7,
      "hpMax": 4,
      "appearCost": 5000,
      "effects": [
        {
          "id": "c1",
          "timing": "Rest",
          "description": "자신의 시청자가 10000 감소한다.",
          "ref": "character.rest.loseViewers",
          "params": {
            "amount": 10000
          }
        }
      ]
    },
    {
      "id": "CHTR-PST005",
      "name": "쿠리미 평균",
      "kind": "Character",
      "charm": [
        "Pure"
      ],
      "hashtags": [
        "#쿠리미",
        "#파스텔"
      ],
      "image": "image/characters/CHTR-PST005",
      "rarity": "N",
      "artVariants": {},
      "tension": 2,
      "hpMax": 2,
      "appearCost": 5000,
      "effects": [
        {
          "id": "c1",
          "timing": "Passive",
          "description": "이 캐릭터가 #린 캐릭터와 인접해 있을 경우, 매 턴 2000의 시청자를 추가로 얻는다.",
          "ref": "character.passive.viewersBonusIfAdjacentToTag",
          "params": {
            "tag": "#린",
            "amount": 2000
          }
        }
      ]
    },
    {
      "id": "CHTR-PST006",
      "name": "녹아버린 쿠리미",
      "kind": "Character",
      "charm": [
        "Pure"
      ],
      "hashtags": [
        "#쿠리미",
        "#파스텔"
      ],
      "image": "image/characters/CHTR-PST006",
      "rarity": "N",
      "artVariants": {},
      "tension": 1,
      "hpMax": 3,
      "appearCost": 6000,
      "effects": [
        {
          "id": "c1",
          "timing": "Rest",
          "description": "이 카드가 합방으로 휴식 존에 보내진 경우, 이 카드와 합방한 캐릭터 카드의 합방 텐션을 영구적으로 2 감소시킨다.",
          "ref": "character.rest.reduceOpponentCollabTensionOnCollab",
          "params": {
            "amount": 2
          }
        }
      ]
    },
    {
      "id": "CHTR-PST007",
      "name": "야채 애호가 쿠리미",
      "kind": "Character",
      "charm": [
        "Pure"
      ],
      "hashtags": [
        "#쿠리미",
        "#파스텔"
      ],
      "image": "image/characters/CHTR-PST007",
      "rarity": "N",
      "artVariants": {},
      "tension": 4,
      "hpMax": 4,
      "appearCost": 5000,
      "activeCost": 7000,
      "effects": [
        {
          "id": "c1",
          "timing": "CharacterActive",
          "description": "[한 턴에 한번]방송 중인 #린 캐릭터 1체의 합방 텐션을 영구적으로 2 감소시키고, 체력을 영구적으로 4 증가시킵니다.",
          "ref": "character.active.modifyTaggedOnBoard",
          "params": {
            "tag": "#린",
            "targetOwner": "Any",
            "targetScope": "FieldCharacters",
            "tensionDelta": -2,
            "hpMaxDelta": 4,
            "max": 1,
            "oncePerTurn": true
          }
        }
      ]
    },
    {
      "id": "CHTR-STR001",
      "name": "탐험가 타비",
      "kind": "Character",
      "charm": [
        "Tricky"
      ],
      "hashtags": [
        "#타비",
        "#스텔라",
        "#이동"
      ],
      "image": "image/characters/CHTR-STR001",
      "rarity": "N",
      "artVariants": {},
      "tension": 6,
      "hpMax": 4,
      "appearCost": 10000,
      "effects": [
        {
          "id": "c1",
          "timing": "Passive",
          "description": "이 카드는 한 번에 2거리를 이동할 수 있습니다.",
          "ref": "character.passive.doubleStepMoveNoJump",
          "params": {}
        }
      ]
    },
    {
      "id": "CHTR-STR002",
      "name": "노래하는 탐험가 아라하시 타비",
      "kind": "Character",
      "charm": [
        "Tricky"
      ],
      "hashtags": [
        "#타비",
        "#스텔라",
        "#음악"
      ],
      "image": "image/characters/CHTR-STR002",
      "rarity": "SR",
      "artVariants": {},
      "tension": 8,
      "hpMax": 8,
      "appearCost": 12000,
      "effects": [
        {
          "id": "c1",
          "timing": "OnAppear",
          "description": "덱에서 #타비 #음악 콘텐츠 카드 한 장을 패에 더할 수 있다.",
          "ref": "character.fetchCardsToHandByTags",
          "params": {
            "kind": "Content",
            "allTags": [
              "#타비",
              "#음악"
            ],
            "max": 1
          }
        }
      ]
    },
    {
      "id": "CHTR-STR003",
      "name": "바니걸 타비",
      "kind": "Character",
      "charm": [
        "Tricky"
      ],
      "hashtags": [
        "#타비",
        "#스텔라",
        "#스타"
      ],
      "image": "image/characters/CHTR-STR003",
      "rarity": "UR",
      "artVariants": {},
      "tension": 12,
      "hpMax": 10,
      "appearCost": 30000,
      "effects": [
        {
          "id": "c1",
          "timing": "OnAppear",
          "description": "자신 휴식 존의 #뿡댕이 캐릭터 카드를 최대 세장까지 자신 방송 카드 위에 출연시킬 수 있다.",
          "ref": "character.onAppear.callFromRestByTagToEmptyPlatforms",
          "params": {
            "tag": "#뿡댕이",
            "maxCount": 3,
            "faceUp": true
          }
        }
      ]
    },
    {
      "id": "CHTR-STR004",
      "name": "꼬마 타비",
      "kind": "Character",
      "charm": [
        "Free"
      ],
      "hashtags": [
        "#타비",
        "#스텔라",
        "#꼬마"
      ],
      "image": "image/characters/CHTR-STR004",
      "rarity": "R",
      "artVariants": {},
      "tension": 4,
      "hpMax": 3,
      "appearCost": 5000,
      "effects": [
        {
          "id": "c1",
          "timing": "OnAppear",
          "description": "이 카드가 출연했을 때, 이 카드와 인접한 상대 캐릭터의 합방텐션을 이번 턴 동안 2 감소시킨다.",
          "ref": "character.onAppear.adjacentOppCollabTensionDeltaThisTurn",
          "params": {
            "amount": -2
          }
        }
      ]
    },
    {
      "id": "CHTR-STR005",
      "name": "메이드 린",
      "kind": "Character",
      "charm": [
        "Pure"
      ],
      "hashtags": [
        "#린",
        "#스텔라",
        "#메이드"
      ],
      "image": "image/characters/CHTR-STR005",
      "rarity": "N",
      "artVariants": {},
      "tension": 6,
      "hpMax": 6,
      "appearCost": 7000,
      "activeCost": 6000,
      "effects": [
        {
          "id": "c1",
          "timing": "CharacterActive",
          "description": "[한 턴에 한번] 덱에서 카드 5장을 뒤집습니다. 그 중, #린, #말버릇 콘텐츠 카드가 있는 경우 1장당 1000의 시청자를 추가로 지불하고 패에 더할 수 있습니다. 확인한 카드들은 원하는 순서로 덱의 가장 아래에 넣는다.",
          "ref": "character.active.peekTopAndTakeTaggedContents",
          "params": {
            "reveal": 5,
            "allTags": [
              "#린",
              "#말버릇"
            ],
            "extraCostPer": 1000
          }
        }
      ]
    },
    {
      "id": "CHTR-STR006",
      "name": "가오쿠모 린",
      "kind": "Character",
      "charm": [
        "Pure",
        "Cool"
      ],
      "hashtags": [
        "#린",
        "#스텔라",
        "#가오"
      ],
      "image": "image/characters/CHTR-STR006",
      "rarity": "N",
      "artVariants": {},
      "tension": 2,
      "hpMax": 10,
      "appearCost": 8000,
      "effects": [
        {
          "id": "c1",
          "timing": "Passive",
          "description": "이 캐릭터가 방송에 출연 중일 경우, 해당 방송의 주인의 턴당 시청자 증가량은 1000 감소한다.",
          "ref": "character.passive.reduceOwnerPrepViewers",
          "params": {
            "amount": -1000
          }
        }
      ]
    },
    {
      "id": "CHTR-STR007",
      "name": "아오쿠모 사카밤바스피스 린",
      "kind": "Character",
      "charm": [
        "Pure"
      ],
      "hashtags": [
        "#린",
        "#스텔라",
        "#뇨오"
      ],
      "image": "image/characters/CHTR-STR007",
      "rarity": "N",
      "artVariants": {},
      "tension": 3,
      "hpMax": 6,
      "appearCost": 5000,
      "activeCost": 5000,
      "effects": [
        {
          "id": "c1",
          "timing": "CharacterActive",
          "description": "[한 턴에 한번]효과 발동 시에, 이 카드와 인접해 있는 모든 상대 캐릭터의 합방텐션을 이번 턴 동안 1 감소시킵니다.",
          "ref": "character.active.adjacentOppCollabTensionDeltaThisTurn",
          "params": {
            "amount": -1,
            "oncePerTurn": true
          }
        }
      ]
    },
    {
      "id": "CHTR-STR008",
      "name": "노래하는 메이드 아오쿠모 린",
      "kind": "Character",
      "charm": [
        "Pure"
      ],
      "hashtags": [
        "#린",
        "#스텔라",
        "#음악"
      ],
      "image": "image/characters/CHTR-STR008",
      "rarity": "SR",
      "artVariants": {},
      "tension": 8,
      "hpMax": 8,
      "appearCost": 15000,
      "activeCost": 5000,
      "effects": [
        {
          "id": "c1",
          "timing": "CharacterActive",
          "description": "[한 턴에 한번]패를 한장 버린다. 덱에서 #음악 콘텐츠 카드 한장을 패에 넣는다",
          "ref": "character.active.discardOneThenFetchContentByTagFromDeck",
          "params": {
            "tag": "#음악",
            "oncePerTurn": true
          }
        }
      ]
    },
    {
      "id": "CHTR-STR009",
      "name": "여고생 린",
      "kind": "Character",
      "charm": [
        "Pure"
      ],
      "hashtags": [
        "#린",
        "#스텔라",
        "#스타"
      ],
      "image": "image/characters/CHTR-STR009",
      "rarity": "UR",
      "artVariants": {},
      "tension": 3,
      "hpMax": 12,
      "appearCost": 30000,
      "activeCost": 10000,
      "effects": [
        {
          "id": "c1",
          "timing": "CharacterActive",
          "description": "[한 턴에 한번] 상대 방송에 출연 중인 캐릭터 1체를 이 카드가 출연 중인 방송으로 이동시킵니다.",
          "ref": "character.active.forceBattleTargetAnywhere",
          "params": {
            "oncePerTurn": true
          }
        }
      ]
    },
    {
      "id": "CHTR-STR010",
      "name": "린아가",
      "kind": "Character",
      "charm": [
        "Free"
      ],
      "hashtags": [
        "#린",
        "#스텔라",
        "#꼬마"
      ],
      "image": "image/characters/CHTR-STR010",
      "rarity": "R",
      "artVariants": {},
      "tension": 4,
      "hpMax": 3,
      "appearCost": 5000,
      "effects": [
        {
          "id": "c1",
          "timing": "Rest",
          "description": "자신의 덱에서 #음식 콘텐츠 카드 한장을 패에 더합니다.",
          "ref": "character.fetchCardsToHandByTags",
          "params": {
            "kind": "Content",
            "allTags": [
              "#음식"
            ],
            "max": 1
          }
        }
      ]
    },
    {
      "id": "CHTR-STR011",
      "name": "웃음을 노래하는 용사 유즈하 리코",
      "kind": "Character",
      "charm": [
        "Lovely"
      ],
      "image": "image/characters/CHTR-STR011",
      "rarity": "N",
      "hashtags": [
        "#리코",
        "#음악",
        "#미소"
      ],
      "artVariants": {},
      "tension": 4,
      "hpMax": 8,
      "appearCost": 15000,
      "effects": [
        {
          "id": "c1",
          "timing": "Rest",
          "description": "[한 턴에 한번] 덱 혹은 휴식존에서 에서 #리코, #음악 카드를 패에 넣습니다.",
          "ref": "character.rest.fetchRicoMusicFromDeckOrRest",
          "params": {}
        }
      ]
    }
  ],
  "contents": [
    {
      "id": "CNTS-STR001",
      "name": "왜 말을 그렇게 해 ;ㅁ;",
      "kind": "Content",
      "charm": [
        "Tricky"
      ],
      "hashtags": [
        "#타비",
        "#뿡댕이",
        "#눅눅"
      ],
      "image": "image/contents/CNTS-STR001",
      "rarity": "R",
      "artVariants": {},
      "contentType": "Instant",
      "cost": 10000,
      "effects": [
        {
          "id": "ct1",
          "timing": "Content",
          "description": "이 턴 중, 자신의 #뿡댕이 캐릭터의 모든 부정적인 효과를 거꾸로 적용한다.",
          "ref": "content.invertNegativeAmountForTagThisTurn",
          "params": {
            "tag": "#뿡댕이"
          }
        }
      ]
    },
    {
      "id": "CNTS-STR002",
      "name": "모험가의 나침반",
      "kind": "Content",
      "charm": [
        "Free"
      ],
      "hashtags": [
        "#타비",
        "#이동",
        "#잡화"
      ],
      "image": "image/contents/CNTS-STR002",
      "rarity": "R",
      "artVariants": {},
      "contentType": "Instant",
      "cost": 5000,
      "effects": [
        {
          "id": "ct1",
          "timing": "Content",
          "description": "자신 캐릭터 한 체를, 비어있는 방송 카드 위로 이동한다. #타비 캐릭터를 이동할 경우, 상대 캐릭터가 있는 방송 카드 위로 이동할 수도 있다.",
          "ref": "content.moveOwnCharToEmptyOrBattleIfTagged",
          "params": {
            "tag": "#타비"
          }
        }
      ]
    },
    {
      "id": "CNTS-STR003",
      "name": "모라하지마",
      "kind": "Content",
      "charm": [
        "Tricky"
      ],
      "hashtags": [
        "#타비",
        "#유행어",
        "#무효화"
      ],
      "image": "image/contents/CNTS-STR003",
      "rarity": "R",
      "artVariants": {},
      "contentType": "Lasting",
      "cost": 10000,
      "effects": [
        {
          "id": "ct1",
          "timing": "Content",
          "description": "#타비 캐릭터가 출연 중인 카드 위에 발동할 수 있다. 이 카드가 방송 카드 위에 있는 동안, 같은 방송 카드 위의 캐릭터는 이동할 수 없으며, 퇴장 당하지 않는다. 이 카드는 다음 턴의 방송 종료 페이즈에 휴식존으로 보내진다.",
          "ref": "content.lockBroadcastIdNoMoveNoKOUntilNextEnd",
          "params": {
            "requireTag": "#타비"
          }
        }
      ]
    },
    {
      "id": "CNTS-STR004",
      "name": "안녕 뿡빵띠",
      "kind": "Content",
      "charm": [
        "Tricky"
      ],
      "hashtags": [
        "#타비",
        "#뿡댕이",
        "#서치"
      ],
      "image": "image/contents/CNTS-STR004",
      "rarity": "R",
      "artVariants": {},
      "contentType": "Instant",
      "cost": 3000,
      "effects": [
        {
          "id": "ct1",
          "timing": "Content",
          "description": "덱 위에서 카드를 5장 뒤집어서, 상대와 확인한다. 그 중 #뿡댕이 캐릭터 카드 한 장을 패에 더할 수 있다. #뿡댕이 카드가 없는 경우, 확인한 카드들은 원하는 순서로 덱의 가장 아래에 넣는다. ",
          "ref": "content.peekTopAndTakeTaggedCharacterOrBottom",
          "params": {
            "reveal": 5,
            "kind": "Character",
            "tag": "#뿡댕이"
          }
        }
      ]
    },
    {
      "id": "CNTS-STR005",
      "name": "여로",
      "kind": "Content",
      "charm": [
        "Tricky"
      ],
      "hashtags": [
        "#타비",
        "#음악",
        "#합방"
      ],
      "image": "image/contents/CNTS-STR005",
      "rarity": "R",
      "artVariants": {},
      "contentType": "Collab",
      "cost": 7000,
      "effects": [
        {
          "id": "ct1",
          "timing": "PostCollab",
          "description": "자신 #타비 캐릭터의 합방 후에 발동할 수 있다. 방송에 출연 중인 모든 #뿡댕이 캐릭터의 방송텐션과 체력 수치를, 각각 #타비 캐릭터의 방송텐션과 체력 수치에 더한 후 합방을 한번 더 시행한다. ",
          "ref": "content.postCollabTabiBoostAndRebattle",
          "params": {
            "tabiTag": "#타비",
            "bunnyTag": "#뿡댕이"
          }
        }
      ]
    },
    {
      "id": "CNTS-STR006",
      "name": "Stars Align",
      "kind": "Content",
      "charm": [
        "Free"
      ],
      "hashtags": [
        "#유니버스",
        "#음악",
        "#드로우"
      ],
      "image": "image/contents/CNTS-STR006",
      "rarity": "R",
      "artVariants": {},
      "contentType": "Instant",
      "cost": 0,
      "effects": [
        {
          "id": "ct1",
          "timing": "Content",
          "description": "상대보다 시청자가 적을 때만 사용 가능. (유니버스 전용) 손패 전부를 덱으로 되돌려 셔플 후 같은 수만큼 드로우한다.",
          "ref": "content.redrawIfBehindAndUniverseOnly",
          "params": {}
        }
      ]
    },
    {
      "id": "CNTS-STR007",
      "name": "저 타빈데요오",
      "kind": "Content",
      "charm": [
        "Tricky"
      ],
      "hashtags": [
        "#밈",
        "#이동",
        "#다라이"
      ],
      "image": "image/contents/CNTS-STR007",
      "rarity": "R",
      "artVariants": {},
      "contentType": "Instant",
      "cost": 6000,
      "effects": [
        {
          "id": "ct1",
          "timing": "Content",
          "description": "상대방이 컨트롤하는 뒷면 표시 캐릭터 카드 한 장을 골라 앞면 표시로한다. 상대방은 두배의 시청자 코스트를 지불하고 해당 카드를 플립 소환 하거나, 혹은 지불하지 않고 휴식 존으로 보내야 한다.",
          "ref": "content.forceOpponentFlipOrSack",
          "params": {}
        }
      ]
    },
    {
      "id": "CNTS-STR008",
      "name": "누룽지",
      "kind": "Content",
      "charm": [
        "Free"
      ],
      "hashtags": [
        "#음식",
        "#회복"
      ],
      "image": "image/contents/CNTS-STR008",
      "rarity": "R",
      "artVariants": {},
      "contentType": "Collab",
      "cost": 5000,
      "effects": [
        {
          "id": "ct1",
          "timing": "PostCollab",
          "description": "합방 후에 사용할 수 있습니다. 자신 캐릭터의 체력을 3 회복한다.",
          "ref": "content.postCollabHealOwnParticipant",
          "params": {
            "amount": 3
          }
        }
      ]
    },
    {
      "id": "CNTS-STR009",
      "name": "채팅 밴",
      "kind": "Content",
      "charm": [
        "Free"
      ],
      "hashtags": [
        "#방송규칙"
      ],
      "image": "image/contents/CNTS-STR009",
      "rarity": "R",
      "artVariants": {},
      "contentType": "Instant",
      "cost": 6000,
      "effects": [
        {
          "id": "ct1",
          "timing": "Content",
          "description": "방송에 출연 중인 캐릭터 1체를 지정하고 발동합니다. 해당 캐릭터는 이 턴 중, 합방 중에 사용 가능한 효과를 사용할 수 없습니다.",
          "ref": "content.silenceCharacterCollabThisTurn",
          "params": {}
        }
      ]
    },
    {
      "id": "CNTS-STR010",
      "name": "빙하기",
      "kind": "Content",
      "charm": [
        "Free"
      ],
      "hashtags": [
        "#방송규칙"
      ],
      "image": "image/contents/CNTS-STR010",
      "rarity": "R",
      "artVariants": {},
      "contentType": "Instant",
      "cost": 10000,
      "effects": [
        {
          "id": "ct1",
          "timing": "Content",
          "description": "방송 중인 장기 컨텐츠를 모두 휴식 존으로 보냅니다.",
          "ref": "content.removeAllLastingContentsOnBoard",
          "params": {}
        }
      ]
    },
    {
      "id": "CNTS-STR011",
      "name": "쿠모린",
      "kind": "Content",
      "charm": [
        "Pure"
      ],
      "hashtags": [
        "#린",
        "#말버릇"
      ],
      "image": "image/contents/CNTS-STR011",
      "rarity": "R",
      "artVariants": {},
      "contentType": "Instant",
      "cost": 13000,
      "effects": [
        {
          "id": "ct1",
          "timing": "Content",
          "description": "상대 손패에서 카드 한 장을 고릅니다. 그 카드가 캐릭터 카드일 경우, 상대는 두 배의 코스트를 지불하고 그 캐릭터를 출연시켜야 합니다. 출연시킬 수 없을 경우 그 카드를 휴식 존으로 보냅니다.",
          "ref": "content.forceOpponentSummonOrSackFromHand",
          "params": {}
        }
      ]
    },
    {
      "id": "CNTS-STR012",
      "name": "뇨오오오",
      "kind": "Content",
      "charm": [
        "Pure"
      ],
      "hashtags": [
        "#린",
        "#말버릇"
      ],
      "image": "image/contents/CNTS-STR012",
      "rarity": "R",
      "artVariants": {},
      "contentType": "Instant",
      "cost": 3000,
      "effects": [
        {
          "id": "ct1",
          "timing": "Content",
          "description": "덱에서 카드 두장을 뽑습니다, 그 후 패에서 카드 두장을 고르고 버립니다.",
          "ref": "content.drawThenDiscard",
          "params": {
            "draw": 2,
            "discard": 2
          }
        }
      ]
    },
    {
      "id": "CNTS-STR013",
      "name": "끼요오오!!! 아파요오옥!!!!!",
      "kind": "Content",
      "charm": [
        "Pure"
      ],
      "hashtags": [
        "#린",
        "#말버릇"
      ],
      "image": "image/contents/CNTS-STR013",
      "rarity": "R",
      "artVariants": {},
      "contentType": "Collab",
      "cost": 6000,
      "effects": [
        {
          "id": "ct1",
          "timing": "PostCollab",
          "description": "합방 후에 사용할 수 있습니다. 상대 캐릭터는 다음 턴 까지, 합방을 할 수 없습니다.",
          "ref": "content.forbidOpponentAttackUntilNextTurn",
          "params": {}
        }
      ]
    },
    {
      "id": "CNTS-STR014",
      "name": "Our Tales",
      "kind": "Content",
      "charm": [
        "Free"
      ],
      "hashtags": [
        "#클리셰",
        "#음악"
      ],
      "image": "image/contents/CNTS-STR014",
      "rarity": "R",
      "artVariants": {},
      "contentType": "Collab",
      "cost": 0,
      "effects": [
        {
          "id": "ct1",
          "timing": "PreCollab",
          "description": "휴식 존에 5장 이상의 캐릭터 카드가 있을 경우에만 사용할 수 있다. 이 카드는 #클리셰만 사용할 수 있습니다. 현재 시청자를 모두 소모합니다. 소모한 시청자 1000 당, 1의 합방 텐션과 체력을 얻습니다. 합방 종료 후 남은 체력을 모두 잃고, 잃은 체력 1당 1000의 시청자를 얻습니다.",
          "ref": "content.collabClicheSpendBuffRefund",
          "params": {
            "tag": "#클리셰"
          }
        }
      ]
    },
    {
      "id": "CNTS-STR015",
      "name": "빠빠 빠빠빠빠 빠빠빠빠",
      "kind": "Content",
      "charm": [
        "Pure"
      ],
      "hashtags": [
        "#린",
        "#음악"
      ],
      "image": "image/contents/CNTS-STR015",
      "rarity": "R",
      "artVariants": {},
      "contentType": "Lasting",
      "cost": 8000,
      "effects": [
        {
          "id": "ct1",
          "timing": "Content",
          "description": "이 카드가 설치된 방송에 출연 중인 #린 캐릭터의 합방텐션과 체력은 1 상승합니다.",
          "ref": "content.lasting.buffTagTensionAndHp",
          "params": {
            "tag": "#린",
            "tension": 1,
            "hp": 1
          }
        }
      ]
    },
    {
      "id": "CNTS-STR016",
      "name": "특제 오므라이스",
      "kind": "Content",
      "charm": [
        "Free"
      ],
      "hashtags": [
        "#음식",
        "#자원"
      ],
      "image": "image/contents/CNTS-STR016",
      "rarity": "R",
      "artVariants": {},
      "contentType": "Instant",
      "cost": 6000,
      "effects": [
        {
          "id": "ct1",
          "timing": "Content",
          "description": "휴식 존에서 최대 3장의 카드를 덱으로 되돌릴 수 있습니다.",
          "ref": "content.returnUpToNFromRestToDeck",
          "params": {
            "max": 3
          }
        }
      ]
    },
    {
      "id": "CNTS-STR017",
      "name": "Maid My Way",
      "kind": "Content",
      "charm": [
        "Pure"
      ],
      "image": "image/contents/CNTS-STR017",
      "rarity": "R",
      "hashtags": [
        "#린",
        "#음악",
        "#광기"
      ],
      "artVariants": {},
      "cost": 8000,
      "contentType": "Instant",
      "effects": [
        {
          "id": "ct1",
          "timing": "Content",
          "description": "자신 방송에 출연 중인 상대 캐릭터 카드 한 장을 대상으로 발동할 수 있습니다. 이번 턴 동안, 그 카드의 컨트롤을 얻습니다.",
          "ref": "content.takeControlOnOwnBroadcast",
          "params": {
            "durationTurns": 1
          }
        }
      ]
    },
    {
      "id": "CNTS-STR018",
      "name": "악당 주의보",
      "kind": "Content",
      "charm": [
        "Lovely"
      ],
      "image": "image/contents/CNTS-STR018",
      "rarity": "R",
      "hashtags": [
        "#리코",
        "#음악",
        "#차단"
      ],
      "artVariants": {},
      "cost": 20000,
      "contentType": "Collab",
      "effects": [
        {
          "id": "ct1",
          "timing": "PreCollab",
          "description": "자신이 수비하는 경우에만 발동할 수 있습니다. 합방을 신청한 상대 캐릭터를 파괴합니다.",
          "ref": "content.preCollab.destroyAttacker",
          "params": {}
        }
      ]
    }
  ]
}
;
