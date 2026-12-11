/** DNS Atlas 3.1 — SVG edges + native buttons; a read-only view of one response. */
import { recordRdata, parseSOA } from './record-utils.js';
import { buildConstellationModel, layoutConstellation, selectConstellation, pageEntries, nodeKey, nextConstellationKey, describeTTL, DOMAIN_SELECTION, GROUP_PAGE_SIZE, RECORD_EXPLANATIONS, STATUS_LABELS } from './constellation-model.js';

const SVG = 'http://www.w3.org/2000/svg';
const format = n => new Intl.NumberFormat().format(n);
const ordinal = n => String(n).padStart(2,'0');
const plural = n => `${format(n)} ${n===1?'record':'records'}`;
const knownStatus = value => Object.hasOwn(STATUS_LABELS,value) ? value : 'unknown';

export function initConstellation(panel, lookup, {onTable=()=>{}} = {}) {
  const doc = panel.ownerDocument, win = doc.defaultView;
  const model = buildConstellationModel(lookup);
  let selection = DOMAIN_SELECTION, projection = null, visible = true, destroyed = false, paused = false, inView = false;
  let resizeObserver, intersectionObserver, stage, graphLayer, nodeLayer, detail, graphNote, overview, motionButton;
  const reduced = win.matchMedia?.('(prefers-reduced-motion: reduce)');
  const cleanups = [];
  function listen(target,event,handler,options) {
    target?.addEventListener?.(event,handler,options);
    cleanups.push(()=>target?.removeEventListener?.(event,handler,options));
  }
  function el(tag,className='',text) {
    const node = doc.createElement(tag);
    if (className) node.className=className;
    if (text !== undefined) node.textContent=String(text);
    return node;
  }
  function svg(tag,attrs={},parent) {
    const node=doc.createElementNS(SVG,tag);
    for (const [name,value] of Object.entries(attrs)) node.setAttribute(name,String(value));
    parent?.append(node);
    return node;
  }
  function button(label,className='constellation-control') {
    const node=el('button',className,label); node.type='button'; return node;
  }
  function status(value) {
    const key=knownStatus(value);
    return el('span',`status-label status-${key}`,STATUS_LABELS[key]);
  }
  function field(list,label,value,{mono=false,full=false}={}) {
    const wrapper=el('div',full?'constellation-field is-full':'constellation-field');
    wrapper.append(el('dt','',label),el('dd',mono?'constellation-value':'',value)); list.append(wrapper);
  }
  function availability() {
    const list=el('ul','constellation-availability');
    model.groups.forEach(group=>{
      const row=el('li'); const left=el('span','constellation-availability-type',group.type); const right=el('span','constellation-availability-status');
      right.append(el('span','constellation-count',format(group.entries.length)),status(group.status)); row.append(left,right); list.append(row);
    });
    return list;
  }
  function sectionLabel(text) { return el('p','constellation-kicker',text); }
  function emptyMessage() {
    if (model.status==='no_records') return ['No records to map.','The query completed without returning records. No record nodes have been created.'];
    if (model.status==='nxdomain') return ['Domain not found.','The resolver reported NXDOMAIN. There is no returned answer to visualize.'];
    if (model.status==='timeout') return ['The resolver timed out.','No answer records were returned. A timeout is not proof that records are absent.'];
    if (model.status==='error') return ['Query failed.','No answer records were returned. A failed query is not an empty successful answer.'];
    if (model.status==='partial') return ['No returned records to map.','The response is partial. Review the record availability states below.'];
    return ['No records to map.','This response contains no records to visualize.'];
  }
  const shell=el('div','constellation-shell');
  const header=el('header','constellation-header');
  const heading=el('div');
  heading.append(sectionLabel('THE RESPONSE / NETWORK VIEW'),el('h2','constellation-heading','DNS constellation'),el('p','constellation-description','Explore the returned answers, grouped by DNS record type.'));
  const actions=el('div','constellation-header-actions');
  actions.append(el('span',`data-source-tag${model.isDemo?'':' is-live'}`,model.isDemo?'DEMONSTRATION DATA':'LIVE API RESPONSE'));
  const table=button('View record table'); table.dataset.constellationAction='table'; actions.append(table);
  header.append(heading,actions); shell.append(header);
  const note=el('p','constellation-disclaimer','Logical grouping of this response only. Edges show category membership, not physical connections, geographic locations, alias chains or an observed DNS resolution path.');
  const live=el('p','sr-only');live.setAttribute('role','status');live.setAttribute('aria-live','polite');live.setAttribute('aria-atomic','true');shell.append(live);
  if (!model.records.length) {
    const empty=el('div','constellation-empty');
    const [title,description]=emptyMessage(); empty.append(sectionLabel('RESPONSE STATE'),status(model.status),el('h3','',title),el('p','',description));
    if (model.message) empty.append(el('p','constellation-server-message',model.message));
    const aside=el('section','constellation-empty-availability'); aside.append(el('h3','','Record availability'),availability());
    const grid=el('div','constellation-layout constellation-empty-layout');grid.append(empty,aside);shell.append(grid,note);panel.replaceChildren(shell);
  } else {
    if (model.status!=='success') {
      const warning=el('p','constellation-response-note');warning.append(status(model.status),doc.createTextNode(' Only the records actually included in this response are shown. Missing groups are not proof of absence.'));shell.append(warning);
    }
    const layout=el('div','constellation-layout');
    const scene=el('section','constellation-scene');
    const toolbar=el('div','constellation-toolbar');
    const sceneMeta=el('div');sceneMeta.append(sectionLabel('ANSWER GROUPS'),el('p','constellation-total',`${format(model.populated.length)} types / ${plural(model.records.length)}`));
    const tools=el('div','constellation-tools'); overview=button('Overview');overview.dataset.constellationAction='overview';overview.disabled=true;
    motionButton=button('Pause motion');motionButton.dataset.constellationAction='motion';tools.append(overview,motionButton);toolbar.append(sceneMeta,tools);
    stage=el('div','constellation-stage');stage.dataset.motionState='offscreen';
    graphLayer=svg('svg',{class:'constellation-svg','aria-hidden':'true',focusable:'false'});nodeLayer=el('div','constellation-nodes');nodeLayer.setAttribute('role','group');nodeLayer.setAttribute('aria-label','DNS answer constellation nodes');stage.append(graphLayer,nodeLayer);
    graphNote=el('p','constellation-graph-note');
    const legend=el('div','constellation-legend');[['domain','Queried domain'],['group','Record type'],['record','Returned record']].forEach(([kind,label])=>{const item=el('span');item.append(el('i',`constellation-legend-mark ${kind}`),doc.createTextNode(label));legend.append(item);});
    const caption=el('div','constellation-caption');caption.append(legend,graphNote);
    scene.append(toolbar,stage,caption);
    detail=el('aside','constellation-inspector');detail.setAttribute('aria-label','Selected DNS node details');
    layout.append(scene,detail);shell.append(layout,note);panel.replaceChildren(shell);
    renderDetails();
    renderGraph();
    if (win.ResizeObserver) {resizeObserver=new win.ResizeObserver(()=>{if(visible)renderGraph();});resizeObserver.observe(stage);}
    listen(win,'resize',()=>{if(visible)renderGraph();checkFallbackVisibility();});
    if (win.IntersectionObserver) {
      intersectionObserver=new win.IntersectionObserver(entries=>{for(const entry of entries) if(entry.target===stage) inView=entry.isIntersecting;updateMotion();},{threshold:0});
      intersectionObserver.observe(stage);
    } else {
      listen(win,'scroll',checkFallbackVisibility,{passive:true});checkFallbackVisibility();
    }
    listen(doc,'visibilitychange',updateMotion);
    if (reduced?.addEventListener) listen(reduced,'change',updateMotion);
    else if (reduced?.addListener) {reduced.addListener(updateMotion);cleanups.push(()=>reduced.removeListener(updateMotion));}
    updateMotion();
  }
  listen(panel,'click',event=>{
    const target=event.target.closest('button[data-constellation-action]');
    if (!target || !panel.contains(target)) return;
    const action=target.dataset.constellationAction;
    if (action==='table') {onTable();return;}
    if (action==='motion') {paused=!paused;updateMotion();return;}
    if (action==='overview'||action==='domain') choose({kind:'domain'});
    if (action==='group') choose({kind:'group',type:target.dataset.type});
    if (action==='record') choose({kind:'record',index:Number(target.dataset.index)});
    if (action==='page') choose({kind:'page',page:Number(target.dataset.page)});
  });
  listen(panel,'keydown',event=>{
    const button=event.target.closest('[data-constellation-node]');
    if(!button||!nodeLayer?.contains(button))return;
    const buttons=[...nodeLayer.querySelectorAll('[data-constellation-node]')];
    const next=nextConstellationKey(buttons.map(node=>node.dataset.constellationNode),button.dataset.constellationNode,event.key);
    if(next!==null){event.preventDefault();buttons.find(node=>node.dataset.constellationNode===next)?.focus();}
  });
  function checkFallbackVisibility() {
    if(!stage||intersectionObserver)return;
    const rect=stage.getBoundingClientRect();inView=rect.width>0&&rect.height>0&&rect.bottom>0&&rect.top<win.innerHeight;updateMotion();
  }
  function updateMotion() {
    if (!stage||destroyed) return;
    const reason=reduced?.matches?'reduced':paused?'paused':!visible||!inView||doc.hidden?'offscreen':'running';
    stage.dataset.motionState=reason;
    motionButton.disabled=Boolean(reduced?.matches);
    motionButton.textContent=reduced?.matches?'Motion reduced':paused?'Resume motion':'Pause motion';
  }
  function choose(action) {
    const next=selectConstellation(model,selection,action);
    if(next===selection)return;
    const old=doc.activeElement;
    const inGraph=nodeLayer?.contains(old), inDetail=detail?.contains(old);
    const focusKey=inGraph?old.dataset.constellationNode:null;
    const detailKey=inDetail?old.dataset.detailKey:null;
    selection=next;
    renderGraph(true); renderDetails();
    // Retain keyboard focus across bounded DOM updates, including paging and compact projection.
    if(inGraph) focusNode(focusKey=== 'domain' ? 'domain' : nodeKey(selection));
    else if(inDetail) {
      const candidates=[...detail.querySelectorAll('[data-detail-key]')];
      const exact=candidates.find(node=>node.dataset.detailKey===detailKey&&!node.disabled);
      (exact||candidates.find(node=>!node.disabled)||detail.querySelector('h3'))?.focus({preventScroll:true});
    } else if(old===overview && overview.disabled) focusNode('domain');
    if(selection.kind==='record') {
      const entry=model.records[selection.index];live.textContent=`Selected ${entry.record.type} record ${entry.ordinal} of ${model.byType.get(entry.record.type).entries.length}. Details updated.`;
    } else if(selection.kind==='group') live.textContent=`Selected ${selection.type}. ${plural(model.byType.get(selection.type).entries.length)}. Details updated.`;
    else live.textContent='Domain overview selected.';
  }
  function focusNode(key) { [...nodeLayer.querySelectorAll('[data-constellation-node]')].find(node=>node.dataset.constellationNode===key)?.focus({preventScroll:true}); }
  function renderGraph(force=false) {
    if (!stage||destroyed||!visible) return;
    const width=Math.floor(stage.clientWidth); if(width<1)return;
    if (!force&&projection?.width===Math.max(240,width))return;
    const focusKey=nodeLayer.contains(doc.activeElement)?doc.activeElement.dataset.constellationNode:null;
    const nextProjection=layoutConstellation(model,selection,width);
    const sameLayout=projection && projection.width===nextProjection.width && projection.nodes.length===nextProjection.nodes.length && projection.nodes.every((node,i)=>{const next=nextProjection.nodes[i];return node.key===next.key && node.x===next.x && node.y===next.y;});
    projection=nextProjection;
    if(sameLayout) { updateGraphSelection(); return; }
    const {cx,cy,outer,inner,height,compact,focus,nodes,edges}=projection;
    stage.style.height=`${height}px`;stage.dataset.layout=focus?'focused':compact?'compact':'wide';
    graphLayer.setAttribute('viewBox',`0 0 ${projection.width} ${height}`);graphLayer.replaceChildren();nodeLayer.replaceChildren();
    const defs=svg('defs',{},graphLayer), gradient=svg('radialGradient',{id:'constellation-halo'},defs);
    svg('stop',{offset:'0%','stop-color':'#c98c68','stop-opacity':'.14'},gradient);svg('stop',{offset:'75%','stop-color':'#5f2e1b','stop-opacity':'.025'},gradient);svg('stop',{offset:'100%','stop-color':'#5f2e1b','stop-opacity':'0'},gradient);
    svg('circle',{cx,cy,r:Math.min(outer*1.12,190),fill:'url(#constellation-halo)'},graphLayer);
    const ring=svg('g',{class:'constellation-rings',fill:'none'},graphLayer);
    svg('ellipse',{cx,cy,rx:inner,ry:compact?111:inner,class:'constellation-inner-ring'},ring);
    svg('ellipse',{cx,cy,rx:outer,ry:compact?144:outer,class:'constellation-outer-ring'},ring);
    const arc=svg('g',{class:'constellation-orbit',style:`transform-origin:${cx}px ${cy}px`},graphLayer);
    svg('circle',{cx,cy,r:compact?Math.min(outer,115):outer+8,fill:'none','stroke-dasharray':'38 1200',class:'constellation-orbit-trace'},arc);
    svg('circle',{cx:cx+(compact?Math.min(outer,115):outer+8),cy,r:'2.2',class:'constellation-orbit-point'},arc);
    const links=svg('g',{class:'constellation-links',fill:'none'},graphLayer);
    edges.forEach(({from,to})=>{
      const dx=to.x-from.x,dy=to.y-from.y;
      const d=`M ${from.x} ${from.y} Q ${(from.x+to.x)/2-dy*.055} ${(from.y+to.y)/2+dx*.055} ${to.x} ${to.y}`;
      svg('path',{d,class:'constellation-edge','data-edge-from':from.key,'data-edge-to':to.key},links);
    });
    nodes.forEach(node=>{
      const b=button('',`constellation-node constellation-${node.kind}`);b.dataset.constellationNode=node.key;b.dataset.constellationAction=node.kind;
      b.style.setProperty('--x',`${node.x/projection.width*100}%`);b.style.setProperty('--y',`${node.y/height*100}%`);b.style.setProperty('--node-size',`${node.size}px`);
      if(node.kind==='domain') {
        b.setAttribute('aria-label',`Domain overview: ${model.domain||'Domain not reported'}`);b.title=model.domain||'Domain not reported';b.append(el('span','constellation-node-label','DOMAIN'),el('strong','constellation-domain-name',model.domain||'Not reported'));
      } else if(node.kind==='group') {
        const group=model.byType.get(node.type);b.dataset.type=node.type;b.setAttribute('aria-label',`${node.type} group, ${plural(group.entries.length)}`);
        b.append(el('strong','',node.type),el('span','constellation-node-label',format(group.entries.length)));
      } else {
        const group=model.byType.get(node.type);b.dataset.index=String(node.index);b.setAttribute('aria-label',`Inspect ${node.type} record ${node.ordinal} of ${group.entries.length}`);b.append(el('span','constellation-node-label',node.type),el('strong','',ordinal(node.ordinal)));
      }
      nodeLayer.append(b);
    });
    updateGraphSelection();
    graphNote.textContent=compact&&!focus?'Choose a record type to open its radial group.':focus?'Choose a returned record or return to the overview.':'Choose a type or record node. Large groups are shown in pages of three.';
    if(focusKey)focusNode(nodes.some(n=>n.key===focusKey)?focusKey:nodeKey(selection));
    checkFallbackVisibility();
  }
  function updateGraphSelection() {
    // On a stable projection, update only state, not geometry. CSS transitions
    // keep the selected node and its path continuous; the orbital clock is retained.
    const key=nodeKey(selection);
    [...nodeLayer.children].forEach((button,i)=>{
      const node=projection.nodes[i];
      button.setAttribute('aria-pressed',String(node.key===key));
      button.classList.toggle('is-active-path',node.kind==='group' && node.type===selection.type);
    });
    [...graphLayer.querySelectorAll('.constellation-edge')].forEach((path,i)=>{
      const {to}=projection.edges[i];
      path.classList.toggle('is-active',selection.type===to.type&&(to.kind==='group'||selection.kind==='group'||selection.index===to.index));
    });
    overview.disabled=selection.kind==='domain';
  }
  function renderDetails() {
    if(!detail)return;
    const content=el('div','constellation-inspector-content');
    const header=el('div','constellation-inspector-heading');header.append(sectionLabel(selection.kind==='record'?'RECORD INSPECTOR':selection.kind==='group'?'GROUP INSPECTOR':'DOMAIN INSPECTOR'));
    if(selection.kind==='domain') {
      const title=el('h3','constellation-inspector-title',model.domain||'Domain not reported');title.tabIndex=-1;header.append(title,status(model.status));
      content.append(header,el('p','constellation-inspector-description',`${plural(model.records.length)} in ${format(model.populated.length)} populated types. Select a type or an individual record to inspect its returned fields.`),el('h4','constellation-subheading','Record availability'),availability());
    } else {
      const group=model.byType.get(selection.type), explanation=RECORD_EXPLANATIONS[group.type];
      const title=el('h3','constellation-inspector-title',`${group.type} / ${explanation.name}`);title.tabIndex=-1;header.append(title,status(group.status));
      content.append(header,el('p','constellation-inspector-description',explanation.description));
      if(selection.kind==='record') {
        const {record,ordinal:order,index}=model.records[selection.index];const ttl=describeTTL(record.ttl);
        const selected=el('section','constellation-record-detail');const titleRow=el('div','constellation-record-top');titleRow.append(sectionLabel(`RECORD ${ordinal(order)} / ${format(group.entries.length)}`));
        const copy=button('Copy value');copy.dataset.copyRecord=String(index);copy.dataset.detailKey='copy';copy.setAttribute('aria-label',`Copy ${record.type} record ${order} value`);titleRow.append(copy);selected.append(titleRow);
        const fields=el('dl','constellation-fields');field(fields,'Owner name',record.name??'Not reported',{mono:true,full:true});field(fields,'Returned value',recordRdata(record),{mono:true,full:true});field(fields,'Time to live',ttl.value,{mono:true});if(record.type==='MX')field(fields,'Mail priority',record.priority==null?'Not reported':String(record.priority),{mono:true});if(record.type==='SOA'){const soa=record.soa??parseSOA(record.value);if(soa){for(const [label,value] of [['Primary nameserver',soa.primary],['Responsible mailbox (DNS name)',soa.contact],['Serial',soa.serial],['Refresh (s)',soa.refresh],['Retry (s)',soa.retry],['Expire (s)',soa.expire],['Minimum (s)',soa.minimum]])field(fields,label,value,{mono:true,full:typeof value==='string'});}}selected.append(fields,el('p','constellation-caching',ttl.explanation));content.append(selected);
      }
      const listHeading=el('div','constellation-list-heading');listHeading.append(el('h4','constellation-subheading',`${group.type} records`));
      const items=pageEntries(group,selection.page), start=selection.page*GROUP_PAGE_SIZE+1, end=start+items.length-1;
      listHeading.append(el('span','constellation-page-count',`${start}–${end} of ${format(group.entries.length)}`));content.append(listHeading);
      const records=el('ul','constellation-record-list');items.forEach(entry=>{
        const item=el('li'),b=button('','constellation-list-record');b.dataset.constellationAction='record';b.dataset.index=String(entry.index);b.dataset.detailKey=`record-${entry.index}`;b.setAttribute('aria-pressed',String(selection.index===entry.index));
        b.append(el('span','constellation-list-index',ordinal(entry.ordinal)),el('span','constellation-list-value',recordRdata(entry.record)),el('span','constellation-list-arrow','↗'));item.append(b);records.append(item);
      });content.append(records);
      if(group.entries.length>GROUP_PAGE_SIZE) {
        const pager=el('div','constellation-pager');[['Previous',selection.page-1,selection.page===0,'prev'],['Next',selection.page+1,end>=group.entries.length,'next']].forEach(([label,page,disabled,key])=>{const b=button(label);b.dataset.constellationAction='page';b.dataset.page=String(page);b.dataset.detailKey=key;b.disabled=disabled;pager.append(b);});content.append(pager);
      }
    }
    detail.replaceChildren(content);
  }
  return {
    setVisible(value) {visible=Boolean(value);if(visible){renderGraph();checkFallbackVisibility();}updateMotion();},
    destroy() {destroyed=true;resizeObserver?.disconnect();intersectionObserver?.disconnect();cleanups.forEach(fn=>fn());if(stage)stage.dataset.motionState='offscreen';},
  };
}
