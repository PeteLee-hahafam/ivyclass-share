import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {listenTaskDone,handleListenAdmin,handleListenEngine} from '../src/api_listen.js';
const base='/api/admin/listen/8';
const migrations=new URL('../migrations/',import.meta.url);
const seed={qs:[{no:1,ask:'처음 가상 발문',choices:['Apples','Pears'],ans:2,script:[{en:'We picked a pear.'}]}]};
const make=()=>{
 const db=new DatabaseSync(':memory:');
 for(const n of fs.readdirSync(migrations).filter(x=>x.endsWith('.sql')).sort())db.exec(fs.readFileSync(new URL(n,migrations),'utf8'));
 db.prepare("INSERT INTO listen_tests(id,slug,level,kind,title,data,status,created_at,updated_at) VALUES(8,'fixture','mid','made','가상 자료',?,'draft',1,2)").run(JSON.stringify(seed));
 db.exec("INSERT INTO tasks(id,kind,status,payload,created_at,updated_at) VALUES(10,'listen_build','running','{\"test\":8}',1,1)");
 let hook=null;
 const deferred=q=>q.sql.startsWith('UPDATE listen_tests SET')&&(q.sql.includes('data')||q.sql.includes('paper_key'));
 const stmt=(sql,a=[])=>({sql,bind:(...b)=>stmt(sql,b),first:()=>db.prepare(sql).get(...a),all:()=>({results:db.prepare(sql).all(...a)}),run:()=>{
   if(hook&&deferred({sql})){const f=hook;hook=null;f();}
   return {meta:{changes:db.prepare(sql).run(...a).changes}};
 }});
 const deleted=[];
 const env={DB:{prepare:stmt,batch:(q)=>q.map(z=>z.sql.startsWith('SELECT')?z.all():z.run())},BUCKET:{put:async()=>({size:8}),delete:async(v)=>{deleted.push(...[v].flat());}}};
 const read=()=>JSON.parse(db.prepare('SELECT data FROM listen_tests WHERE id=8').get().data);
 const written=(data,status)=>status
  ?db.prepare('UPDATE listen_tests SET data=?,status=? WHERE id=8').run(JSON.stringify(data),status)
  :db.prepare('UPDATE listen_tests SET data=? WHERE id=8').run(JSON.stringify(data));
 const teacher=(patch={},status)=>written({qs:[{...seed.qs[0],...patch,lock:Object.keys(patch)}]},status);
 const state=()=>db.prepare("SELECT status FROM tasks WHERE id=10").get().status;
 return {db,env,read,written,teacher,deleted,state,hook:next=>{hook=next}};
};
const generated={data:{qs:[{no:1,ask:'엔진 가상 발문',choices:['Apples','Pears'],ans:1,script:[{en:'They shared the pear.'}]}]}};
const task={id:10,kind:'listen_build',payload:'{"test":8}'};
async function admin(env,path,opts){const r=await handleListenAdmin(new Request('https://fixture.invalid'+path,opts),env,path.split('?')[0]);assert.equal(r.status,200);return r.json();}
async function engine(env,path,opts){const r=await handleListenEngine(new Request('https://fixture.invalid'+path,opts),env,path.split('?')[0]);assert.equal(r.status,200);return r.json();}
{
 const q=make();
 try{
  q.hook(()=>q.teacher({ask:'교사가 새로 쓴 발문'},'hidden'));
  await listenTaskDone(q.env,task,generated);
  assert.equal(q.read().qs[0].ask,'교사가 새로 쓴 발문');
  assert.equal(q.read().qs[0].script[0].en,'They shared the pear.');
  assert.equal(q.state(),'done');
  assert.equal(q.db.prepare('SELECT status FROM listen_tests WHERE id=8').get().status,'hidden');
 }finally{q.db.close();}
}
{
 const q=make();
 try{
  q.hook(()=>q.teacher({ask:'대본 자료를 올리는 중 고친 발문'}));
  const r=await admin(q.env,base+'/file?what=script',{method:'PUT',headers:{'Content-Length':'8','Content-Type':'application/pdf'},body:'fixture!'});
  assert.equal(q.read().qs[0].ask,'대본 자료를 올리는 중 고친 발문');
  assert.equal(q.read().files.script,r.key);
 }finally{q.db.close();}
}
{
 const put=(type)=>({method:'PUT',headers:{'Content-Length':'8','Content-Type':type},body:'fixture!'});
 {
  const q=make();try{
   q.hook(()=>q.teacher({ask:undefined}));
   await listenTaskDone(q.env,task,generated);
   assert.equal(Object.hasOwn(q.read().qs[0],'ask'),false);
   assert.deepEqual(q.read().qs[0].lock,['ask']);
  }finally{q.db.close();}
 }
 {
  const q=make();try{
   q.written({...seed,files:{script:'listen/8/old.pdf'}});
   q.hook(()=>q.written({...seed,files:{script:'listen/8/new.pdf'}}));
   await admin(q.env,base+'/file?what=script',{method:'DELETE'});
   assert.equal(q.read().files.script,'listen/8/new.pdf');
   assert.deepEqual(q.deleted,[]);
  }finally{q.db.close();}
 }
 {
  const q=make();try{
   q.written({...seed,pages:['page-1-old.webp']});
   q.hook(()=>q.written({qs:[{...seed.qs[0],ask:'읽는 사이 바꾼 발문'}],pages:['page-1-new.webp']}));
   const r=await engine(q.env,'/api/engine/listen/8/up?what=page-2',put('image/webp'));
   assert.deepEqual(q.read().pages,['page-1-new.webp',r.name]);
   assert.equal(q.read().qs[0].ask,'읽는 사이 바꾼 발문');
   assert.deepEqual(q.deleted,[]);
  }finally{q.db.close();}
 }
 {
  const q=make();try{
   q.written({...seed,files:{answer:'listen/8/answer-old.pdf'}});
   q.hook(()=>q.written({qs:[{...seed.qs[0],ask:'그림 저장 중 고친 발문'}],files:{answer:'listen/8/answer-new.pdf'}}));
   const r=await engine(q.env,'/api/engine/listen/8/up?what=pic-sample',put('image/png'));
   assert.equal(q.read().files['pic-sample'],r.key);
   assert.equal(q.read().files.answer,'listen/8/answer-new.pdf');
   assert.equal(q.read().qs[0].ask,'그림 저장 중 고친 발문');
  }finally{q.db.close();}
 }
 {
  const q=make();try{
   q.db.prepare("UPDATE listen_tests SET audio_key='listen/8/fixture.mp3' WHERE id=8").run();
   q.hook(()=>q.teacher({ask:'음원 주소를 바꾸는 중 적은 발문'}));
   const r=await admin(q.env,base+'/src',{method:'PUT',body:JSON.stringify({audio:'https://www.ebsi.co.kr/fixture.mp3'})});
   assert.equal(r.already,true);
   assert.equal(q.read().src.audio,'https://www.ebsi.co.kr/fixture.mp3');
   assert.equal(q.read().qs[0].ask,'음원 주소를 바꾸는 중 적은 발문');
  }finally{q.db.close();}
 }
 {
  const q=make();try{
   q.hook(()=>q.teacher({ask:'가져오는 중 쓴 발문'}));
   const r=await engine(q.env,'/api/engine/listen/import',{method:'POST',body:JSON.stringify({slug:'fixture',title:'가상 가져오기',level:'mid',kind:'made',data:generated.data})});
   assert.ok(r.updated);
   assert.equal(q.read().qs[0].ask,'가져오는 중 쓴 발문');
   assert.equal(q.read().qs[0].script[0].en,'They shared the pear.');
  }finally{q.db.close();}
 }
}
{
 const q=make();
 try{
  let n=0;
  const keepEditing=()=>{q.teacher({ask:'계속 고친 발문 '+(++n)});q.hook(keepEditing);};
  q.hook(keepEditing);
  await assert.rejects(()=>listenTaskDone(q.env,task,generated),{code:'listen_busy'});
  assert.equal(n,4);
  assert.equal(q.state(),'running');
  assert.equal(q.read().qs[0].ask,'계속 고친 발문 4');
 }finally{q.db.close();}
}
console.log('듣기 제작·첨부의 동시 편집 8가지와 저장을 다시 시도하는 상태 통과');


