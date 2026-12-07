// Run: node tests/workout-delete.test.js
const fs=require('fs'), assert=require('assert');
const code=fs.readFileSync(__dirname+'/../apps-script/Code.gs','utf8');
const source=code.slice(code.indexOf('function deleteWorkoutRows_('),code.indexOf('// Feedback from the Me tab'));
function fixture(){
 const tables={Workouts:[{workout_id:'a',participant_id:'p1',source:'app',prog_id:'g'},{workout_id:'b',participant_id:'p1',source:'app',prog_id:'g'},{workout_id:'c',participant_id:'p1',source:'whoop',merged_into:'a'},{workout_id:'d',participant_id:'p1',source:'strava',link_to:'b'},{workout_id:'e',participant_id:'p2',source:'app',prog_id:'g'},{workout_id:'f',participant_id:'p1',source:'app'}],Program:[{tbl:'Sessions',owner:'p1',id:'s'},{tbl:'Workouts',owner:'p1',id:'g'},{tbl:'Workouts',owner:'p2',id:'g'},{tbl:'Workouts',owner:'p1',id:'orphan'}],Comments:[{target_id:'a',comment_id:'ca'},{target_id:'e',comment_id:'ce'}],Photos:[{target_id:'ca',file_id:'file1'},{target_id:'b',file_id:'file2'},{target_id:'e',file_id:'file3'}],Reactions:[{target_id:'a'},{target_id:'e'}],Scrub_Log:[{primary_id:'a',duplicate_ids:'c'},{primary_id:'e',duplicate_ids:'z'}]};
 const TAB={WORKOUTS:'Workouts',PROG:'Program',COMMENTS:'Comments',PHOTOS:'Photos',REACTIONS:'Reactions',SCRUB:'Scrub_Log'};
 const read=n=>tables[n].map((r,i)=>({...r,_row:i+2})), trashed=[];
 const fn=new Function('TAB','str_','readTable_','progRows_','isAdmin_','tab_','updateRow_','DriveApp','Logger',source+';return apiDeleteWorkout_;')(TAB,x=>String(x||''),read,()=>read('Program'),m=>m.admin,n=>({deleteRow(i){tables[n].splice(i-2,1);}}),(n,i,v)=>{tables[n][i-2]=v;},{getFileById:id=>({setTrashed:()=>trashed.push(id)})},{log(){}});
 return {tables,trashed,del:(me,req)=>fn(me,req,{settings:{}})};
}
{
 const {tables:t,trashed,del}=fixture();
 assert.throws(()=>del({pid:'p2'},{id:'a'}));
 assert.throws(()=>del({pid:'p1'},{id:'c'}));
 del({pid:'p1'},{id:'a'});
 assert.deepStrictEqual(t.Workouts.map(x=>x.workout_id),['c','d','e','f']);
 assert.equal(t.Workouts[0].merged_into,'');assert.equal(t.Workouts[1].link_to,'');
 assert.deepStrictEqual(t.Program.map(x=>x.owner+':'+x.id),['p1:s','p2:g','p1:orphan']);
 assert.deepStrictEqual(t.Comments.map(x=>x.comment_id),['ce']);assert.equal(t.Reactions.length,1);assert.equal(t.Scrub_Log.length,1);assert.equal(t.Photos.length,1);
 assert.deepStrictEqual(trashed.sort(),['file1','file2']);
 del({pid:'p1'},{id:'a'}); del({pid:'p1'},{progId:'orphan'});assert(!t.Program.some(x=>x.id==='orphan'));
 del({pid:'p1'},{id:'f'}); assert(!t.Workouts.some(x=>x.workout_id==='f'));
}
{
 const {tables:t,del}=fixture();del({pid:'p1'},{progId:'g'});assert(!t.Workouts.some(x=>x.workout_id==='a'||x.workout_id==='b'));assert(t.Workouts.some(x=>x.workout_id==='e'));
}
{
 const {tables:t,del}=fixture();del({pid:'admin',admin:true},{id:'e'});assert(!t.Workouts.some(x=>x.workout_id==='e'));assert(t.Workouts.some(x=>x.workout_id==='a'));
}
console.log('Workout hard-delete regression tests passed');
