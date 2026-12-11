import test from 'node:test';
import assert from 'node:assert/strict';
import { COMMANDS, filterCommands, commandAvailability, moveSelection, isCommandShortcut } from '../command-model.js';

const enabled = {hasResults:true,hasRecords:true,lookupPending:false};
const ids = matches => matches.map(c=>c.id);

test('eight immutable command definitions, stable unique IDs',()=>{
  assert.equal(COMMANDS.length,8);assert.equal(new Set(ids(COMMANDS)).size,8);assert.ok(Object.isFrozen(COMMANDS));assert.ok(COMMANDS.every(Object.isFrozen));
});
test('empty or whitespace filter preserves registry order',()=>{assert.deepEqual(ids(filterCommands('  ',enabled)),ids(COMMANDS));});
test('aliases are case-insensitive and support multiple tokens',()=>{
  assert.deepEqual(ids(filterCommands(' TTL   CACHE ',enabled)),['lab']);
  assert.ok(ids(filterCommands('resolver',enabled)).includes('compare'));
  assert.ok(ids(filterCommands('records',enabled)).includes('results'));
  assert.deepEqual(ids(filterCommands('constellation graph',enabled)),['constellation']);
});
test('unmatched and HTML-like search text do not create commands',()=>{assert.deepEqual(filterCommands('<script>'),[]);assert.deepEqual(filterCommands('zz-no-command'),[]);});
test('unavailable results remain discoverable and explained',()=>{
  for(const id of ['results','constellation'])assert.match(commandAvailability(id,{}),/lookup first/);
  assert.equal(filterCommands('constellation')[0].disabledReason,commandAvailability('constellation'));
});
test('empty successful response enables results, not constellation',()=>{
  const ctx={hasResults:true,hasRecords:false};assert.equal(commandAvailability('results',ctx),'');assert.match(commandAvailability('constellation',ctx),/no records/);
  assert.equal(commandAvailability('constellation',enabled),'');
});
test('pending lookup permits cancellation through new lookup, not focus command',()=>{
  const ctx={lookupPending:true};assert.match(commandAvailability('focus-search',ctx),/pending/);assert.equal(commandAvailability('new-lookup',ctx),'');
});
test('arrow navigation wraps enabled commands, skipping disabled ones',()=>{
  const m=filterCommands('',{});assert.equal(moveSelection(m,'history',1),'learn');assert.equal(moveSelection(m,'learn',-1),'history');assert.equal(moveSelection(m,'focus-search',1),'new-lookup');assert.equal(moveSelection(m,'new-lookup',-1),'focus-search');
});
test('selection falls back predictably after filtering or availability changes',()=>{
  const m=filterCommands('cache',enabled);assert.equal(moveSelection(m,'history',1),'lab');assert.equal(moveSelection(m,null,-1),'lab');assert.equal(moveSelection([],null,1),null);assert.equal(moveSelection(filterCommands('constellation'),null,1),null);
});
test('Control+K and Meta+K recognized; other modifiers and IME ignored',()=>{
  assert.ok(isCommandShortcut({key:'k',ctrlKey:true}));assert.ok(isCommandShortcut({key:'K',metaKey:true}));
  for(const e of [{key:'k'},{key:'j',ctrlKey:true},{key:'k',ctrlKey:true,metaKey:true},{key:'k',ctrlKey:true,shiftKey:true},{key:'k',metaKey:true,altKey:true},{key:'k',ctrlKey:true,isComposing:true}])assert.equal(isCommandShortcut(e),false);
});
