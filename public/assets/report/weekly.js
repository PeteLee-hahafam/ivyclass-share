// 주간 보고서 수치만 내보내기. 원본 객체 전체를 직렬화하지 않는다.
const valid = v => Number.isSafeInteger(v) && v >= 0;
const pair = (n,d) => valid(n) && valid(d) && d > 0 && n <= d ? [n,d] : ['', ''];
const kst = t => new Date(t+32400000).toISOString().slice(0,10);
export function weeklyCSV(rep,per,all) {
  const start = per.start.getTime(), end = per.end.getTime(), keys = rep.weekKeys;
  if (!keys || per.p !== 'w' || start/1000 !== rep.from || end/1000 !== rep.to ||
      start >= keys.at || end-start !== 604800000 || (start+32400000)%86400000 ||
      new Date(start+32400000).getUTCDay() !== 1 || !valid(keys.at) ||
      !all.length || all.length !== rep.students.length) throw Error('반과 주간 보고서를 다시 조회하세요.');
  const seen = new Set();
  const rows = all.map(x => {
    const key = keys.ids[x.st.id];
    if (!/^w[a-f0-9]{32}$/.test(key) || seen.has(key)) throw Error('연결 번호 확인이 필요합니다.');
    seen.add(key);
    const hw = x.asg.some(r=>r.progress_unknown && !r.done) ? ['', ''] : pair(x.asgDone,x.asg.length);
    const listened = x.listen.filter(r=>r.try_no===1);
    const listen = listened.some(r=>!valid(r.score)||!valid(r.total)||!r.total||r.score>r.total)
      ? ['', ''] : pair(x.lsum.score,x.lsum.total);
    const warning = rep.focus && Object.hasOwn(rep.focus,x.st.id) ? rep.focus[x.st.id] : rep.focus ? 0 : null;
    return [key,kst(start),kst(end-1),kst(keys.at),...hw,x.hasVoca && valid(x.v?.news)?x.v.news:'',
      ...pair(x.gcon?.good?.length,x.gcon?.n),...listen,valid(warning)?warning:''].join(',');
  });
  return '\uFEFF연결번호,주월요일,주일요일,조회기준일,강의과제완료,강의과제전체,주간새단어,문법숙달개념,평가가능개념,듣기첫풀이정답,듣기첫풀이문항,유효경고\r\n'+rows.sort().join('\r\n')+'\r\n';
}
export function downloadWeek(rep,per,all) {
  try {
    const csv=weeklyCSV(rep,per,all);
    if(!confirm('반 전체의 주간 수치를 저장합니다. 빈칸은 미산출이며 연결번호가 포함된 내부용 파일입니다.'))return;
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    link.download='weekly-'+kst(per.start.getTime())+'.csv';
    try { link.click(); } finally { setTimeout(()=>URL.revokeObjectURL(link.href),30000); }
  } catch(e) { alert(e.message); }
}

// 주간 수치와 분리한 원장용 최초 대조 자료. 스프레드시트로 읽지 않는다.
export function linkTable(rep,per,all) {
  weeklyCSV(rep,per,all);
  return JSON.stringify({format:'ivy-link-v1',asOf:kst(rep.weekKeys.at),students:rep.students.map(st=>{
    if(typeof st.name!=='string'||!st.name.trim()||!Object.hasOwn(rep.weekKeys.ids,st.id))
      throw Error('학생 명단을 확인하세요.');
    return {key:rep.weekKeys.ids[st.id],name:st.name,grade:String(st.grade??'')};
  })});
}
export function downloadLinks(rep,per,all){
  if(!confirm('연결번호·이름·학년이 포함된 원장 내부용 자료입니다. 미니 PC에서만 저장하고 대조 후 삭제하세요. 동명이인은 직접 확인하세요. 연결 비밀값이 바뀌면 다시 받아야 합니다. 지금 저장할까요?'))return;
  try{
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([linkTable(rep,per,all)],{type:'application/json'}));
    link.download='ivy-link-private-'+kst(rep.weekKeys.at)+'.json';
    try{ link.click(); }finally{ setTimeout(()=>URL.revokeObjectURL(link.href),30000); }
  }catch(e){alert(e.message)}
}
