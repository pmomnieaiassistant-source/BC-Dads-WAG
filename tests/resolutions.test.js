const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const src = fs.readFileSync('apps-script/Resolutions.gs','utf8');
function fixture(){
 const rows=[], ctx={today:'2026-12-27',byPid:{p1:{name:'Pat'},p2:{name:'Sam'}}}, me={pid:'p1'};
 const env={addDays_:(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*864e5).toISOString().slice(0,10),
 readTable_:()=>rows.map((r,i)=>({...r,_row:i+2})),nowIso_:()=> '2027-01-08T12:00:00Z',
 appendRows_:(_,r)=>rows.push(...r),updateRow_:(_,i,r)=>{rows[i-2]={...r}},tab_:()=>({deleteRow:i=>rows.splice(i-2,1)})};
 vm.createContext(env);vm.runInContext(src,env);
 return {env,rows,me,ctx,refresh:()=>delete ctx._resRows};
}
test('full year, including Dec 31; first deadline and final deadline',()=>{
 const {env:e}=fixture();
 assert.equal(e.resWeek_(1).end,'2027-01-07');
 assert.equal(e.resWeek_(1).deadline,'2027-01-10');
 assert.equal(e.resWeek_(52).end,'2027-12-31');
 assert.equal(e.resClosed_('2027-01-10'),0);
 assert.equal(e.resClosed_('2027-01-11'),1);
 assert.equal(e.resClosed_('2028-01-04'),52);
});
test('enrollment locks; only own goal answers; no remains broken and absent is unverified',()=>{
 const {env:e,ctx:c,me,refresh}=fixture();
 e.apiResEnroll_(me,{goals:['Exercise','Read','Walk']},c);refresh();
 c.today='2027-01-01';assert.throws(()=>e.apiResEnroll_(me,{goals:['Other']},c));
 assert.throws(()=>e.apiResAnswer_(me,{week:1,index:0,answer:'yes'},c));
 c.today='2027-01-08';e.apiResAnswer_(me,{week:1,index:0,answer:'no'},c);refresh();
 e.apiResAnswer_(me,{week:1,index:1,answer:'yes'},c);refresh();
 assert.throws(()=>e.apiResAnswer_({pid:'p2'},{week:1,index:1,answer:'yes'},c));
 c.today='2027-01-11';let s=e.resState_(me,c).standings[0];
 assert.equal(s.intact,1);assert.equal(s.broken,1);assert.equal(s.unverified,1);
 assert.equal(e.resRecaps_(c).length,1);
 assert.throws(()=>e.apiResAnswer_(me,{week:1,index:0,answer:'yes'},c));
 c.today='2027-01-15';e.apiResAnswer_(me,{week:2,index:0,answer:'yes'},c);refresh();
 c.today='2027-01-18';assert.equal(e.resState_(me,c).standings[0].goals[0].status,'broken');
 assert.equal(e.resRecaps_(c)[0].id,'res_2027_1');
});
test('edit, duplicate rejection, leave and rejoin before start',()=>{
 const {env:e,ctx:c,me,refresh,rows}=fixture();
 assert.throws(()=>e.apiResEnroll_(me,{goals:['Read','read']},c));
 e.apiResEnroll_(me,{goals:['Read']},c);refresh();
 e.apiResEnroll_(me,{goals:['Walk']},c);refresh();assert.equal(rows.length,1);
 assert.equal(e.resState_(me,c).mine[0],'Walk');
 e.apiResLeave_(me,{},c);refresh();assert.equal(rows.length,0);
});
