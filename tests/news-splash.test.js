// Run: node tests/news-splash.test.js
const fs=require('fs'),assert=require('assert');
const html=fs.readFileSync(__dirname+'/../index.html','utf8');
const start=html.indexOf('  function newsIcon('),end=html.indexOf('  function money(',start);
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const md=new Function('esc',html.slice(start,end)+';return md;')(esc);
const out=md('Intro **Workout**.\n\n- **Work out now:** Pick a session.\n- **Got a workout you love?** Describe it.\n- **Share it with the boys:** Try a session.\n\n**Example:** “30-minute workout.”\n\nThe **Ledger** moved.');
assert.equal((out.match(/class="news-feature"/g)||[]).length,3);
assert(out.includes('<h3>Work out now</h3>'));assert(out.includes('<h3>Got a workout you love?</h3>'));
assert(out.includes('news-example-label'));assert(out.includes('news-aside'));
assert(md('- Ordinary bullet\n- **Posts:** Hello').includes('<h3>Posts</h3>'));
assert(!md('<img src=x onerror=alert(1)>').includes('<img'));
assert(md('See https://example.com/?a=1&b=2').includes('href="https://example.com/?a=1&amp;b=2"'));
assert(html.includes('class="news-actions"'));assert(html.includes('data-a="newsHide"'));assert(html.includes('data-a="newsNext"'));
console.log('News splash tests passed');
