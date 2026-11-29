// 아이비 그래머 문제집 (11/11 원장님: 개념책과 문제집을 따로)
// 학원에서 직접 쓴 문제예요. 강마다 같은 유형끼리 묶어요. 모양: { 강의 대표 개념 번호: [[유형, 발문, [[문제, 정답], ...]], ...] }
// 유형 이름은 강마다 같은 말을 써요: 빈칸 채우기, 알맞은 것 고르기, 틀린 곳 고치기, 바꿔 쓰기, 영작하기
export const WORKBOOK = {
  be_form: [
    ['빈칸 채우기', '빈칸에 알맞은 be동사의 현재형을 쓰시오.', [
      ['I ______ a middle school student.', 'am'], ['My parents ______ in the living room.', 'are'], ['This bag ______ very heavy.', 'is'],
      ['You and Jinho ______ good friends.', 'are'], ['The children ______ hungry now.', 'are'], ['Her name ______ Sora.', 'is'],
    ]],
    ['빈칸 채우기', '빈칸에 알맞은 be동사의 과거형을 쓰시오.', [
      ['I ______ sick yesterday.', 'was'], ['They ______ at the library last night.', 'were'], ['The movie ______ really funny.', 'was'],
      ['You ______ late for school this morning.', 'were'], ['My shoes ______ wet an hour ago.', 'were'],
    ]],
    ['알맞은 것 고르기', '괄호 안에서 알맞은 것을 고르시오.', [
      ['Those boxes (is / are) empty.', 'are'], ['Minsu and I (am / are) in the same class.', 'are'], ['It (is / was) cold last winter.', 'was'],
      ["(Its / It's) my new bike.", "It's"], ['The people in the park (was / were) happy.', 'were'],
    ]],
    ['틀린 곳 고치기', '틀린 곳을 찾아 바르게 고치시오.', [
      ['He are my English teacher.', 'are → is'], ['You was very kind to me yesterday.', 'was → were'], ['These book is interesting.', 'book is → books are'],
      ["I amn't tired.", "amn't → am not (I'm not)"], ['My sister and I am twins.', 'am → are'],
    ]],
    ['바꿔 쓰기', '주어를 괄호 안의 말로 바꿔 문장을 다시 쓰시오.', [
      ['It is a small box. (They)', 'They are small boxes.'], ['I was at home. (We)', 'We were at home.'], ['She is a doctor. (They)', 'They are doctors.'],
      ['They are in the kitchen. (He)', 'He is in the kitchen.'],
    ]],
    ['영작하기', '우리말과 뜻이 같도록 괄호 안의 말을 바르게 배열하시오.', [
      ['내 열쇠는 책상 위에 있다. (on, my keys, the desk, are)', 'My keys are on the desk.'], ['그 시험은 쉬웠다. (easy, the test, was)', 'The test was easy.'],
      ['우리는 지금 아주 바쁘다. (very, are, busy, we, now)', 'We are very busy now.'],
    ]],
  ],
  be_negative: [
    ['바꿔 쓰기', '다음 문장을 부정문으로 바꿔 쓰시오.', [
      ['I am sleepy.', 'I am not sleepy.'], ['She is my cousin.', "She is not (isn't) my cousin."], ['They were at the party.', "They were not (weren't) at the party."],
      ['The water is clean.', "The water is not (isn't) clean."], ['We are late.', "We are not (aren't) late."],
    ]],
    ['바꿔 쓰기', '다음 문장을 의문문으로 바꿔 쓰시오.', [
      ['You are ready.', 'Are you ready?'], ['He is a singer.', 'Is he a singer?'], ['The shops were open.', 'Were the shops open?'],
      ['It was rainy yesterday.', 'Was it rainy yesterday?'], ['These are your gloves.', 'Are these your gloves?'],
    ]],
    ['빈칸 채우기', '대화의 빈칸에 알맞은 말을 쓰시오.', [
      ['A: Are you a new student? B: Yes, ______ ______.', 'I am'], ["A: Is your father a cook? B: No, ______ ______.", "he isn't"],
      ["A: Were they in the gym? B: No, ______ ______.", "they weren't"], ['A: Is this your pencil? B: Yes, ______ ______.', 'it is'],
      ['A: Are those your shoes? B: Yes, ______ ______.', 'they are'],
    ]],
    ['알맞은 것 고르기', '괄호 안에서 알맞은 것을 고르시오.', [
      ["He (isn't / doesn't) tall.", "isn't"], ['(Is / Are) your friends kind?', 'Are'], ["We (wasn't / weren't) tired last night.", "weren't"],
      ['(Was / Were) the test difficult?', 'Was'],
    ]],
    ['틀린 곳 고치기', '틀린 곳을 찾아 바르게 고치시오.', [
      ['She not is busy today.', 'not is → is not'], ["Yes, I'm.", "I'm → I am"], ['Is Tom and Jane students?', 'Is → Are'],
      ["He doesn't is hungry.", "doesn't is → isn't"],
    ]],
    ['영작하기', '우리말과 뜻이 같도록 괄호 안의 말을 바르게 배열하시오.', [
      ['그는 내 남동생이 아니다. (my, not, brother, he, is)', 'He is not my brother.'], ['너는 어제 집에 있었니? (home, you, at, were, yesterday)', 'Were you at home yesterday?'],
      ['이것들은 네 책이니? (books, these, your, are)', 'Are these your books?'],
    ]],
  ],
  verb_present: [
    ['빈칸 채우기', '괄호 안의 동사를 현재형으로 알맞게 바꿔 쓰시오.', [
      ['My sister ______ English every day. (study)', 'studies'], ['He ______ TV after dinner. (watch)', 'watches'], ['We ______ soccer on Saturdays. (play)', 'play'],
      ['Mr. Kim ______ two dogs. (have)', 'has'], ['The bus ______ at eight. (go)', 'goes'], ['She ______ her hands before meals. (wash)', 'washes'],
    ]],
    ['알맞은 것 고르기', '괄호 안에서 알맞은 것을 고르시오.', [
      ['They (live / lives) near the school.', 'live'], ['My father (cook / cooks) on Sundays.', 'cooks'], ['Tom and Amy (like / likes) music.', 'like'],
      ['The baby (cry / cries) at night.', 'cries'], ['She (enjoys / enjoies) cooking.', 'enjoys'],
    ]],
    ['틀린 곳 고치기', '틀린 곳을 찾아 바르게 고치시오.', [
      ['She is likes pizza.', 'is likes → likes'], ['He haves a new phone.', 'haves → has'], ['My friends plays games together.', 'plays → play'],
      ['The sun rise in the east.', 'rise → rises'], ['Jina studys math hard.', 'studys → studies'],
    ]],
    ['바꿔 쓰기', '주어를 괄호 안의 말로 바꿔 문장을 다시 쓰시오.', [
      ['I get up at seven. (He)', 'He gets up at seven.'], ['They teach science. (She)', 'She teaches science.'], ['We carry heavy boxes. (My brother)', 'My brother carries heavy boxes.'],
      ['She does her homework. (I)', 'I do my homework.'],
    ]],
    ['영작하기', '우리말과 뜻이 같도록 괄호 안의 말을 바르게 배열하시오.', [
      ['그녀는 매일 아침 우유를 마신다. (milk, every morning, drinks, she)', 'She drinks milk every morning.'],
      ['내 남동생은 방과 후에 농구를 한다. (after school, my brother, basketball, plays)', 'My brother plays basketball after school.'],
    ]],
  ],
  verb_past: [
    ['빈칸 채우기', '괄호 안의 동사를 과거형으로 바꿔 쓰시오.', [
      ['I ______ my room yesterday. (clean)', 'cleaned'], ['She ______ to Busan last week. (go)', 'went'], ['We ______ pizza for lunch. (eat)', 'ate'],
      ['He ______ at the red light. (stop)', 'stopped'], ['They ______ hard for the test. (study)', 'studied'], ['I ______ a letter to my friend. (write)', 'wrote'],
      ['My mom ______ a cake for me. (make)', 'made'], ['He ______ the book last month. (read)', 'read'],
    ]],
    ['알맞은 것 고르기', '괄호 안에서 알맞은 것을 고르시오.', [
      ['I (see / saw) him two days ago.', 'saw'], ['She (buys / bought) a new bag last Sunday.', 'bought'], ['We (live / lived) in Seoul in 2020.', 'lived'],
      ['He (takes / took) a shower every morning.', 'takes'], ['They (come / came) home late last night.', 'came'],
    ]],
    ['틀린 곳 고치기', '틀린 곳을 찾아 바르게 고치시오.', [
      ['She goed to bed early.', 'goed → went'], ['I planed a trip last year.', 'planed → planned'], ['He cutted the paper.', 'cutted → cut'],
      ['We haved a good time yesterday.', 'haved → had'], ['They studyed English last night.', 'studyed → studied'],
    ]],
    ['바꿔 쓰기', '다음 문장을 과거 시제로 바꿔 쓰시오.', [
      ['I do my homework after dinner.', 'I did my homework after dinner.'], ['She gets up early.', 'She got up early.'], ['They give me a present.', 'They gave me a present.'],
      ['He puts his bag on the chair.', 'He put his bag on the chair.'],
    ]],
    ['영작하기', '우리말과 뜻이 같도록 괄호 안의 말을 바르게 배열하시오.', [
      ['우리는 지난 주말에 영화를 봤다. (a movie, we, last weekend, watched)', 'We watched a movie last weekend.'],
      ['그는 어제 나에게 전화했다. (me, yesterday, he, called)', 'He called me yesterday.'],
    ]],
  ],
  verb_negative: [
    ['바꿔 쓰기', '다음 문장을 부정문으로 바꿔 쓰시오.', [
      ['I like carrots.', "I do not (don't) like carrots."], ['He has a bike.', "He does not (doesn't) have a bike."], ['She went out yesterday.', "She did not (didn't) go out yesterday."],
      ['They play tennis.', "They do not (don't) play tennis."], ['My dad drinks coffee.', "My dad does not (doesn't) drink coffee."],
    ]],
    ['바꿔 쓰기', '다음 문장을 의문문으로 바꿔 쓰시오.', [
      ['You play the piano.', 'Do you play the piano?'], ['She lives here.', 'Does she live here?'], ['They won the game.', 'Did they win the game?'],
      ['He walks to school.', 'Does he walk to school?'], ['You saw the movie.', 'Did you see the movie?'],
    ]],
    ['빈칸 채우기', '대화의 빈칸에 알맞은 말을 쓰시오.', [
      ['A: Do you like math? B: Yes, ______ ______.', 'I do'], ["A: Does he speak Chinese? B: No, ______ ______.", "he doesn't"],
      ["A: Did they come to the party? B: No, ______ ______.", "they didn't"], ['A: Does your sister cook well? B: Yes, ______ ______.', 'she does'],
      ['A: ______ you finish your homework? B: Yes, I did.', 'Did'],
    ]],
    ['알맞은 것 고르기', '괄호 안에서 알맞은 것을 고르시오.', [
      ["She doesn't (like / likes) fish.", 'like'], ["They (don't / doesn't) live in Seoul.", "don't"], ['Did you (see / saw) the news?', 'see'],
      ['(Do / Does) your parents work on weekends?', 'Do'], ["I (am not / don't) know his name.", "don't"],
    ]],
    ['틀린 곳 고치기', '틀린 곳을 찾아 바르게 고치시오.', [
      ["He doesn't has a pen.", 'has → have'], ["She didn't went to school.", 'went → go'], ['Does he plays the guitar?', 'plays → play'],
      ['Do she like flowers?', 'Do → Does'], ["I don't am hungry.", "don't am → am not"],
    ]],
    ['영작하기', '우리말과 뜻이 같도록 괄호 안의 말을 바르게 배열하시오.', [
      ['나는 어제 그를 만나지 않았다. (meet, I, yesterday, him, didn\'t)', "I didn't meet him yesterday."],
      ['너는 무엇을 원하니? (want, do, what, you)', 'What do you want?'], ['그녀는 아침을 먹니? (breakfast, she, does, eat)', 'Does she eat breakfast?'],
    ]],
  ],
};
