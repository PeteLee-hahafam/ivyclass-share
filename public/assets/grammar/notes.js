// 아이비 그래머 개념 정리 (필기 자료, 11/11)
// 개념마다: 영상 강의 → 개념 정리(이 글) → 문제 → 확인. 이 글은 학원에서 직접 쓴 것이고, 개념 강의를 만들 때 문법 자료로도 들어가요.
// 모양: { 개념 번호: [[소제목, [줄, ...]], ...] }. 줄 앞의 '예)' 는 예문, 'X' 는 틀린 문장이에요
export const NOTES = {
  be_form: [
    ['한 줄 정리', ['be동사는 "이다, 있다"를 뜻하고, 주어와 때(지금, 과거)에 따라 모양이 바뀌어요.']],
    ['모양 표', ['지금: I am / you, we, they are / he, she, it is', '과거: I, he, she, it was / you, we, they were', '주어가 여럿(복수)이면 지금은 are, 과거는 were']],
    ['뜻 세 가지', ['이다 (뒤에 명사): 예) She is a nurse. 그녀는 간호사이다.', '어떠하다 (뒤에 형용사): 예) The soup is hot. 그 수프는 뜨겁다.', '있다 (뒤에 장소): 예) My keys are on the desk. 내 열쇠는 책상 위에 있다.']],
    ['헷갈리는 점', ['주어가 길어도 진짜 주어 하나만 봐요. 예) The boys in the room are quiet.', 'Tom and I 는 둘이니까 are. X Tom and I am friends.', '과거를 나타내는 말(yesterday, last year, ago)이 있으면 was, were']],
    ['시험 포인트', ['빈칸에 알맞은 be동사 쓰기', '주어를 바꿔 문장 다시 쓰기', '틀린 be동사 찾아 고치기']],
  ],
  be_present: [
    ['한 줄 정리', ['지금의 상태나 사실을 말할 때 am, are, is 를 써요.']],
    ['모양 표', ['I → am', 'you, we, they, 복수 명사 → are', 'he, she, it, 단수 명사 → is']],
    ['예문', ['예) I am thirteen years old. 나는 열세 살이다.', '예) You are very kind. 너는 아주 친절하다.', '예) My brother is in the kitchen. 내 남동생은 부엌에 있다.', '예) These books are heavy. 이 책들은 무겁다.']],
    ['헷갈리는 점', ['this, that 은 하나라서 is, these, those 는 여럿이라서 are', 'people, children 은 끝에 s 가 없어도 여럿이라 are', '이름 하나는 is, 이름 둘을 and 로 이으면 are. 예) Mina and Jisu are classmates.', 'X He are my teacher. → He is my teacher.']],
    ['시험 포인트', ['주어를 보고 am, are, is 고르기', '주어를 복수로 바꾸면 be동사와 명사도 같이 바꾸기. 예) It is a box. → They are boxes.']],
  ],
  be_past: [
    ['한 줄 정리', ['지나간 때의 상태나 사실은 was, were 로 말해요.']],
    ['모양 표', ['am, is → was', 'are → were', 'I, he, she, it, 단수 명사 → was / you, we, they, 복수 명사 → were']],
    ['예문', ['예) I was tired last night. 나는 어젯밤에 피곤했다.', '예) They were at the park an hour ago. 그들은 한 시간 전에 공원에 있었다.', '예) The test was easy. 그 시험은 쉬웠다.']],
    ['과거를 알려 주는 말', ['yesterday, last week, last year, two days ago, in 2020, then, at that time']],
    ['헷갈리는 점', ['you 는 한 사람이어도 were. X You was late. → You were late.', 'now, today 가 있으면 지금, yesterday 가 있으면 과거. 때를 나타내는 말을 먼저 찾아요.']],
    ['시험 포인트', ['때를 나타내는 말을 보고 현재형과 과거형 고르기', '현재 문장을 과거 문장으로 바꿔 쓰기']],
  ],
  be_contract: [
    ['한 줄 정리', ['주어와 be동사, be동사와 not 은 줄여 쓸 수 있어요. 빠진 글자 자리에 올림표(\')를 찍어요.']],
    ['모양 표', ["I am → I'm / you are → you're / he is → he's / she is → she's / it is → it's", "we are → we're / they are → they're / that is → that's", "is not → isn't / are not → aren't / was not → wasn't / were not → weren't"]],
    ['헷갈리는 점', ["am not 은 줄이지 않아요. X I amn't → I'm not", "this is 는 줄이지 않아요. X this's", "it's(it is)와 its(그것의)는 달라요. 예) It's my dog. Its tail is long.", "they're(they are)와 their(그들의), you're(you are)와 your(너의)도 구별해요.", "긍정 대답에서는 줄이지 않아요. X Yes, I'm. → Yes, I am."]],
    ['시험 포인트', ['줄임말로 바꿔 쓰기, 풀어 쓰기', "it's 와 its, they're 와 their 고르기"]],
  ],
  be_negative: [
    ['한 줄 정리', ['be동사 뒤에 not 을 붙이면 "아니다, 없다"가 돼요.']],
    ['모양', ['주어 + am, are, is + not', '주어 + was, were + not', "줄임: isn't, aren't, wasn't, weren't (am not 은 I'm not)"]],
    ['예문', ['예) I am not hungry. 나는 배고프지 않다.', "예) She isn't a student. 그녀는 학생이 아니다.", "예) We weren't at home yesterday. 우리는 어제 집에 없었다."]],
    ['헷갈리는 점', ["be동사 부정문에는 don't, doesn't 를 쓰지 않아요. X He doesn't is tall. → He isn't tall.", 'not 의 자리는 be동사 바로 뒤예요. X She not is busy.']],
    ['시험 포인트', ['긍정문을 부정문으로 바꿔 쓰기', '줄임말이 바르게 쓰인 것 고르기']],
  ],
  be_question: [
    ['한 줄 정리', ['be동사를 주어 앞으로 보내면 묻는 문장이 돼요.']],
    ['모양', ['Am, Are, Is + 주어 ~?', 'Was, Were + 주어 ~?', '대답: Yes, 주어(대명사) + be동사. / No, 주어(대명사) + be동사 + not.']],
    ['예문', ['예) Are you ready? - Yes, I am. / No, I\'m not.', "예) Is your sister tall? - Yes, she is. / No, she isn't.", "예) Were they late? - Yes, they were. / No, they weren't."]],
    ['헷갈리는 점', ['대답할 때 주어는 대명사로 바꿔요. 예) Is Tom busy? - Yes, he is.', 'Are you ~? 로 물으면 I 로 대답하고, 여러 명에게 물었으면 we 로 대답해요.', 'this, that 으로 물으면 it 으로, these, those 로 물으면 they 로 대답해요.', '의문사가 있으면 의문사가 맨 앞이에요. 예) Where is my bag?']],
    ['시험 포인트', ['평서문을 의문문으로 바꿔 쓰기', '알맞은 대답 고르기', '대화의 빈칸 채우기']],
  ],
  verb_present: [
    ['한 줄 정리', ['일반동사 현재형은 늘 하는 일, 습관, 변하지 않는 사실을 말해요. 주어가 3인칭 단수(he, she, it, 이름 하나)면 동사 끝에 s 를 붙여요.']],
    ['s 붙이는 법', ['대부분: + s. 예) plays, reads, likes', 's, x, ch, sh, o 로 끝나면: + es. 예) passes, fixes, watches, washes, goes', '자음 + y 로 끝나면: y 를 i 로 바꾸고 + es. 예) study → studies, cry → cries', '모음 + y 는 그냥 + s. 예) play → plays, enjoy → enjoys', '모양이 다른 것: have → has']],
    ['예문', ['예) I walk to school. 나는 걸어서 학교에 간다.', '예) My father cooks dinner on Sundays. 아버지는 일요일마다 저녁을 하신다.', '예) The sun rises in the east. 해는 동쪽에서 뜬다.']],
    ['헷갈리는 점', ['be동사와 일반동사를 같이 쓰지 않아요. X She is likes music. → She likes music.', '주어가 I, you, 복수면 s 를 붙이지 않아요. X They plays soccer.', 'every day, always, usually, often, sometimes 가 있으면 현재형']],
    ['시험 포인트', ['3인칭 단수 현재형 쓰기 (특히 studies, goes, has, watches)', '주어를 바꿔 문장 다시 쓰기']],
  ],
  verb_past: [
    ['한 줄 정리', ['지나간 일은 동사의 과거형으로 말해요. 주어가 누구든 모양이 같아요.']],
    ['규칙 변화', ['대부분: + ed. 예) played, watched', 'e 로 끝나면: + d. 예) liked, lived', '자음 + y: y 를 i 로 바꾸고 + ed. 예) study → studied', '짧은 모음 + 자음 하나: 자음을 한 번 더 쓰고 + ed. 예) stop → stopped, plan → planned']],
    ['불규칙 변화 (꼭 외우기)', ['go → went, come → came, eat → ate, see → saw, have → had, do → did', 'make → made, take → took, get → got, give → gave, buy → bought, write → wrote', '모양이 같은 것: put → put, cut → cut, read → read (소리만 달라요)']],
    ['헷갈리는 점', ['과거형에는 3인칭 단수 s 를 붙이지 않아요. X She wented.', 'yesterday, last ~, ~ ago, in 2020 이 있으면 과거형']],
    ['시험 포인트', ['동사의 과거형 쓰기', '현재 문장을 과거 문장으로 바꿔 쓰기', '틀린 과거형 찾아 고치기']],
  ],
  verb_negative: [
    ['한 줄 정리', ["일반동사 부정문은 동사 앞에 don't, doesn't, didn't 를 쓰고, 뒤의 동사는 원래 모양(동사원형)으로 써요."]],
    ['모양', ["I, you, we, they + don't + 동사원형", "he, she, it + doesn't + 동사원형", "과거(주어 모두) + didn't + 동사원형"]],
    ['예문', ["예) I don't like carrots. 나는 당근을 좋아하지 않는다.", "예) He doesn't have a bike. 그는 자전거가 없다.", "예) We didn't go out yesterday. 우리는 어제 나가지 않았다."]],
    ['헷갈리는 점', ["doesn't, didn't 뒤에는 꼭 동사원형. X He doesn't likes it. X She didn't went.", "has 의 부정은 doesn't have. X He doesn't has.", "be동사 문장에는 쓰지 않아요. X I don't am tired."]],
    ['시험 포인트', ['긍정문을 부정문으로 바꿔 쓰기', "doesn't, didn't 뒤 동사 모양 고치기"]],
  ],
  verb_question: [
    ['한 줄 정리', ['일반동사 의문문은 Do, Does, Did 를 맨 앞에 쓰고, 뒤의 동사는 동사원형으로 써요.']],
    ['모양', ['Do + I, you, we, they + 동사원형 ~?', 'Does + he, she, it + 동사원형 ~?', 'Did + 주어 + 동사원형 ~? (과거)', "대답: Yes, 주어 + do, does, did. / No, 주어 + don't, doesn't, didn't."]],
    ['예문', ["예) Do you play the piano? - Yes, I do. / No, I don't.", "예) Does she live here? - Yes, she does. / No, she doesn't.", "예) Did they win the game? - Yes, they did. / No, they didn't."]],
    ['헷갈리는 점', ['Does, Did 뒤에는 동사원형. X Does he plays? X Did you saw?', '대답에는 일반동사를 다시 쓰지 않고 do, does, did 로 답해요. X Yes, I play.', '의문사가 있으면 의문사 + do, does, did + 주어 + 동사원형. 예) What do you want?']],
    ['시험 포인트', ['평서문을 의문문으로 바꿔 쓰기', '알맞은 대답 고르기', '대화의 빈칸에 do, does, did 쓰기']],
  ],
};
export const noteText = (id) => (NOTES[id] || []).map(([h, ls]) => `[${h}]\n${ls.join('\n')}`).join('\n\n');
