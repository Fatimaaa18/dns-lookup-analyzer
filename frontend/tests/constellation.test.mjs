import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLookup } from '../api.js';
import { demoLookup } from '../fixtures.js';
import { buildConstellationModel, layoutConstellation, selectConstellation, pageEntries, nodeKey, nextConstellationKey, describeTTL, DOMAIN_SELECTION, GROUP_PAGE_SIZE, RECORD_EXPLANATIONS } from '../constellation-model.js';

const sample = () => normalizeLookup(demoLookup('atlas.test','ALL'), {domain:'atlas.test',recordType:'ALL',isDemo:true});
const modelOf = lookup => buildConstellationModel(lookup);
function dense(count=24) {
  return normalizeLookup({domain:'dense.test',status:'success',records:Array.from({length:count},(_,i)=>({id:'repeated-id',type:'TXT',owner:`owner-${i}.dense.test`,value:`<untrusted & ${i}>`,ttl:i===0?0:i===1?null:42}))},{recordType:'ALL'});
}

test('constellation preserves every normalized answer, source, original owner and ordinal',()=>{
  const lookup=sample(),before=structuredClone(lookup),model=modelOf(lookup);
  assert.equal(model.domain,'atlas.test');assert.equal(model.isDemo,true);assert.equal(model.records.length,11);
  assert.deepEqual(model.populated.map(g=>[g.type,g.entries.length]),[['A',2],['AAAA',1],['MX',2],['NS',2],['CNAME',1],['TXT',3]]);
  model.records.forEach((entry,i)=>{assert.equal(entry.index,i);assert.equal(entry.record,lookup.records[i]);});
  assert.equal(model.byType.get('CNAME').entries[0].record.value,'edge.atlas.test.');
  assert.equal(model.byType.get('TXT').entries[2].record.name,'_verification.edge.atlas.test');
  assert.deepEqual(lookup,before);
});

test('single-type queries and absent types create no invented groups or records',()=>{
  const lookup=normalizeLookup(demoLookup('example.com','A'),{recordType:'A',isDemo:true});
  const model=modelOf(lookup);assert.deepEqual(model.populated.map(g=>g.type),['A']);
  assert.equal(model.byType.get('TXT').status,'not_queried');assert.equal(model.byType.get('TXT').entries.length,0);
  const layout=layoutConstellation(model,DOMAIN_SELECTION,800);assert.equal(layout.nodes.length,4);assert.equal(layout.edges.length,3);
});

test('empty answers and failed queries preserve their distinct normalized statuses',()=>{
  for(const [domain,status] of [['empty.test','no_records'],['missing.test','nxdomain'],['timeout.test','timeout'],['failure.test','error']]){
    const model=modelOf(normalizeLookup(demoLookup(domain,'ALL'),{isDemo:true,recordType:'ALL'}));
    assert.equal(model.status,status);assert.equal(model.records.length,0);assert.equal(model.populated.length,0);
    assert.equal(model.byType.get('A').status,status);
    assert.equal(selectConstellation(model,DOMAIN_SELECTION,{kind:'group',type:'A'}),DOMAIN_SELECTION);
  }
});

test('partial response includes only actual records and preserves per-type failure status',()=>{
  const lookup=normalizeLookup({domain:'partial.test',status:'success',records:[{type:'A',value:'192.0.2.1',ttl:10}],recordStatus:{AAAA:'timeout',TXT:'error'}},{recordType:'ALL'});
  const model=modelOf(lookup);assert.equal(model.status,'partial');assert.equal(model.isDemo,false);assert.equal(model.records.length,1);assert.equal(model.byType.get('AAAA').status,'timeout');assert.equal(model.byType.get('TXT').status,'error');assert.equal(model.byType.get('MX').status,'unknown');
});

