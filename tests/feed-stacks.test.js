// node tests/feed-stacks.test.js
const fs=require('fs'),assert=require('assert'),html=fs.readFileSync(__dirname+'/../index.html','utf8');
const helpers=html.slice(html.indexOf('  function stackIndex('),html.indexOf('  // Show card i:'));
const {stackIndex,stackD}=new Function(helpers+';return {stackIndex,stackD};')();
assert.equal(stackIndex(4,4),0);assert.equal(stackIndex(-1,4),3);assert.equal(stackIndex(9,4),1);
assert.equal(stackD(0,3,4),1);assert.equal(stackD(3,3,4),0);assert.equal(stackD(1,3,4),2);
assert.equal(stackD(0,1,2),1);assert.equal(stackD(1,0,2),1);
assert(!html.includes('ACT.hideStack(o.st.getAttribute'));
assert(html.includes("data-a=\"hideStack\""));assert(html.includes("data-a=\"deleteStack\""));
assert(html.includes("if(!S.me.admin)return;"));assert(html.includes("queue('adminDelete',{id:id}"));
assert(html.includes("},500);"));assert(html.includes("clearHold(d)"));
console.log('Feed stack checks passed');
