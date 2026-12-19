export function familyContact(info,phone) {
  const name=String(info?.academy_name??'').trim();
  return {name:name&&name!=='우리 학원'?name:'우리 학원',
    phone:typeof phone==='string'&&/^[0-9()+ .-]{8,32}$/.test(phone)&&phone.replace(/[^0-9]/g,'').length>=8?phone.trim():''};
}
export function parentFacts(x) {
  const count=n=>Number.isSafeInteger(n)&&n>=0;
  const pair=(a,b)=>count(a)&&count(b)&&b>0&&a<=b?a+'/'+b:null;
  const first=x.listen.filter(v=>v.try_no===1);
  const heard=first.length&&first.every(v=>pair(v.score,v.total))?pair(x.lsum.score,x.lsum.total):null;
  const hw=x.asg.some(v=>v.progress_unknown&&!v.done)?null:pair(x.asgDone,x.asg.length);
  const words=x.hasVoca&&count(x.v.news)?x.v.news:null;
  const days=x.hasVoca&&count(x.v.studyDays)?x.v.studyDays:null;
  const grammar=pair(x.gcon?.good?.length,x.gcon?.n);
  const exam=x.evals.length&&x.evals.every(v=>pair(v.ok,v.total))?pair(x.evsum.ok,x.evsum.total):null;
  const good=x.gcon?.good?.find(v=>v.label)?.label;
  const weak=x.gcon?.weak?.find(v=>v.label)?.label;
  const strength=good?'문법에서 잘하는 개념 · '+good:
    words>0&&days>0?'단어를 '+days+'일 공부하고 '+words+'개를 새로 익혔어요.':
    heard&&x.lsum.score===x.lsum.total?'듣기 첫 풀이에서 모든 문항을 맞혔어요.':'';
  const practice=weak?'문법에서 더 연습할 개념 · '+weak:
    heard&&x.lsum.score<x.lsum.total?'듣기 첫 풀이에서 놓친 '+(x.lsum.total-x.lsum.score)+'문항을 다시 들어 보세요.':'';
  return {strength,practice,rows:[
    ['강의 숙제',hw,'완료 / 마감 과제'],['새로 익힌 단어',words==null?null:words+'개',days==null?'단어 학습 기록':'단어 학습 '+days+'일'],
    ['문법 개념',grammar,'숙달 / 평가 가능'],['듣기 첫 풀이',heard,'정답 / 문항'],['주간·월간 평가',exam,'정답 / 문항'],
  ]};
}
export function parentReady(h,per,rep,x,failed,retrying,sv,typed) {
  return !!(x&&h.u!=='all'&&String(x.st.id)===h.u&&h.cid===Number(rep.class.id)&&
    h.p==='m'&&per.p==='m'&&per.elapsed>0&&rep.from===+per.start/1000&&rep.to===+per.end/1000&&
    !failed.length&&!retrying&&!sv.running&&sv.state!=='저장하지 못했어요'&&
    typed===x.note&&typed===sv.last&&typed===sv.want&&typed.trim().length<=300);
}