test('selection uses original array indexes, retains duplicate records and never selects nonexistent nodes',()=>{
  const lookup=dense(8),model=modelOf(lookup);
  const selected=selectConstellation(model,DOMAIN_SELECTION,{kind:'record',index:6});
  assert.deepEqual(selected,{kind:'record',type:'TXT',index:6,page:2});assert.equal(nodeKey(selected),'r-6');
  assert.equal(model.records[6].record.value,'<untrusted & 6>');
  assert.equal(model.records[0].record.id,model.records[6].record.id);
  assert.equal(selectConstellation(model,selected,{kind:'record',index:99}),selected);
  assert.equal(selectConstellation(model,selected,{kind:'group',type:'MX'}),selected);
  assert.equal(selectConstellation(model,selected,{kind:'domain'}),DOMAIN_SELECTION);
});

test('paging is bounded and all records remain reachable without unbounded graph nodes',()=>{
  const model=modelOf(dense(50)),group=model.byType.get('TXT');
  let state=selectConstellation(model,DOMAIN_SELECTION,{kind:'group',type:'TXT'});
  const seen=[];
  for(let i=0;i<Math.ceil(group.entries.length/GROUP_PAGE_SIZE);i++){
    state=selectConstellation(model,state,{kind:'page',page:i});seen.push(...pageEntries(group,state.page).map(entry=>entry.index));
    assert.ok(layoutConstellation(model,state,750).nodes.length<=5);
  }
  assert.deepEqual(seen,Array.from({length:50},(_,i)=>i));
  assert.equal(selectConstellation(model,state,{kind:'page',page:999}),state);
  assert.equal(selectConstellation(model,state,{kind:'page',page:-2}).page,0);
});

test('wide graph contains only domain-to-type and type-to-returned-record membership edges',()=>{
  const model=modelOf(sample()),projection=layoutConstellation(model,DOMAIN_SELECTION,800);
  assert.equal(projection.nodes.length,18);assert.equal(projection.edges.length,17);
  assert.equal(new Set(projection.nodes.map(n=>n.key)).size,projection.nodes.length);
  for(const {from,to} of projection.edges){
    if(to.kind==='group')assert.equal(from.kind,'domain');
    else {assert.equal(to.kind,'record');assert.equal(from.kind,'group');assert.equal(from.type,model.records[to.index].record.type);}
  }
});

test('responsive geometry bounds and separates full-sized targets for overview and compact group detail',()=>{
  const model=modelOf(sample());
  for(const width of [240,276,342,580,590,620,720,1024]){
    for(const state of [DOMAIN_SELECTION,selectConstellation(model,DOMAIN_SELECTION,{kind:'group',type:'TXT'}),selectConstellation(model,DOMAIN_SELECTION,{kind:'record',index:10})]){
      const {nodes,edges,width:w,height}=layoutConstellation(model,state,width);
      for(const node of nodes){const r=node.size/2;assert.ok(node.size>=44);assert.ok(node.x-r>=0&&node.x+r<=w&&node.y-r>=0&&node.y+r<=height,`${width} ${node.key}`);}
      for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){const a=nodes[i],b=nodes[j];assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=a.size/2+b.size/2,`${width} overlap ${a.key}/${b.key}`);}
      assert.equal(edges.length,nodes.length-1);
    }
  }
});

test('keyboard navigation wraps, supports Home/End and does not capture unrelated keys',()=>{
  const keys=['domain','g-A','r-0','r-1'];assert.equal(nextConstellationKey(keys,'domain','ArrowLeft'),'r-1');assert.equal(nextConstellationKey(keys,'r-1','ArrowDown'),'domain');assert.equal(nextConstellationKey(keys,'g-A','Home'),'domain');assert.equal(nextConstellationKey(keys,'domain','End'),'r-1');assert.equal(nextConstellationKey(keys,'r-0','Tab'),null);assert.equal(nextConstellationKey([],'domain','ArrowRight'),null);
});

test('zero TTL and absent TTL are distinct; explanations cover all seven types',()=>{
  const model=modelOf(dense(3));assert.equal(model.records[0].record.ttl,0);assert.equal(model.records[1].record.ttl,null);assert.equal(describeTTL(0).value,'0 s');assert.equal(describeTTL(null).value,'Not reported');assert.equal(describeTTL(42).value,'42 s');assert.equal(Object.keys(RECORD_EXPLANATIONS).length,7);
});
