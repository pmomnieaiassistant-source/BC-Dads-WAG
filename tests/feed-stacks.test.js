// node tests/feed-stacks.test.js
const fs=require('fs'),assert=require('assert'),html=fs.readFileSync(__dirname+'/../index.html','utf8');
const helpers=html.slice(html.indexOf('  function stackIndex('),html.indexOf('  // Show card i:'));
const {stackIndex,stackD}=new Function(helpers+';return {stackIndex,stackD};')();
assert.equal(stackIndex(4,4),0);assert.equal(stackIndex(-1,4),3);assert.equal(stackIndex(9,4),1);
assert.equal(stackD(0,3,4),1);assert.equal(stackD(3,3,4),0);assert.equal(stackD(1,3,4),2);
assert.equal(stackD(0,1,2),1);assert.equal(stackD(1,0,2),1);
assert(!html.includes('ACT.hideStack(o.st.getAttribute'));
assert(!html.includes('deleteStack:'));assert(!html.includes('stackOptionsSheet('));
assert(html.includes("button.setAttribute('data-a','hideStack')"));assert(html.includes('Hide from feed'));
const posCode=html.slice(html.indexOf('  function stackPopupPosition('),html.indexOf('  function openStackPopup('));
const pos=new Function(posCode+';return stackPopupPosition;')();
assert.deepStrictEqual(pos(200,300,180,48,400,800),{left:110,top:240});
assert.deepStrictEqual(pos(2,20,180,48,400,800),{left:12,top:32});
assert.deepStrictEqual(pos(398,790,180,48,400,800),{left:208,top:730});
assert(html.includes("},500);"));assert(html.includes("clearHold(d)"));
// Summary buttons must not fall back to a light native iOS button background.
const summaryStyle=html.match(/\.stkl button\s*\{([^}]+)\}/)[1];
for(const declaration of ['-webkit-appearance:none','appearance:none','background:var(--bg)','color:var(--text)','border:1px solid var(--line2)']) assert(summaryStyle.includes(declaration));
assert(html.includes('data-a="stkGo"'));
console.log('Feed stack checks passed');
