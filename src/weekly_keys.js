// 전용 비밀값 미설정 시 기존 보고서만 제공한다.
export async function weeklyKeys(user,secret,students,period) {
  if (user?.role!=='admin'||user.staff||typeof secret!=='string'||secret.trim().length<32||
      !/^w\d{4}-\d{2}-\d{2}$/.test(period)) return null;
  const enc=new TextEncoder();
  const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const ids={};
  for(const {id} of students){
    if(!Number.isSafeInteger(id)||id<=0)return null;
    const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode('weekly-v1:'+id)));
    ids[id]='w'+Array.from(bytes.slice(0,16),v=>v.toString(16).padStart(2,'0')).join('');
  }
  return {at:Date.now(),ids};
}
