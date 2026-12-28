// 2027 New Year's Resolution Challenge. No wagers or workout-credit effects.
// One row per participant; JSON keeps each enrollment/check-in write atomic.
var RES_START = '2027-01-01', RES_END = '2027-12-31', RES_WEEKS = 52, RES_GRACE = 3;
var RES_TAB = 'New_Year_Resolutions';
function resWeek_(k) {
  var start = addDays_(RES_START, (k - 1) * 7);
  var end = k === RES_WEEKS ? RES_END : addDays_(start, 6);
  return { k:k, start:start, end:end, deadline:addDays_(end, RES_GRACE) };
}
function resParse_(s, fallback) {
  try { return JSON.parse(s) || fallback; } catch (e) { return fallback; }
}
function resRows_(ctx) {
  if (ctx._resRows) return ctx._resRows;
  var seen = {};
  ctx._resRows = readTable_(RES_TAB).filter(function(r) {
    if (r.year !== '2027' || !ctx.byPid[r.participant_id] || seen[r.participant_id]) return false;
    seen[r.participant_id] = true; return true;
  }).map(function(r) {
    return { pid:r.participant_id, goals:resParse_(r.goals_json, []), answers:resParse_(r.answers_json, {}), raw:r };
  }).filter(function(r) { return Array.isArray(r.goals) && r.goals.length; });
  return ctx._resRows;
}
function resAnswer_(r,k,i) {
  var a = r.answers[String(k)] || [];
  return a[i] === 'yes' || a[i] === 'no' ? a[i] : '';
}
function resClosed_(today) {
  var n = 0;
  for (var k=1; k<=RES_WEEKS; k++) if (today > resWeek_(k).deadline) n=k;
  return n;
}
function resStanding_(r, through) {
  var goals = r.goals.map(function(g,i) {
    var yes=0, no=0, unknown=0;
    for(var k=1;k<=through;k++){
      var a=resAnswer_(r,k,i);
      if(a==='yes')yes++; else if(a==='no')no++; else unknown++;
    }
    return { text:g, status:no?'broken':unknown?'unverified':'intact', yes:yes, no:no, unknown:unknown };
  });
  return { pid:r.pid, goals:goals, total:goals.length,
    intact:goals.filter(function(g){return g.status==='intact';}).length,
    broken:goals.filter(function(g){return g.status==='broken';}).length,
    unverified:goals.filter(function(g){return g.status==='unverified';}).length };
}
function resState_(me,ctx) {
  var rows=resRows_(ctx), mine=rows.filter(function(r){return r.pid===me.pid;})[0], closed=resClosed_(ctx.today), open=[];
  if(mine) for(var k=1;k<=RES_WEEKS;k++){
    var w=resWeek_(k);
    if(ctx.today>w.end && ctx.today<=w.deadline){
      w.answers=mine.goals.map(function(g,i){return resAnswer_(mine,k,i);});
      open.push(w);
    }
  }
  return { year:2027, enrolling:ctx.today<RES_START, finished:closed===RES_WEEKS, closed:closed,
    joined:!!mine, mine:mine?mine.goals:[], open:open,
    standings:rows.map(function(r){return resStanding_(r,closed);}).sort(function(a,b){
      return b.intact-a.intact || a.broken-b.broken || a.unverified-b.unverified || String(a.pid).localeCompare(String(b.pid));
    }) };
}
function apiResEnroll_(me,req,ctx) {
  if(ctx.today>=RES_START) throw new Error('Enrollment closed on January 1.');
  if(!Array.isArray(req.goals)) throw new Error('Enter your resolutions.');
  var goals=req.goals.map(function(g){return typeof g==='string'?g.trim():'';}).filter(Boolean);
  if(!goals.length || goals.length>15 || goals.some(function(g){return g.length>200;})) throw new Error('Enter 1–15 resolutions, each up to 200 characters.');
  var normalized=goals.map(function(g){return g.toLowerCase();});
  if(normalized.some(function(g,i){return normalized.indexOf(g)!==i;})) throw new Error('Remove duplicate resolutions.');
  var old=resRows_(ctx).filter(function(r){return r.pid===me.pid;})[0];
  var row={year:'2027',participant_id:me.pid,goals_json:JSON.stringify(goals),answers_json:'{}',updated_at:nowIso_()};
  if(old) updateRow_(RES_TAB,old.raw._row,row); else appendRows_(RES_TAB,[row]);
  return 'You are in the 2027 resolution challenge!';
}
function apiResLeave_(me,req,ctx) {
  if(ctx.today>=RES_START) throw new Error('Enrollment is locked.');
  var old=resRows_(ctx).filter(function(r){return r.pid===me.pid;})[0];
  if(old) tab_(RES_TAB).deleteRow(old.raw._row);
  return 'You left the resolution challenge.';
}
function apiResAnswer_(me,req,ctx) {
  var k=Number(req.week), i=Number(req.index), answer=req.answer;
  if(!Number.isInteger(k)||k<1||k>RES_WEEKS||!Number.isInteger(i)||i<0||(answer!=='yes'&&answer!=='no')) throw new Error('Invalid check-in.');
  var r=resRows_(ctx).filter(function(x){return x.pid===me.pid;})[0];
  if(!r||i>=r.goals.length) throw new Error('Resolution not found.');
  var w=resWeek_(k);
  if(ctx.today<=w.end||ctx.today>w.deadline) throw new Error('That check-in is not open.');
  var a=r.goals.map(function(g,j){return resAnswer_(r,k,j);});
  a[i]=answer; r.answers[String(k)]=a;
  r.raw.answers_json=JSON.stringify(r.answers); r.raw.updated_at=nowIso_();
  updateRow_(RES_TAB,r.raw._row,r.raw);
  return '';
}
// Derived feed cards: one stable ID per week, no cron dependency or duplicate writes.
function resRecaps_(ctx) {
  var rows=resRows_(ctx), out=[];
  if(!rows.length)return out;
  for(var k=1;k<=resClosed_(ctx.today);k++){
    var w=resWeek_(k), perfect=[], lines=[];
    rows.forEach(function(r){
      var s=resStanding_(r,k), name=ctx.byPid[r.pid].name;
      if(s.intact===s.total)perfect.push(name);
      var yes=[], no=[], pending=[];
      r.goals.forEach(function(g,i){var a=resAnswer_(r,k,i);(a==='yes'?yes:a==='no'?no:pending).push(g);});
      var parts=[name+' — '+s.intact+'/'+s.total+' intact'];
      if(yes.length)parts.push('Kept: '+yes.join('; '));
      if(no.length)parts.push('Missed: '+no.join('; '));
      if(pending.length)parts.push('No check-in: '+pending.join('; '));
      lines.push(parts.join('\n'));
    });
    out.push({id:'res_2027_'+k,kind:'e',type:'resolution_recap',pid:'',ts:addDays_(w.deadline,1)+'T05:00:00.000Z',
      title:'2027 Resolutions · Week '+k,body:'Perfect records: '+(perfect.length?perfect.join(', '):'None confirmed')+'.\n\n'+lines.join('\n\n')});
  }
  return out;
}
