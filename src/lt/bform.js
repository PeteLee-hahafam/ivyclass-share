/* 레벨테스트 7판 확인 문항 (B형). docs/RULES.md 2026-12-20 00:42, docs/review/curriculum/LT-OBJECTIVE.md
   단계 찾기가 끝난 뒤 찾은 레벨 L과 L+1, L-1에서 한 묶음씩 더 봐요. 같은 단계의 A형(core.js LT_GBANK, LT_BANK, LT_LBANK)과
   같은 기준(문법 항목, 지문 길이 ±15%, 읽기 지수 ±1, 듣기 형식과 재생 횟수)으로 따로 만들었어요.
   mis: 오답 보기 번호(0부터) → 오개념 이름 (mis.js LT_MIS_HELP 에 쉬운 말과 할 일이 있어요). 문법 11~12단계는 ①~⑤ 어법 문항이에요. */
export const LT_BFORM = {
  gram: {
    1: {
      items: [
        {"pt": "a / an", "q": "I want ___ egg.", "opts": ["an", "a", "two"], "a": 0, "why": "egg는 모음 소리로 시작해서 an을 써요.", "mis": {"1": "a/an 구별(모음 소리) 못함", "2": "단수·복수(하나·여럿) 구별 못함"}},
        {"pt": "명사의 복수형", "q": "I have five ___.", "opts": ["ball", "a ball", "balls"], "a": 2, "why": "five(다섯) 뒤에는 여럿을 나타내는 balls.", "mis": {"0": "단수·복수(하나·여럿) 구별 못함", "1": "단수·복수(하나·여럿) 구별 못함"}},
        {"pt": "this / these", "q": "___ are my shoes.", "opts": ["This", "These", "It"], "a": 1, "why": "shoes는 여럿이고 are가 있어서 These.", "mis": {"0": "단수·복수(하나·여럿) 구별 못함", "2": "단수·복수(하나·여럿) 구별 못함"}},
        {"pt": "명사의 복수형 (-es)", "q": "I see two ___.", "opts": ["buses", "bus", "buss"], "a": 0, "why": "bus처럼 s로 끝나는 말은 -es를 붙여요: buses.", "mis": {"1": "단수·복수(하나·여럿) 구별 못함", "2": "-es/-ies 붙이는 철자 규칙 모름"}},
        {"pt": "a / an", "q": "That is ___ bag.", "opts": ["an", "two", "a"], "a": 2, "why": "bag은 자음 소리로 시작해서 a를 써요.", "mis": {"0": "a/an 구별(모음 소리) 못함", "1": "단수·복수(하나·여럿) 구별 못함"}},
      ],
    },
    2: {
      items: [
        {"pt": "be동사 am, is, are", "q": "We ___ in the same class.", "opts": ["is", "are", "am"], "a": 1, "why": "We(우리) 다음에는 are.", "mis": {"0": "주어에 맞는 be동사·do/does 혼동", "2": "주어에 맞는 be동사·do/does 혼동"}},
        {"pt": "be동사 am, is, are", "q": "My mom ___ a teacher.", "opts": ["is", "am", "are"], "a": 0, "why": "My mom(한 사람) 다음에는 is.", "mis": {"1": "주어에 맞는 be동사·do/does 혼동", "2": "주어에 맞는 be동사·do/does 혼동"}},
        {"pt": "be동사 부정문", "q": "I ___ not sleepy.", "opts": ["is", "am", "are"], "a": 1, "why": "I 다음에는 am. 부정문은 am 뒤에 not을 써요.", "mis": {"0": "주어에 맞는 be동사·do/does 혼동", "2": "주어에 맞는 be동사·do/does 혼동"}},
        {"pt": "be동사 의문문", "q": "___ you ready?", "opts": ["Is", "Am", "Are"], "a": 2, "why": "you를 묻는 의문문은 Are로 시작해요.", "mis": {"0": "주어에 맞는 be동사·do/does 혼동", "1": "주어에 맞는 be동사·do/does 혼동"}},
        {"pt": "be동사 의문문의 대답", "q": "Is it your bag? — No, it ___.", "opts": ["isn't", "aren't", "am not"], "a": 0, "why": "Is it ~?에 '아니'라고 대답할 때는 No, it isn't.", "mis": {"1": "주어에 맞는 be동사·do/does 혼동", "2": "주어에 맞는 be동사·do/does 혼동"}},
      ],
    },
    3: {
      items: [
        {"pt": "3인칭 단수 현재 (-es)", "q": "My dad ___ the dishes after dinner.", "opts": ["wash", "washes", "washs", "washing"], "a": 1, "why": "My dad(3인칭 단수) + 현재. sh로 끝나는 말은 -es: washes.", "mis": {"0": "3인칭 단수 -s 빠뜨림", "2": "-es/-ies 붙이는 철자 규칙 모름", "3": "be동사 없이 -ing만 씀"}},
        {"pt": "일반동사 의문문", "q": "___ you like ice cream?", "opts": ["Do", "Does", "Are", "Is"], "a": 0, "why": "you + 일반동사(like) 의문문 → Do ~ like?", "mis": {"1": "주어에 맞는 be동사·do/does 혼동", "2": "be동사와 일반동사 쓰임 혼동", "3": "be동사와 일반동사 쓰임 혼동"}},
        {"pt": "일반동사 부정문 (3인칭 단수)", "q": "Minho ___ have a pet.", "opts": ["don't", "isn't", "not", "doesn't"], "a": 3, "why": "Minho(3인칭 단수) + 일반동사 부정 → doesn't + 동사원형.", "mis": {"0": "주어에 맞는 be동사·do/does 혼동", "1": "be동사와 일반동사 쓰임 혼동", "2": "부정·의문·명령문 만드는 법 모름"}},
        {"pt": "3인칭 단수 현재 (have → has)", "q": "She ___ long hair.", "opts": ["have", "haves", "has", "having"], "a": 2, "why": "She(3인칭 단수) + 현재. have는 has로 바뀌어요.", "mis": {"0": "3인칭 단수 -s 빠뜨림", "1": "불규칙 동사 has 형태 모름", "3": "be동사 없이 -ing만 씀"}},
        {"pt": "일반동사 의문문의 대답", "q": "Does he walk to school? — Yes, he ___.", "opts": ["does", "do", "is", "are"], "a": 0, "why": "Does he ~?에 대답할 때는 Yes, he does.", "mis": {"1": "주어에 맞는 be동사·do/does 혼동", "2": "be동사와 일반동사 쓰임 혼동", "3": "be동사와 일반동사 쓰임 혼동"}},
      ],
    },
    4: {
      items: [
        {"pt": "현재진행형", "q": "Listen! Mina ___ a song now.", "opts": ["sings", "is singing", "is sing", "are singing"], "a": 1, "why": "Listen!, now → 지금 하고 있는 일. Mina(한 사람) → is singing.", "mis": {"0": "시간 표현에 맞는 시제를 못 고름", "2": "be동사와 일반동사 쓰임 혼동", "3": "주어에 맞는 be동사·do/does 혼동"}},
        {"pt": "조동사 부정 (can't) + 동사원형", "q": "My little brother can't ___ yet.", "opts": ["read", "reads", "reading", "to read"], "a": 0, "why": "can't 뒤에도 동사원형: can't read.", "mis": {"1": "조동사(will 등) 뒤 동사원형 모름", "2": "조동사(will 등) 뒤 동사원형 모름", "3": "조동사(will 등) 뒤 동사원형 모름"}},
        {"pt": "명령문 (동사원형)", "q": "___ the door, please.", "opts": ["Opens", "Opening", "Open", "To open"], "a": 2, "why": "명령문은 동사원형으로 시작해요: Open the door.", "mis": {"0": "부정·의문·명령문 만드는 법 모름", "1": "부정·의문·명령문 만드는 법 모름", "3": "부정·의문·명령문 만드는 법 모름"}},
        {"pt": "부정 명령문 (be동사)", "q": "___ late for school.", "opts": ["Not be", "Doesn't be", "Don't", "Don't be"], "a": 3, "why": "late(늦은)는 형용사라서 be가 필요해요. '~하지 마라' → Don't be late.", "mis": {"0": "부정·의문·명령문 만드는 법 모름", "1": "주어에 맞는 be동사·do/does 혼동", "2": "be동사와 일반동사 쓰임 혼동"}},
        {"pt": "현재진행형 부정문", "q": "Tom ___ sleeping now.", "opts": ["doesn't", "isn't", "don't", "not"], "a": 1, "why": "현재진행형(be + -ing)의 부정은 be동사 뒤에 not: isn't sleeping.", "mis": {"0": "be동사와 일반동사 쓰임 혼동", "2": "주어에 맞는 be동사·do/does 혼동", "3": "부정·의문·명령문 만드는 법 모름"}},
      ],
    },
    5: {
      items: [
        {"pt": "규칙 과거형", "q": "I ___ my room last night.", "opts": ["clean", "cleans", "cleaned", "cleaning"], "a": 2, "why": "last night → 과거. clean의 과거는 -ed를 붙여 cleaned.", "mis": {"0": "시간 표현에 맞는 시제를 못 고름", "1": "시간 표현에 맞는 시제를 못 고름", "3": "be동사 없이 -ing만 씀"}},
        {"pt": "be동사 과거 (was)", "q": "It ___ very cold yesterday.", "opts": ["is", "was", "were", "are"], "a": 1, "why": "yesterday → 과거. It 다음 be동사 과거는 was.", "mis": {"0": "시간 표현에 맞는 시제를 못 고름", "2": "주어에 맞는 be동사·do/does 혼동", "3": "시간 표현에 맞는 시제를 못 고름"}},
        {"pt": "과거 부정문", "q": "She ___ come to school last Friday.", "opts": ["didn't", "doesn't", "don't", "wasn't"], "a": 0, "why": "last Friday → 과거. 일반동사 과거 부정은 didn't + 동사원형.", "mis": {"1": "시간 표현에 맞는 시제를 못 고름", "2": "시간 표현에 맞는 시제를 못 고름", "3": "be동사와 일반동사 쓰임 혼동"}},
        {"pt": "비교급 (불규칙 good - better)", "q": "Your idea is ___ than mine.", "opts": ["good", "best", "more good", "better"], "a": 3, "why": "than이 있으면 비교급. good의 비교급은 better예요.", "mis": {"0": "비교·최상급 신호(than 등)를 못 봄", "1": "비교급과 최상급 혼동", "2": "비교급·최상급 만드는 형태 모름"}},
        {"pt": "비교급 (자음 겹치기 -er)", "q": "An elephant is ___ than a dog.", "opts": ["big", "biger", "bigger", "biggest"], "a": 2, "why": "than → 비교급. big은 g를 한 번 더 쓰고 -er: bigger.", "mis": {"0": "비교·최상급 신호(than 등)를 못 봄", "1": "비교급·최상급 만드는 형태 모름", "3": "비교급과 최상급 혼동"}},
      ],
    },
    6: {
      items: [
        {"pt": "접속사 so", "q": "I was tired, ___ I went to bed early.", "opts": ["because", "so", "but", "or"], "a": 1, "why": "피곤했다 → 그래서(결과) 일찍 잤다 → so.", "mis": {"0": "접속사 뜻(이유·결과·대조) 혼동", "2": "접속사 뜻(이유·결과·대조) 혼동", "3": "접속사 뜻(이유·결과·대조) 혼동"}},
        {"pt": "접속사 but", "q": "He is small, ___ he is very strong.", "opts": ["so", "because", "or", "but"], "a": 3, "why": "작다 ↔ 아주 힘이 세다(반대되는 내용) → but.", "mis": {"0": "접속사 뜻(이유·결과·대조) 혼동", "1": "접속사 뜻(이유·결과·대조) 혼동", "2": "접속사 뜻(이유·결과·대조) 혼동"}},
        {"pt": "최상급 (most + 원급)", "q": "Of all the movies this year, this one was the ___.", "opts": ["most exciting", "more exciting", "most excitingest", "exciting"], "a": 0, "why": "Of all the movies(올해 모든 영화 중에서) → 최상급. 긴 말은 most + 원급: the most exciting.", "mis": {"1": "비교급과 최상급 혼동", "2": "비교급·최상급 만드는 형태 모름", "3": "비교·최상급 신호(than 등)를 못 봄"}},
        {"pt": "미래 (will + 동사원형)", "q": "It will ___ sunny tomorrow.", "opts": ["is", "being", "was", "be"], "a": 3, "why": "will 뒤에는 동사원형. be동사의 원형은 be: will be.", "mis": {"0": "조동사(will 등) 뒤 동사원형 모름", "1": "조동사(will 등) 뒤 동사원형 모름", "2": "시간 표현에 맞는 시제를 못 고름"}},
        {"pt": "미래 (be going to)", "q": "We are going ___ a movie this weekend.", "opts": ["watch", "watching", "to watch", "to watching"], "a": 2, "why": "this weekend → 미래. be going to + 동사원형: are going to watch.", "mis": {"0": "조동사(will 등) 뒤 동사원형 모름", "1": "조동사(will 등) 뒤 동사원형 모름", "3": "동사를 명사처럼 쓰는 형태(to·-ing) 모름"}},
      ],
    },
    7: {
      items: [
        {"pt": "동명사 (전치사 뒤)", "q": "Thank you for ___ me.", "opts": ["help", "helping", "to help", "helped"], "a": 1, "why": "전치사(for) 뒤에는 동명사: for helping.", "mis": {"0": "동사를 명사처럼 쓰는 형태(to·-ing) 모름", "2": "동사를 명사처럼 쓰는 형태(to·-ing) 모름", "3": "동사를 명사처럼 쓰는 형태(to·-ing) 모름"}},
        {"pt": "동명사 주어", "q": "___ vegetables is good for your health.", "opts": ["Eating", "Eat", "Eats", "Ate"], "a": 0, "why": "'채소를 먹는 것'이 주어 → 동명사 Eating.", "mis": {"1": "동사를 명사처럼 쓰는 형태(to·-ing) 모름", "2": "동사를 명사처럼 쓰는 형태(to·-ing) 모름", "3": "동사를 명사처럼 쓰는 형태(to·-ing) 모름"}},
        {"pt": "감각동사 + 형용사 (look)", "q": "You look ___ today.", "opts": ["happily", "to happy", "happy", "happiness"], "a": 2, "why": "look(~해 보이다) 뒤에는 형용사 happy.", "mis": {"0": "보어 자리에 형용사를 쓰는 걸 모름", "1": "보어 자리에 형용사를 쓰는 걸 모름", "3": "보어 자리에 형용사를 쓰는 걸 모름"}},
        {"pt": "to부정사 (decide to)", "q": "They decided ___ the bus.", "opts": ["take", "taking", "to taking", "to take"], "a": 3, "why": "decide는 to부정사를 목적어로 써요: decided to take.", "mis": {"0": "동사를 명사처럼 쓰는 형태(to·-ing) 모름", "1": "동사에 맞는 목적어(to부정사·동명사) 혼동", "2": "동사를 명사처럼 쓰는 형태(to·-ing) 모름"}},
        {"pt": "동명사 (practice -ing)", "q": "I practice ___ the guitar every day.", "opts": ["playing", "to play", "play", "played"], "a": 0, "why": "practice는 동명사를 목적어로 써요: practice playing.", "mis": {"1": "동사에 맞는 목적어(to부정사·동명사) 혼동", "2": "동사를 명사처럼 쓰는 형태(to·-ing) 모름", "3": "동사를 명사처럼 쓰는 형태(to·-ing) 모름"}},
      ],
    },
    8: {
      items: [
        {"pt": "현재완료 (완료: just)", "q": "I have just ___ my lunch.", "opts": ["finish", "finishing", "finished", "to finish"], "a": 2, "why": "have just + p.p. → 막 ~했다: have just finished.", "mis": {"0": "현재완료 형태·쓰임 모름", "1": "현재완료 형태·쓰임 모름", "3": "현재완료 형태·쓰임 모름"}},
        {"pt": "수동태 (현재)", "q": "English ___ in many countries.", "opts": ["speaks", "is spoken", "is speaking", "spoken"], "a": 1, "why": "영어는 '말해지는' 것 → 수동태 be + p.p.: is spoken.", "mis": {"0": "능동·수동(-ing/p.p.) 구별 못함", "2": "능동·수동(-ing/p.p.) 구별 못함", "3": "능동·수동(-ing/p.p.) 구별 못함"}},
        {"pt": "소유격 관계대명사 whose", "q": "I know a girl ___ father is a pilot.", "opts": ["who", "which", "whom", "whose"], "a": 3, "why": "a girl의 아버지(소유) → whose + 명사.", "mis": {"0": "관계대명사(who·which·whose) 혼동", "1": "관계대명사(who·which·whose) 혼동", "2": "관계대명사(who·which·whose) 혼동"}},
        {"pt": "현재완료 (계속: for)", "q": "We ___ each other for five years.", "opts": ["have known", "know", "has known", "have know"], "a": 0, "why": "for five years(5년 동안, 지금까지) → have known.", "mis": {"1": "현재완료 형태·쓰임 모름", "2": "현재완료 형태·쓰임 모름", "3": "현재완료 형태·쓰임 모름"}},
        {"pt": "수동태 (by + 행위자)", "q": "This picture was ___ by my sister.", "opts": ["drew", "drawn", "draw", "drawing"], "a": 1, "why": "그림은 '그려진' 것 → was + p.p.: was drawn.", "mis": {"0": "능동·수동(-ing/p.p.) 구별 못함", "2": "능동·수동(-ing/p.p.) 구별 못함", "3": "능동·수동(-ing/p.p.) 구별 못함"}},
      ],
    },
    9: {
      items: [
        {"pt": "관계대명사 what (목적어)", "q": "This is not ___ I ordered.", "opts": ["that", "which", "what", "who"], "a": 2, "why": "'내가 주문한 것' → what(~하는 것). 앞에 꾸밀 명사가 없어요.", "mis": {"0": "what(~하는 것) 쓰임 모름", "1": "what(~하는 것) 쓰임 모름", "3": "관계대명사(who·which·whose) 혼동"}},
        {"pt": "가정법 과거 (주절)", "q": "If I had a lot of money, I ___ a big house.", "opts": ["will buy", "would buy", "would bought", "bought"], "a": 1, "why": "If + 과거(had) → 지금 사실과 반대 → would + 동사원형.", "mis": {"0": "가정법 시제 형태 모름", "2": "가정법 시제 형태 모름", "3": "가정법 시제 형태 모름"}},
        {"pt": "간접의문문 (what time)", "q": "I don't know what time ___.", "opts": ["it is", "is it", "does it", "it does"], "a": 0, "why": "문장 안의 의문문은 의문사 + 주어 + 동사: what time it is.", "mis": {"1": "간접의문문(의문사·if절) 형태 모름", "2": "간접의문문(의문사·if절) 형태 모름", "3": "간접의문문(의문사·if절) 형태 모름"}},
        {"pt": "간접의문문 (how)", "q": "Please tell me how ___ to the station.", "opts": ["can I get", "I get can", "I can get", "can get I"], "a": 2, "why": "문장 안의 의문문은 의문사 + 주어 + 동사: how I can get.", "mis": {"0": "간접의문문(의문사·if절) 형태 모름", "1": "간접의문문(의문사·if절) 형태 모름", "3": "간접의문문(의문사·if절) 형태 모름"}},
        {"pt": "가정법 과거 (if절)", "q": "If I ___ her phone number, I would call her.", "opts": ["know", "will know", "have known", "knew"], "a": 3, "why": "주절이 would call → 지금 사실과 반대 → If + 과거형: knew.", "mis": {"0": "가정법 시제 형태 모름", "1": "가정법 시제 형태 모름", "2": "가정법 시제 형태 모름"}},
      ],
    },
    10: {
      items: [
        {"pt": "관계부사 why", "q": "Tell me the reason ___ you were late.", "opts": ["which", "why", "what", "where"], "a": 1, "why": "이유(the reason) + 빠진 것 없는 문장(you were late) → why.", "mis": {"0": "관계부사(where·when) 고르기 혼동", "2": "what(~하는 것) 쓰임 모름", "3": "관계부사(where·when) 고르기 혼동"}},
        {"pt": "관계부사 how", "q": "This is ___ I solved the problem.", "opts": ["how", "what", "which", "the way how"], "a": 0, "why": "'~하는 방법' → how. the way와 how는 함께 쓰지 않아요.", "mis": {"1": "what(~하는 것) 쓰임 모름", "2": "관계대명사(who·which·whose) 혼동", "3": "관계부사(where·when) 고르기 혼동"}},
        {"pt": "분사구문 (부정: Not + -ing)", "q": "___ what to say, she kept quiet.", "opts": ["Not know", "Not known", "Not to knowing", "Not knowing"], "a": 3, "why": "그녀가 무슨 말을 할지 몰라서(능동) → Not + -ing: Not knowing.", "mis": {"0": "분사구문 형태(-ing·p.p.) 모름", "1": "능동·수동(-ing/p.p.) 구별 못함", "2": "분사구문 형태(-ing·p.p.) 모름"}},
        {"pt": "가정법 과거완료 (if절)", "q": "If I ___ the answer, I would have told you.", "opts": ["had knew", "have known", "had known", "would know"], "a": 2, "why": "주절이 would have p.p. → 지난 일과 반대 → If + had p.p.: had known.", "mis": {"0": "가정법 시제 형태 모름", "1": "가정법 시제 형태 모름", "3": "가정법 시제 형태 모름"}},
        {"pt": "with + 명사 + 분사", "q": "She sat on the bench with her legs ___.", "opts": ["cross", "crossing", "to cross", "crossed"], "a": 3, "why": "다리는 '꼬인' 상태(수동) → with + 명사 + p.p.: with her legs crossed.", "mis": {"0": "분사구문 형태(-ing·p.p.) 모름", "1": "능동·수동(-ing/p.p.) 구별 못함", "2": "분사구문 형태(-ing·p.p.) 모름"}},
      ],
    },
    11: {
      items: [
        {"pt": "병렬 구조 (let + 목적어 + 동사원형)", "q": "The new library in our town lets students {1:borrow} books for free, {2:use} computers, and {3:joining} reading clubs {4:that} {5:meet} every week.", "a": 2, "why": "lets students 뒤에 borrow, use와 나란히 이어지는 동사원형이라서 join.", "mis": {"0": "맞는 준동사·보어 형태를 틀렸다고 봄", "1": "맞는 준동사·보어 형태를 틀렸다고 봄", "3": "맞는 관계사·접속사를 틀렸다고 봄", "4": "맞는 수일치를 틀렸다고 봄"}},
        {"pt": "관계부사 where", "q": "This is the museum {1:which} my grandfather worked as a guide when he was young, and it {2:is} still {3:visited} by thousands of people who {4:want} to see {5:its} famous paintings.", "a": 0, "why": "뒤의 절(my grandfather worked as a guide)에 빠진 것이 없고 앞말이 장소라서 관계부사 where.", "mis": {"1": "맞는 수일치를 틀렸다고 봄", "2": "맞는 수동태를 틀렸다고 봄", "3": "맞는 수일치를 틀렸다고 봄", "4": "맞는 대명사·전치사를 틀렸다고 봄"}},
        {"pt": "형용사 vs 부사", "q": "Although the test {1:was} difficult, most students {2:who} {3:had prepared} for it finished {4:it} {5:easy} within an hour.", "a": 4, "why": "동사 finished를 꾸미는 자리라서 부사 easily.", "mis": {"0": "맞는 시제·동사 형태를 틀렸다고 봄", "1": "맞는 관계사·접속사를 틀렸다고 봄", "2": "맞는 시제·동사 형태를 틀렸다고 봄", "3": "맞는 대명사·전치사를 틀렸다고 봄"}},
        {"pt": "대명사의 수일치 (its)", "q": "An old tree {1:that} has lost most of {2:their} leaves can still {3:provide} shelter for birds {4:looking} for a safe place to {5:rest}.", "a": 1, "why": "가리키는 말이 An old tree(하나)라서 its.", "mis": {"0": "맞는 관계사·접속사를 틀렸다고 봄", "2": "맞는 시제·동사 형태를 틀렸다고 봄", "3": "맞는 준동사·보어 형태를 틀렸다고 봄", "4": "맞는 준동사·보어 형태를 틀렸다고 봄"}},
        {"pt": "자동사는 수동태로 쓰지 않음 (happen)", "q": "Witnesses {1:say} that the accident, {2:which} {3:involved} three cars, {4:was happened} just after the traffic lights had stopped {5:working}.", "a": 3, "why": "happen(일어나다)은 목적어를 갖지 않는 동사라서 수동태로 쓰지 않아요: happened.", "mis": {"0": "맞는 수일치를 틀렸다고 봄", "1": "맞는 관계사·접속사를 틀렸다고 봄", "2": "맞는 시제·동사 형태를 틀렸다고 봄", "4": "맞는 준동사·보어 형태를 틀렸다고 봄"}},
      ],
    },
    12: {
      items: [
        {"pt": "주어-동사 수일치 (one of + 복수명사)", "q": "One of the most common mistakes {1:that} beginners make {2:are} trying to learn too many words at once instead of {3:reviewing} the ones they {4:have} already {5:studied}.", "a": 1, "why": "주어는 One(하나)이라서 is. 뒤의 mistakes에 속지 않아야 해요.", "mis": {"0": "맞는 관계사·접속사를 틀렸다고 봄", "2": "맞는 준동사·보어 형태를 틀렸다고 봄", "3": "맞는 수일치를 틀렸다고 봄", "4": "맞는 시제·동사 형태를 틀렸다고 봄"}},
        {"pt": "목적격 보어 자리의 분사 (keep + 목적어 + p.p.)", "q": "As soon as the storm warning {1:was announced}, the shop owner told the staff {2:to move} the goods inside {3:and} kept the front door {4:locking} until the wind {5:died} down.", "a": 3, "why": "문은 '잠긴' 것(수동) → keep + 목적어 + p.p.: kept the front door locked.", "mis": {"0": "맞는 수동태를 틀렸다고 봄", "1": "맞는 준동사·보어 형태를 틀렸다고 봄", "2": "맞는 관계사·접속사를 틀렸다고 봄", "4": "맞는 시제·동사 형태를 틀렸다고 봄"}},
        {"pt": "분사구문 (수동: p.p.)", "q": "{1:Exhausting} by the long climb, the hikers {2:decided} to spend the night in a small cabin, {3:where} they {4:found} enough firewood to keep {5:themselves} warm.", "a": 0, "why": "등산객들이 '지치게 된' 것(수동, by가 있음) → 과거분사 Exhausted로 시작하는 분사구문.", "mis": {"1": "맞는 시제·동사 형태를 틀렸다고 봄", "2": "맞는 관계사·접속사를 틀렸다고 봄", "3": "맞는 시제·동사 형태를 틀렸다고 봄", "4": "맞는 대명사·전치사를 틀렸다고 봄"}},
        {"pt": "명사절 접속사 that vs what", "q": "The experiment, {1:which} {2:took} nearly ten years to complete, finally gave scientists the evidence they {3:needed}, proving {4:beyond} doubt {5:what} the old theory was wrong.", "a": 4, "why": "뒤의 절(the old theory was wrong)에 빠진 것이 없어서 '~라는 것'의 접속사 that.", "mis": {"0": "맞는 관계사·접속사를 틀렸다고 봄", "1": "맞는 시제·동사 형태를 틀렸다고 봄", "2": "맞는 시제·동사 형태를 틀렸다고 봄", "3": "맞는 대명사·전치사를 틀렸다고 봄"}},
        {"pt": "대동사 (did)", "q": "Surveys {1:show} that teenagers today {2:read} fewer printed books than teenagers twenty years ago {3:were}, mainly because much of {4:their} reading now {5:happens} on screens.", "a": 2, "why": "앞의 일반동사 read를 대신하는 말이고 과거(twenty years ago)라서 did.", "mis": {"0": "맞는 수일치를 틀렸다고 봄", "1": "맞는 시제·동사 형태를 틀렸다고 봄", "3": "맞는 대명사·전치사를 틀렸다고 봄", "4": "맞는 수일치를 틀렸다고 봄"}},
      ],
    },
  },
  read: {
    1: {
      title: "문장 읽고 고르기",
      items: [
        {"skill": "voc", "tag": "낱말 읽기(cat)", "q": "문장에 맞는 그림을 고르세요.", "box": "I see a cat.", "opts": [{"pic": "ballRed"}, {"pic": "apple1"}, {"pic": "cat"}], "a": 2, "why": "cat은 고양이예요. I see a cat. 고양이가 보여요.", "mis": {"0": "낱말 뜻을 모름", "1": "낱말 뜻을 모름"}},
        {"skill": "sen", "tag": "수 읽기(two cats)", "q": "고양이는 몇 마리일까요?", "box": "I have two cats.", "opts": ["한 마리", "두 마리", "세 마리"], "a": 1, "why": "two cats는 고양이 두 마리예요.", "mis": {"0": "수·색깔·크기 같은 꾸밈 정보를 놓침", "2": "수·색깔·크기 같은 꾸밈 정보를 놓침"}},
        {"skill": "det", "tag": "색깔과 물건 함께 읽기(red ball)", "q": "나의 공은 어느 것일까요?", "box": "This is my ball.\nIt is red.", "opts": [{"pic": "ballRed"}, {"pic": "ballBlue"}, {"pic": "hatBlue"}], "a": 0, "why": "It is red. 빨간 공이에요. 파란 공은 색이 달라요.", "mis": {"1": "수·색깔·크기 같은 꾸밈 정보를 놓침", "2": "낱말 뜻을 모름"}},
        {"skill": "voc", "tag": "꾸밈 낱말(small)", "q": "모자는 어떤가요?", "box": "The ball is big.\nThe hat is small.", "opts": ["커요.", "빨개요.", "작아요."], "a": 2, "why": "The hat is small. 모자는 작아요. 큰(big) 것은 공이에요.", "mis": {"0": "인물·대상을 서로 바꿔 봄", "1": "낱말 뜻을 모름"}},
        {"skill": "sen", "tag": "문장 뜻(I like)", "q": "문장의 뜻으로 알맞은 것을 고르세요.", "box": "I like apples.", "opts": ["나는 사과가 있어요.", "나는 사과를 좋아해요.", "나는 공을 좋아해요."], "a": 1, "why": "like는 \"좋아하다\", apples는 \"사과들\"이에요.", "mis": {"0": "낱말 뜻을 모름", "2": "낱말 뜻을 모름"}},
      ],
    },
    2: {
      title: "My Red Bike",
      passage: "I have a bike. It is small and red. I ride it __fast__. My dad likes it, too. __But he can't ride it.__",
      items: [
        {"skill": "det", "tag": "꾸밈말 두 개(small and red)", "q": "나의 자전거는 어떤가요?", "opts": ["작고 빨간색이에요.", "크고 빨간색이에요.", "작고 파란색이에요."], "a": 0, "why": "It is small and red. 작고 빨간색이에요.", "mis": {"1": "수·색깔·크기 같은 꾸밈 정보를 놓침", "2": "수·색깔·크기 같은 꾸밈 정보를 놓침"}},
        {"skill": "voc", "tag": "꾸밈 낱말(fast)", "q": "밑줄 친 fast는 무슨 뜻일까요?", "opts": ["천천히", "조용히", "빠르게"], "a": 2, "why": "I ride it fast. 자전거를 빠르게 타요.", "mis": {"0": "낱말 뜻을 모름", "1": "낱말 뜻을 모름"}},
        {"skill": "sen", "tag": "부정문(can't)", "q": "밑줄 친 문장의 뜻은 무엇일까요?", "opts": ["하지만 자전거를 탈 수 있어요.", "하지만 자전거를 탈 수 없어요.", "하지만 자전거를 좋아하지 않아요."], "a": 1, "why": "can't ride는 탈 수 없다는 뜻이에요. 자전거를 좋아하기는 해요(likes it). 자전거가 작아서(small) 아빠가 못 타요.", "mis": {"0": "문장 구조·부정 표현을 잘못 해석함", "2": "낱말 뜻을 모름"}},
        {"skill": "main", "tag": "글 전체 내용", "q": "이 글은 무엇에 대한 글인가요?", "opts": ["나의 자전거 소개", "자전거 타는 방법", "자전거를 잃어버린 날"], "a": 0, "why": "I have a bike. 내 자전거가 어떤지 소개하는 글이에요.", "mis": {"1": "지문 속 낱말만 보고 고름(근거 없음)", "2": "지문에 없는 내용을 상식으로 짐작함"}},
        {"skill": "flow", "tag": "대명사 he가 가리키는 것", "q": "밑줄 친 문장의 he는 누구를 가리키나요?", "opts": ["나(글쓴이)", "내 친구", "우리 아빠"], "a": 2, "why": "바로 앞 문장의 my dad(우리 아빠)를 가리켜요.", "mis": {"0": "대명사가 가리키는 말을 잘못 찾음", "1": "대명사가 가리키는 말을 잘못 찾음"}},
      ],
    },
    3: {
      title: "Grandpa's Farm",
      passage: "My name is Yuna. I am nine years old. On Sundays, I visit my grandpa's farm with my mom. Grandpa has three cows and many hens. The cows are big and slow. The hens are small and __busy__. They run around all day!",
      items: [
        {"skill": "det", "tag": "누구와 함께(with my mom)", "q": "글의 내용과 맞는 것은?", "opts": ["유나는 아빠와 함께 할아버지 농장에 가요.", "유나는 엄마와 함께 할아버지 농장에 가요.", "할아버지는 소 네 마리를 키워요.", "닭들은 크고 느려요."], "a": 1, "why": "I visit my grandpa's farm with my mom. 소는 세 마리이고, 크고 느린 것은 소예요.", "mis": {"0": "세부 정보를 지문과 다르게 기억함", "2": "때·순서·숫자 정보를 혼동함", "3": "인물·대상을 서로 바꿔 봄"}},
        {"skill": "voc", "tag": "꾸밈말(busy)", "q": "밑줄 친 busy의 뜻으로 알맞은 것은?", "opts": ["바쁜", "느린", "조용한", "배고픈"], "a": 0, "why": "닭들이 하루 종일 뛰어다녀요(run around all day). 아주 바쁜 거예요.", "mis": {"1": "인물·대상을 서로 바꿔 봄", "2": "문맥과 맞지 않는 뜻을 고름", "3": "문맥과 맞지 않는 뜻을 고름"}},
        {"skill": "main", "tag": "글 전체 내용", "q": "이 글은 무엇에 대한 이야기인가요?", "opts": ["할아버지 농장에 가는 길", "농장에서 먹은 맛있는 음식", "유나의 아홉 번째 생일", "할아버지 농장의 동물들"], "a": 3, "why": "할아버지 농장에 사는 소와 닭이 어떤지 말하는 글이에요.", "mis": {"0": "지문 속 낱말만 보고 고름(근거 없음)", "1": "지문에 없는 내용을 상식으로 짐작함", "2": "지문 속 낱말만 보고 고름(근거 없음)"}},
        {"skill": "det", "tag": "때(on Sundays)", "q": "유나는 언제 할아버지 농장에 가나요?", "opts": ["토요일마다", "방학 때마다", "일요일마다", "매일 아침"], "a": 2, "why": "On Sundays, I visit my grandpa's farm. 일요일마다 가요.", "mis": {"0": "때·순서·숫자 정보를 혼동함", "1": "때·순서·숫자 정보를 혼동함", "3": "때·순서·숫자 정보를 혼동함"}},
        {"skill": "flow", "tag": "대명사 They가 가리키는 것", "q": "마지막 문장의 They가 가리키는 것은?", "opts": ["유나와 엄마", "닭들", "소들", "할아버지와 엄마"], "a": 1, "why": "바로 앞 문장 The hens are small and busy.의 닭들이에요.", "mis": {"0": "대명사가 가리키는 말을 잘못 찾음", "2": "대명사가 가리키는 말을 잘못 찾음", "3": "대명사가 가리키는 말을 잘못 찾음"}},
      ],
    },
    4: {
      title: "A Thank-You Note",
      passage: "Hi Mina,\nThank you for the book! I finished it yesterday. __I couldn't stop reading because the story was so funny.__ My little brother wants to read it, too, so I will lend it to him tomorrow. Can you come to my house this Friday to play board games? They are fun!\nYour friend,\nSujin",
      items: [
        {"skill": "main", "tag": "편지를 쓴 목적", "q": "수진이 이 편지를 쓴 까닭으로 가장 알맞은 것은?", "opts": ["동생에게 책을 빌려 달라고 하려고", "재미있는 책을 추천하려고", "책을 고마워하고 집에 초대하려고", "동생의 생일 파티에 초대하려고"], "a": 2, "why": "Thank you for the book!으로 고마워하고, Can you come to my house this Friday?로 집에 오라고 해요.", "mis": {"0": "인물·대상을 서로 바꿔 봄", "1": "지문 속 낱말만 보고 고름(근거 없음)", "3": "지문에 없는 내용을 상식으로 짐작함"}},
        {"skill": "det", "tag": "때(yesterday)와 한 일", "q": "편지의 내용과 맞는 것은?", "opts": ["그 책은 수진이 직접 산 책이에요.", "동생은 그 책을 벌써 다 읽었어요.", "미나가 먼저 수진에게 편지를 보냈어요.", "수진은 어제 그 책을 다 읽었어요."], "a": 3, "why": "I finished it yesterday. 책은 미나가 준 것이고, 동생은 이제 읽고 싶어 해요(wants to read).", "mis": {"0": "세부 정보를 지문과 다르게 기억함", "1": "때·순서·숫자 정보를 혼동함", "2": "지문에 없는 내용을 상식으로 짐작함"}},
        {"skill": "sen", "tag": "because와 couldn't가 든 문장 해석", "q": "밑줄 친 문장의 뜻으로 알맞은 것은?", "opts": ["이야기가 너무 웃겨서 책 읽기를 멈출 수 없었어요.", "이야기가 너무 웃겼지만 책 읽기를 멈췄어요.", "책 읽기를 멈춰서 이야기가 웃기지 않았어요.", "이야기가 웃기면 책 읽기를 멈출 수 없을 거예요."], "a": 0, "why": "because는 \"~해서(이유)\", couldn't stop은 \"멈출 수 없었다\"예요.", "mis": {"1": "연결어·지시어로 앞뒤 관계를 못 봄", "2": "문장 구조·부정 표현을 잘못 해석함", "3": "문장 구조·부정 표현을 잘못 해석함"}},
        {"skill": "flow", "tag": "대명사 They가 가리키는 것", "q": "다음 문장의 They가 가리키는 것으로 알맞은 것은?", "box": "They are fun!", "opts": ["수진과 미나", "우리가 할 보드게임", "미나가 준 책", "수진의 동생과 친구들"], "a": 1, "why": "바로 앞 문장의 board games예요. 함께 할 보드게임이 재미있대요.", "mis": {"0": "대명사가 가리키는 말을 잘못 찾음", "2": "대명사가 가리키는 말을 잘못 찾음", "3": "대명사가 가리키는 말을 잘못 찾음"}},
        {"skill": "det", "tag": "앞으로의 계획(will lend ~ tomorrow)", "q": "수진은 내일 무엇을 할까요?", "opts": ["미나에게 그 책을 돌려준다.", "동생과 함께 새 책을 사러 간다.", "동생에게 편지를 써 준다.", "동생에게 그 책을 빌려준다."], "a": 3, "why": "I will lend it to him tomorrow. 내일 동생(him)에게 책을 빌려줘요.", "mis": {"0": "인물·대상을 서로 바꿔 봄", "1": "지문에 없는 내용을 상식으로 짐작함", "2": "지문 속 낱말만 보고 고름(근거 없음)"}},
      ],
    },
    5: {
      title: "A Book with Missing Pages",
      passage: "Last Saturday, I went to the library with my best friend, Hana. We wanted to borrow some books about space. The library was very quiet. Hana found a book with beautiful pictures of stars. But then she looked __upset__ because the last few pages were missing. We told the librarian about it. She smiled and brought us a new copy of the same book. Hana was so happy that she hugged it!",
      items: [
        {"skill": "main", "tag": "이야기의 제목", "q": "글의 제목으로 가장 알맞은 것은?", "opts": ["도서관에서 지켜야 할 규칙", "별 사진을 잘 찍는 방법", "하나와 내가 처음 만난 날", "책에 생긴 문제가 해결된 일"], "a": 3, "why": "마지막 몇 쪽이 없던 책을 사서 선생님이 새 책으로 가져다준 이야기예요.", "mis": {"0": "지문 속 낱말만 보고 고름(근거 없음)", "1": "지문 속 낱말만 보고 고름(근거 없음)", "2": "지문에 없는 내용을 상식으로 짐작함"}},
        {"skill": "voc", "tag": "감정을 나타내는 말(upset)", "q": "밑줄 친 upset의 뜻으로 가장 알맞은 것은?", "opts": ["신이 난", "속상한", "배고픈", "부끄러운"], "a": 1, "why": "마지막 몇 쪽이 없어서(because) 속상해했어요.", "mis": {"0": "문맥과 맞지 않는 뜻을 고름", "2": "문맥과 맞지 않는 뜻을 고름", "3": "문맥과 맞지 않는 뜻을 고름"}},
        {"skill": "inf", "tag": "인물의 성격 짐작", "q": "글에서 사서 선생님은 어떤 사람이라고 할 수 있나요?", "opts": ["친절하게 도와주는 사람", "규칙을 엄하게 지키게 하는 사람", "책을 자주 잃어버리는 사람", "우주에 대해 잘 아는 사람"], "a": 0, "why": "She smiled and brought us a new copy. 웃으며 새 책을 가져다주었어요.", "mis": {"1": "지문에 없는 내용을 상식으로 짐작함", "2": "지문 속 낱말만 보고 고름(근거 없음)", "3": "지문 속 낱말만 보고 고름(근거 없음)"}},
        {"skill": "flow", "tag": "일이 일어난 순서", "q": "일이 일어난 순서대로 바르게 늘어놓은 것은?", "box": "(A) 우리는 사서 선생님께 책에 대해 말씀드렸다.\n(B) 우리는 우주에 관한 책을 빌리러 도서관에 갔다.\n(C) 하나가 별 사진이 있는 책을 찾았다.", "opts": ["(A)-(B)-(C)", "(A)-(C)-(B)", "(B)-(C)-(A)", "(C)-(A)-(B)"], "a": 2, "why": "도서관에 갔고(B), 하나가 별 사진 책을 찾았고(C), 사서 선생님께 말씀드렸어요(A).", "mis": {"0": "때·순서·숫자 정보를 혼동함", "1": "때·순서·숫자 정보를 혼동함", "3": "때·순서·숫자 정보를 혼동함"}},
        {"skill": "det", "tag": "내용 불일치", "q": "글의 내용과 맞지 않는 것은?", "opts": ["나는 지난 토요일에 도서관에 갔다.", "하나는 나의 가장 친한 친구이다.", "도서관 안은 아주 시끄러웠다.", "하나는 마지막에 책을 껴안았다."], "a": 2, "why": "The library was very quiet. 도서관은 아주 조용했어요.", "mis": {"0": "세부 정보를 지문과 다르게 기억함", "1": "세부 정보를 지문과 다르게 기억함", "3": "세부 정보를 지문과 다르게 기억함"}},
      ],
    },
    6: {
      title: "Lost and Found Day",
      passage: "Have you ever lost an umbrella or a jacket at school? This Wednesday, our school will hold a Lost and Found Day in the gym. __All the things that students left behind this year will be laid out on tables.__ If you find something that belongs to you, just tell a teacher and take it home. You don't need to bring anything. The gym will be open after school, from three to five. Please come and look carefully. Things that nobody takes by Friday will be given to a local charity.",
      items: [
        {"skill": "det", "tag": "세부 사실(don't need to bring)", "q": "글의 내용과 맞지 않는 것은?", "opts": ["행사는 이번 주 수요일에 열린다.", "행사는 학교 체육관에서 열린다.", "행사 날 체육관은 방과 후에 열린다.", "행사에 올 때 학생증을 가져와야 한다."], "a": 3, "why": "You don't need to bring anything. 아무것도 가져올 필요가 없어요.", "mis": {"0": "세부 정보를 지문과 다르게 기억함", "1": "세부 정보를 지문과 다르게 기억함", "2": "세부 정보를 지문과 다르게 기억함"}},
        {"skill": "sen", "tag": "관계대명사 that이 꾸미는 말", "q": "밑줄 친 문장의 뜻으로 가장 알맞은 것은?", "opts": ["올해 학생들이 두고 간 모든 물건이 탁자 위에 놓일 것이다.", "학생들은 올해 모든 물건을 탁자 위에 두고 갈 것이다.", "올해 학생들이 잃어버린 물건 중 몇 개만 탁자 위에 놓일 것이다.", "학생들은 탁자 위에 놓인 물건을 모두 집에 가져갈 것이다."], "a": 0, "why": "that students left behind this year가 All the things를 꾸며요. 주어는 All the things, 동사는 will be laid out이에요.", "mis": {"1": "문장 구조·부정 표현을 잘못 해석함", "2": "수·색깔·크기 같은 꾸밈 정보를 놓침", "3": "문장 구조·부정 표현을 잘못 해석함"}},
        {"skill": "inf", "tag": "안내 내용을 적용하기", "q": "안내문에 맞게 행동한 경우는?", "opts": ["수요일 4시에 체육관에서 마음에 드는 남의 재킷을 골라 가져갔다.", "수요일 6시에 체육관에 가서 자기 우산을 찾아보았다.", "수요일 4시에 체육관에서 자기 우산을 찾아 선생님께 말하고 가져갔다.", "토요일에 체육관에 가서 잃어버린 재킷을 찾아 가져갔다."], "a": 2, "why": "자기 물건(something that belongs to you)을 찾으면 선생님께 말하고 가져가요. 체육관은 3시부터 5시까지 열고, 금요일까지 안 가져간 물건은 자선 단체로 가요.", "mis": {"0": "문장 구조·부정 표현을 잘못 해석함", "1": "때·순서·숫자 정보를 혼동함", "3": "때·순서·숫자 정보를 혼동함"}},
        {"skill": "main", "tag": "안내문의 제목", "q": "글의 제목으로 가장 알맞은 것은?", "opts": ["잃어버린 물건을 찾아가세요", "새 체육관을 소개합니다", "학교 물건을 아껴 씁시다", "자선 단체 봉사자를 모집합니다"], "a": 0, "why": "학교에서 잃어버린 물건을 체육관에서 찾아가라는 안내예요.", "mis": {"1": "지문 속 낱말만 보고 고름(근거 없음)", "2": "지문에 없는 내용을 상식으로 짐작함", "3": "주제보다 좁은 세부 내용을 고름"}},
        {"skill": "det", "tag": "때(from three to five)", "q": "행사 날 체육관이 열리는 시간은?", "opts": ["2시부터 4시까지", "3시부터 5시까지", "4시부터 6시까지", "5시부터 7시까지"], "a": 1, "why": "The gym will be open after school, from three to five. 3시부터 5시까지예요.", "mis": {"0": "때·순서·숫자 정보를 혼동함", "2": "때·순서·숫자 정보를 혼동함", "3": "때·순서·숫자 정보를 혼동함"}},
      ],
    },
    7: {
      title: "Why Onions Make Us Cry",
      passage: "Have you ever cried while cutting an onion? Many people think onions are just too strong, but there is a scientific reason for the tears. An onion is made of many tiny cells. When you cut it, you break these cells, and they __release__ a special gas into the air. When the gas reaches your eyes, it makes them sting. Your eyes then make tears to wash the gas away. In this way, the tears protect your eyes. Luckily, there are some easy ways to cry less. Cold onions give off less gas, {A} putting an onion in the fridge for thirty minutes before cutting it can help. Using a sharp knife also helps, because it breaks fewer cells. So the next time you cook, try these tips. You may not need a tissue!",
      items: [
        {"skill": "main", "tag": "설명문의 주제", "q": "글의 주제로 가장 알맞은 것은?", "opts": ["양파를 맛있게 요리하는 방법", "양파를 썰 때 눈물이 나는 이유", "칼을 안전하게 쓰는 방법", "양파를 오래 보관하는 방법"], "a": 1, "why": "첫 문장의 질문에 답하며 눈물이 나는 과학적인 이유(a scientific reason for the tears)를 설명하는 글이에요.", "mis": {"0": "지문 속 낱말만 보고 고름(근거 없음)", "2": "주제보다 좁은 세부 내용을 고름", "3": "지문 속 낱말만 보고 고름(근거 없음)"}},
        {"skill": "voc", "tag": "문맥으로 뜻 짐작(release)", "q": "밑줄 친 release의 뜻으로 가장 알맞은 것은?", "opts": ["빨아들이다", "막아 주다", "내보내다", "잘라 내다"], "a": 2, "why": "부서진 세포가 가스를 공기 중으로(into the air) 내보내요. 뒤의 give off less gas도 같은 뜻이에요.", "mis": {"0": "문맥과 맞지 않는 뜻을 고름", "1": "문맥과 맞지 않는 뜻을 고름", "3": "지문 속 낱말만 보고 고름(근거 없음)"}},
        {"skill": "flow", "tag": "연결어 so", "q": "빈칸 (A)에 들어갈 말로 가장 알맞은 것은?", "opts": ["but", "because", "or", "so"], "a": 3, "why": "차가운 양파는 가스를 덜 낸다(원인), 그래서 냉장고에 넣어 두면 도움이 된다(결과). 원인과 결과를 잇는 so예요.", "mis": {"0": "연결어·지시어로 앞뒤 관계를 못 봄", "1": "연결어·지시어로 앞뒤 관계를 못 봄", "2": "연결어·지시어로 앞뒤 관계를 못 봄"}},
        {"skill": "det", "tag": "내용 일치", "q": "글의 내용과 일치하는 것은?", "opts": ["눈물은 가스를 씻어 내어 눈을 보호한다.", "양파의 세포는 커서 눈으로 잘 보인다.", "가스가 눈에 닿으면 눈물이 그친다.", "무딘 칼을 쓰면 세포가 덜 부서진다."], "a": 0, "why": "Your eyes then make tears to wash the gas away. In this way, the tears protect your eyes. 세포는 아주 작고(tiny), 잘 드는 칼이 세포를 덜 부숴요.", "mis": {"1": "수·색깔·크기 같은 꾸밈 정보를 놓침", "2": "세부 정보를 지문과 다르게 기억함", "3": "세부 정보를 지문과 다르게 기억함"}},
        {"skill": "inf", "tag": "글 내용을 적용하기", "q": "윗글에 따를 때, 눈물이 가장 덜 날 것 같은 경우는?", "opts": ["상온에 둔 양파를 잘 드는 칼로 썬다.", "냉장고에 넣어 둔 양파를 무딘 칼로 썬다.", "냉장고에 넣어 둔 양파를 잘 드는 칼로 썬다.", "상온에 둔 양파를 무딘 칼로 천천히 썬다."], "a": 2, "why": "차가운 양파는 가스를 덜 내고(Cold onions give off less gas), 잘 드는 칼은 세포를 덜 부숴요(breaks fewer cells). 두 가지를 다 지킨 경우예요.", "mis": {"0": "세부 정보를 지문과 다르게 기억함", "1": "세부 정보를 지문과 다르게 기억함", "3": "글의 논지와 반대로 이해함"}},
      ],
    },
    8: {
      title: "The Last Runner",
      passage: "Jiwon has been on his school's running team for two years. This year, he trained every morning for the big race in October, and his goal was to finish first. On the day of the race, he got off to a great start and led for most of the way. __Near the end, he saw Taeho, a younger runner who had joined the team only a month before, lying on the ground.__ Taeho had hurt his ankle and could not stand up. Jiwon hesitated for a moment. If he stopped, he would lose the race. But he could not just run past his teammate. He helped Taeho up, and they walked slowly to the finish line together. Jiwon came in last. At first, he felt disappointed, but then the crowd began to cheer loudly for both of them. Later, his coach told him, \"Today you showed everyone what a real teammate is.\" Jiwon realized that winning was not the only thing that mattered.",
      items: [
        {"skill": "inf", "tag": "인물의 심경 변화", "q": "결승선에 들어온 뒤 지원의 심경 변화로 가장 알맞은 것은?", "opts": ["proud → disappointed", "bored → excited", "angry → sorry", "disappointed → proud"], "a": 3, "why": "처음에는 실망했지만(felt disappointed) 관중의 환호와 코치의 칭찬을 듣고 자랑스러워졌어요.", "mis": {"0": "인물의 감정 변화를 잘못 짚음", "1": "인물의 감정 변화를 잘못 짚음", "2": "인물의 감정 변화를 잘못 짚음"}},
        {"skill": "det", "tag": "현재완료(has been ~ for two years)", "q": "글의 내용과 일치하는 것은?", "opts": ["지원은 2년 동안 달리기 팀에서 활동해 왔다.", "지원은 출발이 늦어 처음부터 뒤처졌다.", "태호는 지원보다 먼저 팀에 들어온 선수이다.", "지원은 태호를 도운 뒤에도 2등으로 들어왔다."], "a": 0, "why": "Jiwon has been on his school's running team for two years. 출발은 좋았고(great start), 태호는 한 달 전에 들어왔고, 지원은 꼴찌로 들어왔어요.", "mis": {"1": "세부 정보를 지문과 다르게 기억함", "2": "인물·대상을 서로 바꿔 봄", "3": "때·순서·숫자 정보를 혼동함"}},
        {"skill": "sen", "tag": "관계대명사 who와 과거완료가 든 문장 해석", "q": "밑줄 친 문장의 뜻으로 가장 알맞은 것은?", "opts": ["결승선 가까이에서 그는 한 달 전에 땅에 쓰러진 적이 있는 어린 선수 태호를 다시 보았다.", "결승선 가까이에서 그는 겨우 한 달 전에 팀에 들어온 어린 선수 태호가 땅에 쓰러져 있는 것을 보았다.", "결승선 가까이에서 태호는 겨우 한 달 전에 팀에 들어온 그가 땅에 쓰러져 있는 것을 보았다.", "결승선 가까이에서 그는 한 달 동안 팀에 들어오고 싶어 하던 어린 선수 태호를 땅에서 보았다."], "a": 1, "why": "주어 he, 동사 saw, 목적어 Taeho. who had joined ~는 태호를 덧붙여 설명하고, lying on the ground는 태호가 어떤 상태인지 말해요.", "mis": {"0": "문장 구조·부정 표현을 잘못 해석함", "2": "인물·대상을 서로 바꿔 봄", "3": "문장 구조·부정 표현을 잘못 해석함"}},
        {"skill": "main", "tag": "이야기의 교훈", "q": "지원이 깨달은 점으로 가장 알맞은 것은?", "opts": ["매일 연습해야 경기에서 1등을 할 수 있다.", "다친 선수는 경기에 나가면 안 된다.", "동료를 돕는 일이 1등보다 값질 수 있다.", "경기에서는 끝까지 혼자 달려야 한다."], "a": 2, "why": "winning was not the only thing that mattered. 이기는 것만 중요한 게 아니라 동료를 돕는 일도 소중하다는 걸 깨달았어요.", "mis": {"0": "지문 속 낱말만 보고 고름(근거 없음)", "1": "지문에 없는 내용을 상식으로 짐작함", "3": "글의 논지와 반대로 이해함"}},
        {"skill": "voc", "tag": "문맥으로 뜻 짐작(hesitated)", "q": "다음 문장에서 hesitated의 뜻으로 가장 알맞은 것은?", "box": "Jiwon hesitated for a moment.", "opts": ["웃었다", "소리쳤다", "넘어졌다", "망설였다"], "a": 3, "why": "멈추면 경기에서 지고, 그냥 지나칠 수도 없어서 잠깐(for a moment) 망설였어요. 넘어진 사람은 태호예요.", "mis": {"0": "문맥과 맞지 않는 뜻을 고름", "1": "문맥과 맞지 않는 뜻을 고름", "2": "인물·대상을 서로 바꿔 봄"}},
      ],
    },
    9: {
      title: "Why Are Flamingos Pink?",
      passage: "Flamingos are famous for their bright pink feathers, but many people are surprised to learn that these birds are not born pink. Baby flamingos are covered in soft gray feathers, and their color changes slowly as they grow. The reason lies in their __diet__. Flamingos feed on tiny shrimp and algae that contain natural pink pigments. As a flamingo digests this food, the pigments travel into its skin and feathers. {A}, the bird gradually turns pink. The more of this food a flamingo eats, the brighter it becomes, and if it stops eating it, its color will slowly fade. Zoos once learned this the hard way. When some zoos fed their flamingos ordinary bird food, the birds turned pale. Today, zookeepers add special pigments to their meals to keep them pink. In other words, a flamingo really is what it eats.",
      items: [
        {"skill": "main", "tag": "설명문의 주제", "q": "글의 주제로 가장 알맞은 것은?", "opts": ["동물원에서 플라밍고를 기르는 방법", "아기 플라밍고의 깃털이 회색인 까닭", "플라밍고가 분홍색을 띠게 되는 까닭", "새우와 조류에 든 여러 가지 영양소"], "a": 2, "why": "태어날 때는 분홍색이 아닌 플라밍고가 먹이 속 색소 때문에 분홍색이 된다는 글이에요.", "mis": {"0": "주제보다 좁은 세부 내용을 고름", "1": "주제보다 좁은 세부 내용을 고름", "3": "지문 속 낱말만 보고 고름(근거 없음)"}},
        {"skill": "voc", "tag": "문맥으로 뜻 짐작(diet)", "q": "밑줄 친 diet의 뜻으로 가장 알맞은 것은?", "opts": ["깃털, 날개", "살 빼기", "서식지, 사는 곳", "먹이, 식단"], "a": 3, "why": "바로 뒤에 플라밍고가 먹는 것(feed on tiny shrimp and algae)이 나와요. 여기서 diet는 살 빼기가 아니라 먹이예요.", "mis": {"0": "지문 속 낱말만 보고 고름(근거 없음)", "1": "문맥과 맞지 않는 뜻을 고름", "2": "문맥과 맞지 않는 뜻을 고름"}},
        {"skill": "flow", "tag": "연결어 As a result", "q": "빈칸 (A)에 들어갈 말로 가장 알맞은 것은?", "opts": ["As a result", "However", "For example", "Instead"], "a": 0, "why": "색소가 피부와 깃털로 옮겨 간다(원인), 그 결과 점점 분홍색이 된다(결과). As a result예요.", "mis": {"1": "연결어·지시어로 앞뒤 관계를 못 봄", "2": "연결어·지시어로 앞뒤 관계를 못 봄", "3": "연결어·지시어로 앞뒤 관계를 못 봄"}},
        {"skill": "det", "tag": "내용 일치", "q": "윗글의 내용과 일치하는 것은?", "opts": ["아기 플라밍고는 태어날 때부터 분홍색이다.", "색소가 든 먹이를 끊으면 색이 서서히 옅어진다.", "플라밍고의 색은 다 자란 뒤 한꺼번에 바뀐다.", "오늘날 동물원은 플라밍고에게 평범한 새 먹이만 준다."], "a": 1, "why": "if it stops eating it, its color will slowly fade. 플라밍고는 분홍색으로 태어나지 않고(not born pink), 색은 자라면서 천천히(slowly) 바뀌어요.", "mis": {"0": "세부 정보를 지문과 다르게 기억함", "2": "때·순서·숫자 정보를 혼동함", "3": "세부 정보를 지문과 다르게 기억함"}},
        {"skill": "inf", "tag": "함축 의미 추론", "q": "다음 문장이 뜻하는 바로 가장 알맞은 것은?", "box": "In other words, a flamingo really is what it eats.", "opts": ["플라밍고의 색은 먹는 것에 따라 정해진다.", "플라밍고는 아무것이나 가리지 않고 먹는다.", "플라밍고는 자기 색과 같은 먹이만 골라 먹는다.", "플라밍고는 동물원에서 주는 먹이를 더 좋아한다."], "a": 0, "why": "먹이 속 색소가 많으면 더 진해지고, 평범한 먹이를 먹으면 옅어져요. 무엇을 먹느냐가 색을 정해요.", "mis": {"1": "지문에 없는 내용을 상식으로 짐작함", "2": "글의 논지와 반대로 이해함", "3": "지문에 없는 내용을 상식으로 짐작함"}},
      ],
    },
    10: {
      title: "The IKEA Effect",
      passage: "Why do we love the things we make ourselves, even when they are far from perfect? Psychologists call this tendency the \"IKEA effect,\" after the furniture company whose customers must put its products together at home. In one study, participants were asked to fold paper animals by following simple instructions. Afterwards, they were asked how much they would pay for their own creations. On average, they offered far more than other people were willing to pay for the very same objects. __Interestingly, the effect disappeared when participants were not allowed to finish their work.__ It seems that the effort we put into something makes it more valuable in our eyes, but only when that effort leads to success. So the next time you proudly show off a crooked shelf you built, remember that others may not see it the way you do: what makes it special to you is {_}.",
      items: [
        {"skill": "inf", "tag": "빈칸 추론", "q": "빈칸에 들어갈 말로 가장 알맞은 것은?", "opts": ["how perfectly it was designed", "how much money you paid for it", "how quickly you were able to finish it", "the name of the store that sold it", "the effort you put into making it"], "a": 4, "why": "우리가 들인 노력이 그것을 우리 눈에 더 값지게 만든다(the effort we put into something makes it more valuable in our eyes)는 앞 문장이 근거예요.", "mis": {"0": "글의 논지와 반대로 이해함", "1": "지문에 없는 내용을 상식으로 짐작함", "2": "세부 정보를 지문과 다르게 기억함", "3": "지문 속 낱말만 보고 고름(근거 없음)"}},
        {"skill": "det", "tag": "연구 내용 일치", "q": "윗글의 내용과 일치하는 것은?", "opts": ["참가자들은 자기 작품에 남들보다 훨씬 많은 돈을 내려 했다.", "실험 참가자들은 가구를 직접 조립했다.", "참가자들은 복잡한 설명서를 보고 종이 동물을 접었다.", "다른 사람들은 참가자들의 작품을 더 비싸게 사려고 했다.", "실험은 가구 회사가 직접 계획하고 진행했다."], "a": 0, "why": "they offered far more than other people were willing to pay. 접은 것은 종이 동물이고, 설명서는 간단했어요(simple).", "mis": {"1": "세부 정보를 지문과 다르게 기억함", "2": "수·색깔·크기 같은 꾸밈 정보를 놓침", "3": "인물·대상을 서로 바꿔 봄", "4": "지문에 없는 내용을 상식으로 짐작함"}},
        {"skill": "sen", "tag": "when절과 be not allowed to가 든 문장 해석", "q": "밑줄 친 문장의 뜻으로 가장 알맞은 것은?", "opts": ["흥미롭게도, 참가자들이 작품을 끝마치지 않기로 했을 때 그 효과가 처음 나타났다.", "흥미롭게도, 그 효과 때문에 참가자들은 작품을 끝마칠 수 없었다.", "흥미롭게도, 참가자들이 작품을 끝마치도록 허락받지 못했을 때는 그 효과가 사라졌다.", "흥미롭게도, 참가자들은 그 효과가 사라질 때까지 작품을 끝마치지 못했다.", "흥미롭게도, 참가자들이 작품을 다 끝마치자 그 효과가 사라졌다."], "a": 2, "why": "주어 the effect, 동사 disappeared. when절의 were not allowed to finish는 \"끝마치도록 허락받지 못했다\"예요.", "mis": {"0": "문장 구조·부정 표현을 잘못 해석함", "1": "문장 구조·부정 표현을 잘못 해석함", "3": "문장 구조·부정 표현을 잘못 해석함", "4": "문장 구조·부정 표현을 잘못 해석함"}},
        {"skill": "main", "tag": "설명문의 주제", "q": "윗글의 주제로 가장 알맞은 것은?", "opts": ["how to put furniture together at home", "why people value what they make themselves", "how to fold paper animals step by step", "why people prefer objects made by experts", "why handmade goods cost more in stores"], "a": 1, "why": "직접 만든 것을 더 아끼는 경향(the IKEA effect)과 그 까닭을 설명하는 글이에요.", "mis": {"0": "지문 속 낱말만 보고 고름(근거 없음)", "2": "주제보다 좁은 세부 내용을 고름", "3": "글의 논지와 반대로 이해함", "4": "지문에 없는 내용을 상식으로 짐작함"}},
        {"skill": "voc", "tag": "문맥으로 뜻 짐작(creations)", "q": "다음 문장의 creations와 의미가 가장 가까운 것은?", "box": "Afterwards, they were asked how much they would pay for their own creations.", "opts": ["the prices they had paid", "the instructions they had read", "the stores they had visited", "the things they had made", "the mistakes they had made"], "a": 3, "why": "참가자들이 접은 종이 동물, 곧 자기가 만든 것(creations)에 얼마를 낼지 물었어요.", "mis": {"0": "문맥과 맞지 않는 뜻을 고름", "1": "지문 속 낱말만 보고 고름(근거 없음)", "2": "문맥과 맞지 않는 뜻을 고름", "4": "문맥과 맞지 않는 뜻을 고름"}},
      ],
    },
    11: {
      title: "The Cobra Effect",
      passage: "When a government wants to solve a problem, offering a reward often seems like the simplest solution. History, however, shows that rewards can produce the very opposite of what was intended. ( ① ) According to a famous story from colonial India, officials worried about the number of dangerous cobras in Delhi, so they offered money for every dead snake. ( ② ) At first, the plan appeared to work, as large numbers of snakes were turned in. ( ③ ) Before long, however, some people began breeding cobras at home simply to collect the reward. ( ④ ) When the officials discovered this, they cancelled the program, and the breeders set their now-__worthless__ snakes free. ( ⑤ ) The city ended up with more cobras than before. Economists now use the term \"cobra effect\" to describe a solution that makes a problem worse. The lesson is not that rewards never work, but that people respond to a rule as it is written, not to the goal behind it.",
      items: [
        {"skill": "main", "tag": "추상적인 글의 주제", "q": "윗글의 주제로 가장 알맞은 것은?", "opts": ["how rewards can lead to unintended results", "why cobras are a danger to city residents", "the history of snake breeding in India", "why governments should never offer rewards", "how economists measure the success of policies"], "a": 0, "why": "보상이 의도와 정반대 결과(the very opposite of what was intended)를 낳을 수 있다는 글이에요. 보상이 절대 안 통한다는 말은 아니에요(not that rewards never work).", "mis": {"1": "지문 속 낱말만 보고 고름(근거 없음)", "2": "주제보다 좁은 세부 내용을 고름", "3": "글의 논지와 반대로 이해함", "4": "지문에 없는 내용을 상식으로 짐작함"}},
        {"skill": "voc", "tag": "뜻이 비슷한 말(worthless)", "q": "밑줄 친 worthless와 의미가 가장 가까운 것은?", "opts": ["dangerous", "expensive", "healthy", "useless", "rare"], "a": 3, "why": "보상 제도가 없어져서 기르던 뱀이 더는 돈이 되지 않는, 쓸모없는(useless) 것이 되었어요.", "mis": {"0": "지문 속 낱말만 보고 고름(근거 없음)", "1": "문맥과 맞지 않는 뜻을 고름", "2": "문맥과 맞지 않는 뜻을 고름", "4": "문맥과 맞지 않는 뜻을 고름"}},
        {"skill": "flow", "tag": "문장 넣기", "q": "글의 흐름으로 보아, 주어진 문장이 들어가기에 가장 알맞은 곳은?", "box": "Pleased with these results, the officials believed the problem was almost solved.", "opts": ["①", "②", "③", "④", "⑤"], "a": 2, "why": "these results는 많은 뱀이 들어온 일(large numbers of snakes were turned in)을 가리켜요. 그 뒤 Before long, however로 상황이 뒤집혀요.", "mis": {"0": "연결어·지시어로 앞뒤 관계를 못 봄", "1": "연결어·지시어로 앞뒤 관계를 못 봄", "3": "연결어·지시어로 앞뒤 관계를 못 봄", "4": "연결어·지시어로 앞뒤 관계를 못 봄"}},
        {"skill": "det", "tag": "내용 불일치", "q": "윗글의 내용과 일치하지 않는 것은?", "opts": ["관리들은 죽은 코브라를 가져오면 돈을 주었다.", "일부 사람들은 보상금을 받으려고 집에서 코브라를 길렀다.", "제도가 끝나자 사육하던 사람들은 뱀을 풀어 주었다.", "이 일은 인도의 델리에서 있었던 일이다.", "관리들은 사육 사실을 알고 보상금을 두 배로 올렸다."], "a": 4, "why": "they cancelled the program. 사실을 알고 제도를 없앴어요.", "mis": {"0": "세부 정보를 지문과 다르게 기억함", "1": "세부 정보를 지문과 다르게 기억함", "2": "세부 정보를 지문과 다르게 기억함", "3": "세부 정보를 지문과 다르게 기억함"}},
        {"skill": "inf", "tag": "함축 의미 추론", "q": "윗글에서 다음 부분이 의미하는 바로 가장 알맞은 것은?", "box": "people respond to a rule as it is written, not to the goal behind it", "opts": ["People ignore any rule that the government writes.", "People follow a rule's exact terms, not its purpose.", "People obey a rule only if they agree with its goal.", "People need written rules before they can act.", "People prefer simple rules to complicated ones."], "a": 1, "why": "사람들은 규칙에 쓰인 대로(죽은 뱀 = 돈) 움직였지, 규칙의 목적(뱀 줄이기)을 따르지 않았어요.", "mis": {"0": "지문에 없는 내용을 상식으로 짐작함", "2": "글의 논지와 반대로 이해함", "3": "지문 속 낱말만 보고 고름(근거 없음)", "4": "지문에 없는 내용을 상식으로 짐작함"}},
      ],
    },
    12: {
      title: "The Gift of Limits",
      passage: "We often assume that creativity flourishes when people are given unlimited freedom, with no rules, no deadlines, and no restrictions. Yet many artists and inventors report the opposite experience: faced with a blank page and endless options, they freeze, unsure of where to begin. Constraints, far from being obstacles that creativity must overcome, can supply the very structure that allows new ideas to take shape. When Dr. Seuss was challenged to write a children's book using only fifty different words, the result was Green Eggs and Ham, one of the best-selling children's books of all time. __A limit narrows the field of possibilities, forcing the mind to abandon familiar solutions and search more deeply for unusual ones.__ This is why some designers deliberately impose artificial restrictions on themselves, such as a tight budget or a single color. Rather than treating every limit as a threat to originality, then, we might recognize that {_}.",
      items: [
        {"skill": "inf", "tag": "빈칸 추론(글의 결론)", "q": "빈칸에 들어갈 말로 가장 알맞은 것은?", "opts": ["true creativity requires the removal of every rule", "only experienced artists can work well under pressure", "writing for children is harder than writing for adults", "a well-chosen limit can make original thinking possible", "a tight budget usually lowers the quality of design"], "a": 3, "why": "제한을 독창성의 위협으로 여기는 대신(Rather than ~) 제한이 새 아이디어의 틀이 된다는 걸 알아야 한다는 결론이에요.", "mis": {"0": "글의 논지와 반대로 이해함", "1": "지문에 없는 내용을 상식으로 짐작함", "2": "지문 속 낱말만 보고 고름(근거 없음)", "4": "글의 논지와 반대로 이해함"}},
        {"skill": "det", "tag": "논증 내용 불일치", "q": "윗글의 내용과 일치하지 않는 것은?", "opts": ["우리는 흔히 무한한 자유 속에서 창의성이 꽃핀다고 생각한다.", "Green Eggs and Ham은 출간 뒤 거의 팔리지 않았다.", "많은 예술가는 빈 종이 앞에서 어디서 시작할지 몰라 얼어붙는다고 말한다.", "닥터 수스는 50개의 서로 다른 낱말만으로 책을 써 보라는 도전을 받았다.", "일부 디자이너는 빠듯한 예산 같은 제한을 일부러 스스로 정한다."], "a": 1, "why": "one of the best-selling children's books of all time. 가장 많이 팔린 어린이 책 가운데 하나예요.", "mis": {"0": "세부 정보를 지문과 다르게 기억함", "2": "세부 정보를 지문과 다르게 기억함", "3": "세부 정보를 지문과 다르게 기억함", "4": "세부 정보를 지문과 다르게 기억함"}},
        {"skill": "sen", "tag": "분사구문이 든 긴 문장 해석", "q": "밑줄 친 문장의 뜻으로 가장 알맞은 것은?", "opts": ["제한은 가능성의 범위를 좁히기 때문에, 머리는 익숙한 해결책에 더 깊이 기대게 된다.", "머리가 익숙한 해결책을 버리면, 가능성의 범위가 좁아져서 특이한 해결책을 찾기 어려워진다.", "제한은 가능성의 범위를 넓혀서, 머리가 익숙한 해결책과 특이한 해결책을 함께 찾게 만든다.", "가능성의 범위를 좁히려면, 머리는 먼저 익숙한 해결책을 버리고 특이한 해결책을 찾아야 한다.", "제한은 가능성의 범위를 좁혀서, 머리가 익숙한 해결책을 버리고 특이한 해결책을 더 깊이 찾게 만든다."], "a": 4, "why": "주어 A limit, 동사 narrows. forcing the mind to abandon ~ and search ~는 그 결과를 말하는 분사구문이에요.", "mis": {"0": "문장 구조·부정 표현을 잘못 해석함", "1": "문장 구조·부정 표현을 잘못 해석함", "2": "낱말 뜻을 모름", "3": "문장 구조·부정 표현을 잘못 해석함"}},
        {"skill": "main", "tag": "논증의 요지", "q": "윗글의 요지로 가장 알맞은 것은?", "opts": ["적절한 제약은 오히려 창의적인 생각을 돕는다.", "창의성은 제한이 전혀 없을 때 가장 잘 발휘된다.", "어린이 책은 쉬운 낱말만으로 써야 한다.", "넉넉한 예산이 있어야 좋은 디자인이 나온다.", "창의성은 타고난 재능에서 나온다."], "a": 0, "why": "제약은 창의성의 장애물이기는커녕 새 아이디어의 틀이 된다는 글이에요.", "mis": {"1": "글의 논지와 반대로 이해함", "2": "지문 속 낱말만 보고 고름(근거 없음)", "3": "글의 논지와 반대로 이해함", "4": "지문에 없는 내용을 상식으로 짐작함"}},
        {"skill": "sen", "tag": "far from ~ing 표현", "q": "다음 문장의 far from being obstacles가 뜻하는 바로 가장 알맞은 것은?", "box": "Constraints, far from being obstacles that creativity must overcome, can supply the very structure that allows new ideas to take shape.", "opts": ["장애물에서 멀리 떨어져 있는", "장애물과 다름없는", "장애물이기는커녕", "장애물이 되기 직전인", "장애물보다 더 먼"], "a": 2, "why": "far from ~ing는 \"~하기는커녕, 전혀 ~이 아닌\"이에요. 제약은 장애물이기는커녕 틀을 준다는 뜻이에요.", "mis": {"0": "문장 구조·부정 표현을 잘못 해석함", "1": "문장 구조·부정 표현을 잘못 해석함", "3": "문장 구조·부정 표현을 잘못 해석함", "4": "문장 구조·부정 표현을 잘못 해석함"}},
      ],
    },
  },
  listen: {
    1: {
      kind: "single",
      items: [
        {"pt": "수와 낱말", "say": [["N", "One apple."]], "q": "들은 말에 맞는 그림을 고르세요.", "opts": [{"pic": "apple2"}, {"pic": "ballRed"}, {"pic": "apple1"}], "a": 2, "why": "one apple, 사과 한 개예요.", "mis": {"0": "색깔·수 같은 꾸밈 정보를 놓침", "1": "기본 낱말 뜻을 모름"}},
        {"pt": "색깔과 물건", "say": [["N", "A blue hat."]], "q": "들은 말에 맞는 그림을 고르세요.", "opts": [{"pic": "ballBlue"}, {"pic": "hatBlue"}, {"pic": "ballRed"}], "a": 1, "why": "a blue hat, 파란 모자예요. 파란 공은 hat이 아니에요.", "mis": {"0": "기본 낱말 뜻을 모름", "2": "기본 낱말 뜻을 모름"}},
        {"pt": "낱말 듣기", "say": [["N", "Bird."]], "q": "들은 낱말의 뜻을 고르세요.", "opts": ["새", "곰", "침대"], "a": 0, "why": "bird는 새예요. bed(침대)와 소리가 비슷해요.", "mis": {"1": "기본 낱말 뜻을 모름", "2": "비슷한 소리의 낱말과 혼동함"}},
        {"pt": "수와 복수형", "say": [["N", "Three cats."]], "q": "들은 말의 뜻을 고르세요.", "opts": ["모자 세 개", "고양이 두 마리", "고양이 세 마리"], "a": 2, "why": "three cats, 고양이 세 마리예요. cat과 hat은 소리가 비슷해요.", "mis": {"0": "비슷한 소리의 낱말과 혼동함", "1": "색깔·수 같은 꾸밈 정보를 놓침"}},
        {"pt": "색깔과 물건", "say": [["N", "A green cup."]], "q": "들은 말의 뜻을 고르세요.", "opts": ["초록색 모자", "초록색 컵", "빨간색 컵"], "a": 1, "why": "a green cup, 초록색 컵이에요. cup과 cap(모자)은 소리가 비슷해요.", "mis": {"0": "비슷한 소리의 낱말과 혼동함", "2": "색깔·수 같은 꾸밈 정보를 놓침"}},
      ],
    },
    2: {
      kind: "single",
      items: [
        {"pt": "문장 듣기", "say": [["N", "I have a red pencil."]], "q": "들은 문장의 뜻을 고르세요.", "opts": ["나는 빨간 펜이 있어요.", "나는 파란 연필이 있어요.", "나는 빨간 연필이 있어요."], "a": 2, "why": "a red pencil, 빨간 연필이에요. pen이 아니라 pencil이에요.", "mis": {"0": "비슷한 소리의 낱말과 혼동함", "1": "색깔·수 같은 꾸밈 정보를 놓침"}},
        {"pt": "날씨", "say": [["N", "It is cold today."]], "q": "오늘 날씨는 어떤가요?", "opts": ["더워요.", "추워요.", "바람이 불어요."], "a": 1, "why": "cold는 춥다는 뜻이에요.", "mis": {"0": "기본 낱말 뜻을 모름", "2": "기본 낱말 뜻을 모름"}},
        {"pt": "부탁하는 말", "say": [["N", "Sit down, please."]], "q": "무엇을 해 달라는 말인가요?", "opts": ["일어나 주세요.", "조용히 해 주세요.", "앉아 주세요."], "a": 2, "why": "sit down, 앉아 달라는 말이에요. 일어나는 건 stand up이에요.", "mis": {"0": "기본 낱말 뜻을 모름", "1": "들은 내용에 없는 것을 짐작함"}},
        {"pt": "기분", "say": [["N", "I am hungry."]], "q": "들은 문장의 뜻을 고르세요.", "opts": ["나는 배고파요.", "나는 화가 나요.", "나는 졸려요."], "a": 0, "why": "hungry는 배고프다는 뜻이에요. angry(화가 난)와 소리가 비슷해요.", "mis": {"1": "비슷한 소리의 낱말과 혼동함", "2": "기본 낱말 뜻을 모름"}},
        {"pt": "위치", "say": [["N", "The cat is on the bed."]], "q": "들은 문장의 뜻을 고르세요.", "opts": ["고양이가 침대 위에 있어요.", "고양이가 침대 아래에 있어요.", "개가 침대 위에 있어요."], "a": 0, "why": "on the bed, 침대 위예요. 아래는 under예요.", "mis": {"1": "위치·장소 표현을 혼동함", "2": "기본 낱말 뜻을 모름"}},
      ],
    },
    3: {
      kind: "single",
      items: [
        {"pt": "좋아하는 것", "say": [["W", "Do you like apples?"], ["M", "No, I don't. I like grapes."]], "q": "남자가 좋아하는 과일은?", "opts": ["사과", "바나나", "딸기", "포도"], "a": 3, "why": "No, I don't. I like grapes. 사과는 좋아하지 않고 포도를 좋아해요.", "mis": {"0": "부정(can't·no)을 놓침", "1": "들은 내용에 없는 것을 짐작함", "2": "기본 낱말 뜻을 모름"}},
        {"pt": "요일", "say": [["M", "What day is it today?"], ["W", "It's Thursday."]], "q": "오늘은 무슨 요일인가요?", "opts": ["화요일", "수요일", "목요일", "토요일"], "a": 2, "why": "It's Thursday, 목요일이에요. Tuesday(화요일)와 소리가 비슷해요.", "mis": {"0": "비슷한 소리의 낱말과 혼동함", "1": "숫자·때 정보를 잘못 들음", "3": "숫자·때 정보를 잘못 들음"}},
        {"pt": "수 세기", "say": [["W", "How many stickers do you have?"], ["M", "I have thirteen stickers."]], "q": "남자가 가진 스티커는 몇 장인가요?", "opts": ["3장", "13장", "30장", "33장"], "a": 1, "why": "thirteen stickers, 13장이에요. thirty(30)와 헷갈리기 쉬워요.", "mis": {"0": "숫자·때 정보를 잘못 들음", "2": "비슷한 소리의 낱말과 혼동함", "3": "숫자·때 정보를 잘못 들음"}},
        {"pt": "장소", "say": [["M", "Where is Mom?"], ["W", "She's in the kitchen. Dad is in the living room."]], "q": "엄마는 어디에 있나요?", "opts": ["부엌", "거실", "침실", "욕실"], "a": 0, "why": "She's in the kitchen, 엄마는 부엌에 있어요. 거실(living room)에 있는 사람은 아빠예요.", "mis": {"1": "들은 다른 정보와 섞어 혼동함", "2": "위치·장소 표현을 혼동함", "3": "위치·장소 표현을 혼동함"}},
        {"pt": "상태", "say": [["W", "How are you today?"], ["M", "I'm not good. I have a cold."]], "q": "남자는 어떤 상태인가요?", "opts": ["기분이 좋아요.", "추워요.", "배가 고파요.", "감기에 걸렸어요."], "a": 3, "why": "I have a cold, 감기에 걸렸어요. 여기서 cold는 '춥다'가 아니라 '감기'예요.", "mis": {"0": "부정(can't·no)을 놓침", "1": "들은 낱말만 보고 고름(근거 없음)", "2": "들은 내용에 없는 것을 짐작함"}},
      ],
    },
    4: {
      kind: "set",
      plays: 2,
      audio: [["W", "Tom, let's go to the zoo on Sunday. I want to see pandas."], ["M", "Great! Can my little sister come?"], ["W", "Sure. Let's meet at the bus stop at nine."], ["M", "Can we meet at ten? I have a piano lesson."], ["W", "Okay. I'll bring some snacks."]],
      items: [
        {"pt": "세부 정보", "q": "여자가 동물원에서 보고 싶어 하는 동물은?", "opts": ["사자", "펭귄", "원숭이", "판다"], "a": 3, "why": "I want to see pandas. 판다예요.", "mis": {"0": "기본 낱말 뜻을 모름", "1": "비슷한 소리의 낱말과 혼동함", "2": "들은 내용에 없는 것을 짐작함"}},
        {"pt": "숫자 정보", "q": "두 사람은 몇 시에 만나기로 했나요?", "opts": ["8시", "9시", "10시", "11시"], "a": 2, "why": "Can we meet at ten? Okay. 처음 말한 9시에서 10시로 바뀌었어요.", "mis": {"0": "숫자·때 정보를 잘못 들음", "1": "들은 다른 정보와 섞어 혼동함", "3": "숫자·때 정보를 잘못 들음"}},
        {"pt": "장소", "q": "두 사람은 어디에서 만나기로 했나요?", "opts": ["버스 정류장", "동물원 앞", "남자의 집", "지하철역"], "a": 0, "why": "Let's meet at the bus stop. 버스 정류장이에요.", "mis": {"1": "들은 다른 정보와 섞어 혼동함", "2": "들은 내용에 없는 것을 짐작함", "3": "기본 낱말 뜻을 모름"}},
        {"pt": "세부 정보", "q": "남자가 함께 데려가고 싶어 하는 사람은?", "opts": ["남자의 남동생", "여자의 여동생", "피아노 선생님", "남자의 여동생"], "a": 3, "why": "Can my little sister come? 남자(Tom)의 여동생이에요.", "mis": {"0": "기본 낱말 뜻을 모름", "1": "말하는 사람·관계를 잘못 짚음", "2": "들은 낱말만 보고 고름(근거 없음)"}},
        {"pt": "세부 정보", "q": "여자가 가져가겠다고 한 것은?", "opts": ["도시락", "물병", "간식", "피아노 책"], "a": 2, "why": "I'll bring some snacks. 간식이에요.", "mis": {"0": "기본 낱말 뜻을 모름", "1": "들은 내용에 없는 것을 짐작함", "3": "들은 다른 정보와 섞어 혼동함"}},
      ],
    },
    5: {
      kind: "set",
      plays: 2,
      audio: [["W", "Dad, have you seen my blue umbrella?"], ["M", "Isn't it by the front door?"], ["W", "No. I think I left it on the bus yesterday."], ["M", "Then take my black one. It will rain soon."], ["W", "Thanks. I'll be back after my piano class."]],
      items: [
        {"pt": "세부 정보", "q": "여자가 찾는 우산은 무슨 색인가요?", "opts": ["검은색", "빨간색", "파란색", "노란색"], "a": 2, "why": "my blue umbrella, 파란색이에요. 검은 우산은 아빠 것이에요.", "mis": {"0": "들은 다른 정보와 섞어 혼동함", "1": "색깔·수 같은 꾸밈 정보를 놓침", "3": "색깔·수 같은 꾸밈 정보를 놓침"}},
        {"pt": "장소", "q": "여자가 우산을 두고 온 곳은?", "opts": ["현관 앞", "버스 안", "버스 정류장", "학교 교실"], "a": 1, "why": "I left it on the bus. 버스 안이에요. 현관(front door)은 아빠가 짐작한 곳이에요.", "mis": {"0": "들은 다른 정보와 섞어 혼동함", "2": "위치·장소 표현을 혼동함", "3": "들은 내용에 없는 것을 짐작함"}},
        {"pt": "숫자 정보", "q": "여자가 우산을 두고 온 때는?", "opts": ["어제", "오늘 아침", "지난주", "오늘 오후"], "a": 0, "why": "I left it on the bus yesterday. 어제예요.", "mis": {"1": "숫자·때 정보를 잘못 들음", "2": "숫자·때 정보를 잘못 들음", "3": "들은 다른 정보와 섞어 혼동함"}},
        {"pt": "다음 행동", "q": "여자가 오늘 가지고 나갈 것은?", "opts": ["자기 우산", "새 우산", "아빠의 비옷", "아빠의 우산"], "a": 3, "why": "Then take my black one. 아빠의 우산을 가져가요. one은 우산(umbrella)을 가리켜요.", "mis": {"0": "부정(can't·no)을 놓침", "1": "들은 내용에 없는 것을 짐작함", "2": "기본 낱말 뜻을 모름"}},
        {"pt": "세부 정보", "q": "여자가 나가서 하고 올 일은?", "opts": ["피아노 수업", "미술 수업", "수영 수업", "우산 사러 가기"], "a": 0, "why": "I'll be back after my piano class. 피아노 수업이에요.", "mis": {"1": "기본 낱말 뜻을 모름", "2": "들은 내용에 없는 것을 짐작함", "3": "들은 낱말만 보고 고름(근거 없음)"}},
      ],
    },
    6: {
      kind: "set",
      plays: 2,
      audio: [["W", "Hello, everyone. My name is Sora, and I want to tell you about my hobby. I make cookies with my grandmother every Sunday. Last week, we made forty cookies and gave half of them to our neighbors. Next month, I will join a baking class at the community center."]],
      items: [
        {"pt": "주제, 목적", "q": "말하는 사람이 소개하는 것은?", "opts": ["자신의 취미", "가족 여행", "이웃 소개", "주민센터 행사"], "a": 0, "why": "I want to tell you about my hobby. 자신의 취미를 소개해요.", "mis": {"1": "들은 내용에 없는 것을 짐작함", "2": "들은 낱말만 보고 고름(근거 없음)", "3": "들은 낱말만 보고 고름(근거 없음)"}},
        {"pt": "세부 정보", "q": "말하는 사람은 누구와 함께 만드나요?", "opts": ["엄마", "이웃", "할머니", "친구들"], "a": 2, "why": "with my grandmother, 할머니와 함께 만들어요. mother(엄마)와 헷갈리지 마세요.", "mis": {"0": "비슷한 소리의 낱말과 혼동함", "1": "들은 다른 정보와 섞어 혼동함", "3": "들은 내용에 없는 것을 짐작함"}},
        {"pt": "숫자 정보", "q": "지난주에 이웃에게 준 쿠키는 몇 개인가요?", "opts": ["7개", "20개", "40개", "80개"], "a": 1, "why": "made forty cookies and gave half of them, 40개의 절반인 20개예요.", "mis": {"0": "비슷한 소리의 낱말과 혼동함", "2": "조건·계산을 잘못 적용함", "3": "조건·계산을 잘못 적용함"}},
        {"pt": "세부 정보", "q": "말하는 사람이 만드는 때는?", "opts": ["매주 토요일", "매달 첫째 주", "지난주에만", "매주 일요일"], "a": 3, "why": "every Sunday, 매주 일요일이에요.", "mis": {"0": "숫자·때 정보를 잘못 들음", "1": "들은 다른 정보와 섞어 혼동함", "2": "들은 다른 정보와 섞어 혼동함"}},
        {"pt": "세부 정보", "q": "말하는 사람이 다음 달에 할 일은?", "opts": ["이웃 초대하기", "베이킹 수업 듣기", "쿠키 가게 열기", "주민센터에서 일하기"], "a": 1, "why": "Next month, I will join a baking class. 베이킹(빵과 과자 굽기) 수업을 들어요.", "mis": {"0": "들은 다른 정보와 섞어 혼동함", "2": "들은 내용에 없는 것을 짐작함", "3": "들은 낱말만 보고 고름(근거 없음)"}},
      ],
    },
    7: {
      kind: "set",
      plays: 1,
      audio: [["M", "Jisu, Mom's birthday is this Thursday. What should we get her?"], ["W", "How about a scarf? She lost hers last month."], ["M", "Good idea, but Dad already bought her one."], ["W", "Oh, really? Then let's make a photo album with our family pictures."], ["M", "Great. I'll print the pictures tonight."], ["W", "And I'll buy an album after school tomorrow."]],
      items: [
        {"pt": "숫자 정보", "q": "엄마의 생신은 무슨 요일인가요?", "opts": ["화요일", "목요일", "토요일", "일요일"], "a": 1, "why": "Mom's birthday is this Thursday. 목요일이에요. Tuesday(화요일)와 헷갈리지 마세요.", "mis": {"0": "비슷한 소리의 낱말과 혼동함", "2": "숫자·때 정보를 잘못 들음", "3": "숫자·때 정보를 잘못 들음"}},
        {"pt": "이유", "q": "여자가 처음 말한 선물을 사지 않기로 한 이유는?", "opts": ["아빠가 이미 사 드려서", "엄마가 싫어할 것 같아서", "엄마가 지난달에 하나 사서", "아빠가 반대해서"], "a": 0, "why": "Dad already bought her one. 아빠가 이미 목도리를 사 드렸어요.", "mis": {"1": "들은 내용에 없는 것을 짐작함", "2": "들은 다른 정보와 섞어 혼동함", "3": "들은 낱말만 보고 고름(근거 없음)"}},
        {"pt": "세부 정보", "q": "두 사람이 준비하기로 한 선물은?", "opts": ["목도리", "가족사진 액자", "사진 앨범", "꽃다발"], "a": 2, "why": "Then let's make a photo album. 사진 앨범이에요. 목도리는 처음 말했다가 그만둔 선물이에요.", "mis": {"0": "들은 다른 정보와 섞어 혼동함", "1": "들은 낱말만 보고 고름(근거 없음)", "3": "들은 내용에 없는 것을 짐작함"}},
        {"pt": "숫자 정보", "q": "여자가 물건을 사러 가기로 한 때는?", "opts": ["오늘 밤", "내일 아침", "이번 주말", "내일 방과 후"], "a": 3, "why": "I'll buy an album after school tomorrow. 내일 방과 후예요. 오늘 밤은 남자가 사진을 뽑는 때예요.", "mis": {"0": "말하는 사람·관계를 잘못 짚음", "1": "숫자·때 정보를 잘못 들음", "2": "들은 내용에 없는 것을 짐작함"}},
        {"pt": "말하는 사람", "q": "두 사람의 관계는?", "opts": ["남매", "엄마와 아들", "아빠와 딸", "같은 반 친구"], "a": 0, "why": "Mom's birthday, our family pictures. 같은 엄마의 생신을 챙기는 남매예요.", "mis": {"1": "말하는 사람·관계를 잘못 짚음", "2": "말하는 사람·관계를 잘못 짚음", "3": "말하는 사람·관계를 잘못 짚음"}},
      ],
    },
    8: {
      kind: "set",
      plays: 1,
      audio: [["M", "Hello, Bella's Kitchen. How can I help you?"], ["W", "I'd like to book a table for four people this Saturday at six."], ["M", "Sorry, we're fully booked at six. How about seven?"], ["W", "Seven is fine. Do you have a table by the window?"], ["M", "Yes, we do. Could I have your name and phone number, please?"]],
      items: [
        {"pt": "주제, 목적", "q": "여자가 전화한 목적은?", "opts": ["예약을 취소하려고", "음식을 배달시키려고", "창가 자리가 있는지만 물으려고", "식당 자리를 예약하려고"], "a": 3, "why": "I'd like to book a table. 자리를 예약하려고 전화했어요.", "mis": {"0": "들은 낱말만 보고 고름(근거 없음)", "1": "들은 내용에 없는 것을 짐작함", "2": "주제보다 좁거나 다른 내용을 고름"}},
        {"pt": "숫자 정보", "q": "예약한 시각은?", "opts": ["5시", "6시", "7시", "8시"], "a": 2, "why": "Sorry, we're fully booked at six. How about seven? Seven is fine. 6시가 꽉 차서 7시로 정했어요.", "mis": {"0": "숫자·때 정보를 잘못 들음", "1": "들은 다른 정보와 섞어 혼동함", "3": "숫자·때 정보를 잘못 들음"}},
        {"pt": "숫자 정보", "q": "예약한 사람 수는?", "opts": ["2명", "4명", "6명", "7명"], "a": 1, "why": "a table for four people, 4명이에요. 6(six)과 7(seven)은 시각이에요.", "mis": {"0": "숫자·때 정보를 잘못 들음", "2": "들은 다른 정보와 섞어 혼동함", "3": "들은 다른 정보와 섞어 혼동함"}},
        {"pt": "세부 정보", "q": "예약한 요일은?", "opts": ["금요일", "토요일", "일요일", "월요일"], "a": 1, "why": "this Saturday, 이번 주 토요일이에요.", "mis": {"0": "숫자·때 정보를 잘못 들음", "2": "숫자·때 정보를 잘못 들음", "3": "숫자·때 정보를 잘못 들음"}},
        {"pt": "다음 행동", "q": "여자가 바로 다음에 할 일은?", "opts": ["이름과 전화번호를 말한다", "다른 식당에 전화한다", "식당으로 바로 간다", "창가 자리로 자리를 옮긴다"], "a": 0, "why": "Could I have your name and phone number? 이름과 전화번호를 말해요.", "mis": {"1": "부정(can't·no)을 놓침", "2": "들은 내용에 없는 것을 짐작함", "3": "들은 낱말만 보고 고름(근거 없음)"}},
      ],
    },
    9: {
      kind: "set",
      plays: 1,
      audio: [["W", "Welcome to Sunny Hill Farm, everyone. I'm Kate, and I'll be your guide today. First, we'll visit the cows and learn how milk gets from the farm to your table. After that, you can pick strawberries for about thirty minutes. Please don't eat them in the field, because we need to wash them first. Lunch will be served at twelve-thirty in the big red barn. Before we start, please put on the boots by the gate. Have fun!"]],
      items: [
        {"pt": "말하는 사람", "q": "말하는 사람은?", "opts": ["농장 안내원", "농장 주인", "학교 선생님", "우유 공장 직원"], "a": 0, "why": "I'm Kate, and I'll be your guide today. 농장을 안내하는 사람이에요.", "mis": {"1": "말하는 사람·관계를 잘못 짚음", "2": "들은 내용에 없는 것을 짐작함", "3": "들은 다른 정보와 섞어 혼동함"}},
        {"pt": "다음 행동", "q": "듣는 사람들이 가장 먼저 해야 할 일은?", "opts": ["소 보러 가기", "딸기 따기", "점심 먹기", "장화 신기"], "a": 3, "why": "Before we start, please put on the boots. 출발하기 전에 장화부터 신어요. 소 보기는 그다음이에요.", "mis": {"0": "일의 순서(먼저 할 일)를 놓침", "1": "일의 순서(먼저 할 일)를 놓침", "2": "일의 순서(먼저 할 일)를 놓침"}},
        {"pt": "숫자 정보", "q": "딸기를 딸 수 있는 시간은?", "opts": ["약 13분", "약 30분", "약 1시간", "약 1시간 30분"], "a": 1, "why": "pick strawberries for about thirty minutes, 약 30분이에요.", "mis": {"0": "비슷한 소리의 낱말과 혼동함", "2": "숫자·때 정보를 잘못 들음", "3": "숫자·때 정보를 잘못 들음"}},
        {"pt": "이유", "q": "밭에서 딸기를 먹으면 안 되는 이유는?", "opts": ["곧 점심을 먹어야 해서", "딸기 값을 내야 해서", "먼저 씻어야 해서", "소에게 줘야 해서"], "a": 2, "why": "because we need to wash them first. 먼저 씻어야 해요.", "mis": {"0": "들은 다른 정보와 섞어 혼동함", "1": "들은 내용에 없는 것을 짐작함", "3": "들은 다른 정보와 섞어 혼동함"}},
        {"pt": "장소", "q": "점심을 먹는 곳은?", "opts": ["작은 빨간 헛간", "큰 빨간 헛간", "정문 앞", "딸기밭"], "a": 1, "why": "in the big red barn, 큰 빨간 헛간이에요. 정문(gate) 옆은 장화가 있는 곳이에요.", "mis": {"0": "색깔·수 같은 꾸밈 정보를 놓침", "2": "들은 다른 정보와 섞어 혼동함", "3": "들은 다른 정보와 섞어 혼동함"}},
      ],
    },
    10: {
      kind: "set",
      plays: 1,
      audio: [["M", "Sora, have you chosen a topic for the science fair yet?"], ["W", "I was going to grow beans under different colored lights, but that would take at least a month."], ["M", "And the fair is in two weeks, right?"], ["W", "Exactly. So now I'm thinking of testing which paper towel brand absorbs the most water."], ["M", "That sounds easy to do at home. Do you need any help?"], ["W", "Actually, yes. Could you lend me your kitchen scale this weekend?"]],
      items: [
        {"pt": "주제, 목적", "q": "대화의 주제는?", "opts": ["과학 박람회 날짜가 갑자기 바뀐 까닭", "남자가 과학 박람회를 준비하는 과정", "식물을 더 빨리 키울 수 있는 방법", "과학 박람회 실험 주제를 바꾼 사정", "실험 결과를 잘 발표하는 여러 방법"], "a": 3, "why": "처음 생각한 실험 대신 새 실험을 하기로 한 이야기예요.", "mis": {"0": "들은 다른 정보와 섞어 혼동함", "1": "말하는 사람·관계를 잘못 짚음", "2": "주제보다 좁거나 다른 내용을 고름", "4": "들은 내용에 없는 것을 짐작함"}},
        {"pt": "이유", "q": "여자가 처음 생각한 실험을 하지 않기로 한 이유는?", "opts": ["시간이 너무 오래 걸려서", "실험 재료가 너무 비싸서", "빛을 비출 램프가 없어서", "콩이 잘 자라지 않아서", "박람회가 한 달 뒤라서"], "a": 0, "why": "that would take at least a month. 박람회는 2주 뒤인데 한 달 넘게 걸려요.", "mis": {"1": "들은 내용에 없는 것을 짐작함", "2": "들은 낱말만 보고 고름(근거 없음)", "3": "들은 낱말만 보고 고름(근거 없음)", "4": "숫자·때 정보를 잘못 들음"}},
        {"pt": "숫자 정보", "q": "과학 박람회까지 남은 기간은?", "opts": ["1주", "2주", "3주", "1달", "2달"], "a": 1, "why": "the fair is in two weeks, 2주 뒤예요. 한 달은 콩 키우기에 걸리는 시간이에요.", "mis": {"0": "숫자·때 정보를 잘못 들음", "2": "숫자·때 정보를 잘못 들음", "3": "들은 다른 정보와 섞어 혼동함", "4": "숫자·때 정보를 잘못 들음"}},
        {"pt": "세부 정보", "q": "여자가 새로 하려는 실험은?", "opts": ["색깔 빛에 따라 콩이 자라는 속도 비교", "종이 타월 브랜드별 물 흡수량 비교", "어떤 종이가 가장 빨리 타는지 비교", "물에 잘 녹는 종이를 직접 만들기", "식물마다 마시는 물의 양 비교"], "a": 1, "why": "testing which paper towel brand absorbs the most water. 종이 타월이 물을 얼마나 빨아들이는지 비교해요.", "mis": {"0": "들은 다른 정보와 섞어 혼동함", "2": "들은 내용에 없는 것을 짐작함", "3": "들은 낱말만 보고 고름(근거 없음)", "4": "들은 다른 정보와 섞어 혼동함"}},
        {"pt": "부탁하는 말", "q": "여자가 남자에게 부탁한 것은?", "opts": ["주말에 집에 와서 도와 달라", "주말에 부엌을 빌려 달라", "과학 박람회에 같이 나가 달라", "실험 주제를 대신 정해 달라", "주말에 부엌 저울을 빌려 달라"], "a": 4, "why": "Could you lend me your kitchen scale this weekend? 부엌 저울을 빌려 달라고 했어요.", "mis": {"0": "들은 다른 정보와 섞어 혼동함", "1": "들은 낱말만 보고 고름(근거 없음)", "2": "들은 내용에 없는 것을 짐작함", "3": "들은 낱말만 보고 고름(근거 없음)"}},
      ],
    },
    11: {
      kind: "set",
      plays: 1,
      audio: [["W", "Good morning, residents. Starting this Saturday, our city will launch a new bike-sharing program. You'll find two hundred bikes at forty stations across downtown. To rent a bike, simply download the City Ride app and scan the code on the bike. The first thirty minutes are free, and after that, it costs one dollar for every fifteen minutes. Please remember to return bikes to any station by ten p.m. We hope this program helps reduce traffic and keeps our air cleaner."]],
      items: [
        {"pt": "주제, 목적", "q": "방송의 목적은?", "opts": ["새 공공 자전거 대여 제도를 알리려고", "자전거 도로 공사 일정을 알리려고", "자전거 안전 수칙을 알리려고", "자전거 정류소 위치 변경을 알리려고", "도심 교통 혼잡 대책을 설명하려고"], "a": 0, "why": "our city will launch a new bike-sharing program. 새 자전거 공유 제도를 알려요.", "mis": {"1": "들은 내용에 없는 것을 짐작함", "2": "들은 낱말만 보고 고름(근거 없음)", "3": "들은 다른 정보와 섞어 혼동함", "4": "주제보다 좁거나 다른 내용을 고름"}},
        {"pt": "숫자 정보", "q": "자전거를 1시간 동안 타면 내야 할 요금은?", "opts": ["0달러", "1달러", "2달러", "3달러", "4달러"], "a": 2, "why": "처음 30분은 무료이고, 남은 30분은 15분마다 1달러라서 2달러예요.", "mis": {"0": "조건·계산을 잘못 적용함", "1": "조건·계산을 잘못 적용함", "3": "조건·계산을 잘못 적용함", "4": "조건·계산을 잘못 적용함"}},
        {"pt": "세부 정보", "q": "자전거를 빌리는 방법은?", "opts": ["정류소 직원에게 신분증을 보여 준다", "정류소 기계에 요금을 먼저 넣는다", "자전거 코드를 받아 시청 웹사이트에 적는다", "시청에서 미리 회원 카드를 만든다", "앱을 내려받아 자전거의 코드를 찍는다"], "a": 4, "why": "download the City Ride app and scan the code on the bike. 앱을 받고 자전거 코드를 찍어요.", "mis": {"0": "들은 내용에 없는 것을 짐작함", "1": "들은 다른 정보와 섞어 혼동함", "2": "들은 낱말만 보고 고름(근거 없음)", "3": "들은 낱말만 보고 고름(근거 없음)"}},
        {"pt": "숫자 정보", "q": "자전거 정류소는 모두 몇 곳인가요?", "opts": ["4곳", "14곳", "40곳", "200곳", "400곳"], "a": 2, "why": "two hundred bikes at forty stations, 정류소는 40곳이에요. 200은 자전거 수예요.", "mis": {"0": "숫자·때 정보를 잘못 들음", "1": "비슷한 소리의 낱말과 혼동함", "3": "들은 다른 정보와 섞어 혼동함", "4": "숫자·때 정보를 잘못 들음"}},
        {"pt": "세부 정보", "q": "자전거를 돌려주는 곳은?", "opts": ["빌린 정류소에만", "시청 앞 정류소에만", "도심의 자전거 가게에", "아무 정류소에나", "집 근처 아무 곳에나"], "a": 3, "why": "return bikes to any station, 어느 정류소에 돌려줘도 돼요.", "mis": {"0": "위치·장소 표현을 혼동함", "1": "들은 내용에 없는 것을 짐작함", "2": "들은 낱말만 보고 고름(근거 없음)", "4": "위치·장소 표현을 혼동함"}},
      ],
    },
    12: {
      kind: "set",
      plays: 1,
      audio: [["M", "Good morning, class. Today we'll discuss why cities are often warmer than the surrounding countryside, a pattern known as the urban heat island effect. One major cause is that roads and buildings absorb heat during the day and release it slowly at night. Another is the lack of trees, which normally cool the air by releasing water. Heat from cars and air conditioners adds to the problem. Fortunately, cities can respond. Planting street trees and painting roofs white can lower temperatures noticeably. In our next class, we'll examine how one city reduced its summer temperatures."]],
      items: [
        {"pt": "주제, 목적", "q": "강의의 주제는?", "opts": ["에어컨 사용을 줄이는 여러 가지 방법", "시골 마을의 인구가 계속 줄어드는 까닭", "도시의 전기 사용이 계속 느는 까닭", "지구 온난화가 도시에 주는 여러 피해", "도시가 시골보다 더 더운 까닭과 대책"], "a": 4, "why": "why cities are often warmer than the surrounding countryside와 cities can respond, 까닭과 대책을 다뤄요.", "mis": {"0": "주제보다 좁거나 다른 내용을 고름", "1": "들은 낱말만 보고 고름(근거 없음)", "2": "주제보다 좁거나 다른 내용을 고름", "3": "들은 내용에 없는 것을 짐작함"}},
        {"pt": "세부 정보", "q": "강의에 따르면, 도로와 건물이 도시를 덥게 만드는 방식은?", "opts": ["낮에 열을 흡수했다가 밤에 천천히 내보낸다", "밤에 열을 흡수했다가 낮에 천천히 내보낸다", "낮에 흡수한 열을 그 자리에서 곧바로 내보낸다", "바람을 막아 공기가 흐르지 못하게 한다", "자동차에서 나온 열을 모아 두었다가 내보낸다"], "a": 0, "why": "absorb heat during the day and release it slowly at night. 낮에 흡수하고 밤에 천천히 내보내요.", "mis": {"1": "숫자·때 정보를 잘못 들음", "2": "들은 낱말만 보고 고름(근거 없음)", "3": "들은 내용에 없는 것을 짐작함", "4": "들은 다른 정보와 섞어 혼동함"}},
        {"pt": "세부 정보", "q": "강의에서 지붕에 대해 제안한 방법은?", "opts": ["검은색으로 칠하기", "나무와 풀로 덮기", "태양광판 달기", "흰색으로 칠하기", "더 높게 다시 짓기"], "a": 3, "why": "painting roofs white, 지붕을 흰색으로 칠해요. 나무는 지붕이 아니라 길에 심는 거예요.", "mis": {"0": "색깔·수 같은 꾸밈 정보를 놓침", "1": "들은 다른 정보와 섞어 혼동함", "2": "들은 내용에 없는 것을 짐작함", "4": "들은 낱말만 보고 고름(근거 없음)"}},
        {"pt": "추론", "q": "다음 수업에서 다룰 내용은?", "opts": ["도시와 시골의 겨울 기온 비교", "에어컨이 전기 사용에 주는 영향", "한 도시가 여름 기온을 낮춘 사례", "자동차의 열을 줄이는 새 기술", "열섬 현상을 처음 발견한 사람"], "a": 2, "why": "we'll examine how one city reduced its summer temperatures. 한 도시의 사례를 다뤄요.", "mis": {"0": "숫자·때 정보를 잘못 들음", "1": "들은 낱말만 보고 고름(근거 없음)", "3": "들은 낱말만 보고 고름(근거 없음)", "4": "들은 내용에 없는 것을 짐작함"}},
        {"pt": "이유", "q": "강의에 따르면, 나무가 부족하면 도시가 더 더워지는 까닭은?", "opts": ["나무가 공기 중의 물을 빨아들이지 못해서", "나무가 물을 내보내 공기를 식히는 일이 줄어서", "나무가 없으면 바람이 더 세게 불어서", "자동차의 열을 막아 줄 나무가 없어서", "나무가 줄어 시골 공기가 도시로 오지 못해서"], "a": 1, "why": "trees, which normally cool the air by releasing water. 나무는 물을 내보내 공기를 식혀요.", "mis": {"0": "들은 낱말만 보고 고름(근거 없음)", "2": "들은 내용에 없는 것을 짐작함", "3": "들은 다른 정보와 섞어 혼동함", "4": "들은 낱말만 보고 고름(근거 없음)"}},
      ],
    },
  },
};
