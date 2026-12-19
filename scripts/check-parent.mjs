import assert from 'node:assert/strict';
import {familyContact,parentFacts,parentReady} from '../public/assets/report/parent.js';
assert.deepEqual(familyContact({},null),{name:'우리 학원',phone:''});
assert.equal(familyContact({academy_name:'우리 학원'},'invalid').phone,'');
assert.deepEqual(familyContact({academy_name:'TEST'},'000-0000-0000'),{name:'TEST',phone:'000-0000-0000'});
const x={st:{id:2},note:'한마디',asg:[],listen:[],evals:[],focus:987,private:'내부용'};
const h={u:'2',p:'m',cid:1},per={start:new Date(0),end:new Date(1000),p:'m',elapsed:1};
const rep={from:0,to:1,class:{id:1}},sv={last:x.note,want:x.note};
const ok=(a={},b={},c={},d={},e={},f=[],g=false,t=x.note)=>parentReady({...h,...a},{...per,...b},{...rep,...c},{...x,...d},f,g,{...sv,...e},t);
assert.ok(ok());
for(const a of [{u:'all'},{u:'3'},{p:'w'},{cid:2}])assert.ok(!ok(a));
for(const b of [{p:'w'},{elapsed:0}])assert.ok(!ok({},b));
for(const c of [{from:1},{to:2}])assert.ok(!ok({},{},c));
for(const e of [{running:true},{state:'저장하지 못했어요'},{last:''},{want:''}])assert.ok(!ok({},{},{},{},e));
assert.ok(!ok({},{},{},{},{},['gr']));
assert.ok(!ok({},{},{},{},{},[],true));
assert.ok(!ok({},{},{},{},{},[],false,'draft'));
for(const n of [300,301]){
  const note='가'.repeat(n);
  assert.equal(ok({},{},{},{note},{last:note,want:note},[],false,note),n===300);
}
assert.ok(parentFacts(x).rows.every(r=>r[1]===null));
assert.ok(!parentFacts(x).strength&&!parentFacts(x).practice);
Object.assign(x,{asg:[{}],asgDone:0,hasVoca:true,v:{news:0,studyDays:1},gcon:{good:[],weak:[{label:'문법A'}],n:2},
 listen:[{try_no:1,score:0,total:1}],lsum:{score:0,total:1}});
assert.deepEqual(parentFacts(x).rows.map(r=>r[1]),['0/1','0개','0/2','0/1',null]);
assert.match(parentFacts(x).practice,/문법A/);
assert.doesNotMatch(JSON.stringify(parentFacts(x)),/내부용|987/);
x.asg[0].progress_unknown=true;x.listen[0].score=null;
assert.equal(parentFacts(x).rows[0][1],null);
assert.equal(parentFacts(x).rows[3][1],null);
console.log('PASS family selection, notes, scope, missing data, zero, privacy');
