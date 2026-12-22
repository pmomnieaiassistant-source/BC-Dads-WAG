'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const context = vm.createContext({document: {querySelector: () => null}});
for (const file of ['shared', 'journal']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../fuel', file + '.js'), 'utf8'), context);
}

const samples = [
  ['Apple', 'apple'], ['Fresh raspberries', 'berries'], ['2 slices of American cheese', 'slices'],
  ['Cold-brew coffee', 'black'], ['Black coffee', 'black'], ['Iced latte with milk', 'latte'],
  ['String cheese', 'string'], ['Apple muffin', 'muffin'], ['Egg salad sandwich', 'sandwich'],
  ['Noodle soup', 'soup'], ['Vegetable quiche', 'quiche'], ['Cheese cracker sandwiches', 'crackers'],
  ['Gummy bears', 'gummies'], ['Sparkling water', 'seltzer'], ['Sugar-free mints', 'mints'],
  ['Power bites', 'bites'], ['Chocolate protein shake', 'shake'], ['Coffee', 'coffee'],
  ['Hazy IPA', 'beer'], ['Mixed fruit', 'fruit'], ['Chicken salad', 'meal']
];
for (const [name, key] of samples) {
  const e = Object.freeze({ items: [{name}], hasPhoto: false });
  assert.ok(context.foodThumb(e).includes('data-art="' + key + '"'), name);
}
const entry = {id:'abc', hasPhoto:true, items:[{name:'Apple'}]};
assert.match(context.foodThumb(entry), /data-photo="abc"/);
assert.doesNotMatch(context.foodThumb({...entry, loaded:true}), /data-photo/);
assert.match(context.foodThumb({...entry, thumb:'AQID'}, 'mini'), /^<img class="food mini" src="data:image\/jpeg;base64,AQID"/);
assert.match(context.foodThumb({items:[{name:'Unknown',category:'coffee'}]}), /data-art="coffee"/);
assert.match(context.foodThumb({text:'An apple'}), /data-art="apple"/);
