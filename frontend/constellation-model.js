/** DNS Atlas 3.1 — a projection of normalized lookup answers, not a topology. */
import { RECORD_TYPES } from './api.js';

export const GROUP_PAGE_SIZE = 3;
export const RECORD_EXPLANATIONS = Object.freeze({
  A: { name: 'IPv4 address', description: 'Maps the record owner to an IPv4 address.' },
  AAAA: { name: 'IPv6 address', description: 'Maps the record owner to an IPv6 address.' },
  MX: { name: 'Mail exchange', description: 'Identifies a mail exchanger for the record owner. Lower preference values are preferred.' },
  NS: { name: 'Name server', description: 'Identifies a name server for the record owner. The answer alone does not reveal the full delegation or resolution path.' },
  CNAME: { name: 'Canonical name', description: 'Identifies the canonical target of an alias. This view does not follow or infer an alias chain.' },
  SOA: { name: 'Start of authority', description: 'Describes zone authority: primary nameserver, responsible mailbox, serial and refresh, retry, expire and minimum values. SOA minimum is not the returned record TTL.' },
  TXT: { name: 'Text record', description: 'Contains text published by the record owner, often used for verification or policy. DNS Atlas does not interpret or validate that text.' },
});
export const STATUS_LABELS = Object.freeze({ success:'Successful', partial:'Partial response', no_records:'No records', nxdomain:'Domain not found', timeout:'Timed out', error:'Query failed', not_queried:'Not queried', unknown:'Not reported' });
export const DOMAIN_SELECTION = Object.freeze({ kind:'domain', type:null, index:null, page:0 });

/** One entry per returned record; original array index is the stable local identity.
 * No deduplication, synthesized TTL, inferred aliases, or additional network calls.
 */
export function buildConstellationModel(lookup) {
  const groups = RECORD_TYPES.map(type => ({ type, status:lookup.recordStatus?.[type]?.status ?? 'unknown', entries:[] }));
  const byType = new Map(groups.map(group => [group.type, group]));
  const records = lookup.records.map((record, index) => {
    const group = byType.get(record.type);
    if (!group) throw new TypeError('Expected a supported normalized DNS record type.');
    const entry = { index, ordinal:group.entries.length + 1, record };
    group.entries.push(entry);
    return entry;
  });
  return { domain:lookup.domain, isDemo:lookup.isDemo === true, status:lookup.status, message:lookup.message, records, groups, byType, populated:groups.filter(group => group.entries.length) };
}

export function pageEntries(group, page=0) {
  return group.entries.slice(page * GROUP_PAGE_SIZE, (page + 1) * GROUP_PAGE_SIZE);
}

/** Pure selection transition. Invalid targets do not create a node or change state. */
export function selectConstellation(model, state, action) {
  if (action.kind === 'domain') return DOMAIN_SELECTION;
  if (action.kind === 'group') {
    const group = model.byType.get(action.type);
    if (!group?.entries.length) return state;
    return {kind:'group', type:group.type, index:null, page:state.type === group.type ? state.page : 0};
  }
  if (action.kind === 'record') {
    const entry = Number.isInteger(action.index) ? model.records[action.index] : undefined;
    if (!entry) return state;
    return {kind:'record', type:entry.record.type, index:entry.index, page:Math.floor((entry.ordinal-1)/GROUP_PAGE_SIZE)};
  }
  if (action.kind === 'page') {
    const group = model.byType.get(state.type);
    if (!group?.entries.length || !Number.isInteger(action.page)) return state;
    const last = Math.ceil(group.entries.length/GROUP_PAGE_SIZE)-1;
    const page = Math.max(0, Math.min(last, action.page));
    if (page === state.page) return state;
    return {kind:'group',type:group.type,index:null,page};
  }
  return state;
}

export const nodeKey = state => state.kind === 'record' ? `r-${state.index}` : state.kind === 'group' ? `g-${state.type}` : 'domain';
const point = (cx, cy, rx, ry, degrees) => {
  const angle = degrees * Math.PI/180;
  return {x:cx+rx*Math.cos(angle),y:cy+ry*Math.sin(angle)};
};

/** Pixel-space projection. All buttons remain full-sized (no SVG scaling of controls).
 * Wide: all populated groups and a bounded page of leaves per group.
 * Compact: all populated group hubs, then a focused radial cluster on selection.
 */
export function layoutConstellation(model, state, measuredWidth) {
  const width = Math.max(240, Math.floor(measuredWidth || 320));
  const compact = width < 590;
  const height = compact ? 352 : Math.min(590, Math.max(498, Math.round(width*.69)));
  const cx = width/2, cy = height/2;
  const outer = compact ? Math.min(width/2-28, 140) : Math.min(width,height)/2-36;
  const inner = compact ? Math.min(width/2-34, 103) : outer*.59;
  const focus = compact && state.type !== null && model.byType.get(state.type)?.entries.length > 0;
  const nodes = [], edges = [];
  const add = (node, parent=null) => {
    nodes.push(node);
    if (parent) edges.push({from:parent, to:node});
    return node;
  };
  const root = add({key:'domain',kind:'domain',x:cx,y:cy,size:compact?90:126});
  if (focus) {
    const group = model.byType.get(state.type);
    const hub = add({key:`g-${group.type}`,kind:'group',type:group.type,x:cx,y:cy-83,size:54},root);
    const entries = pageEntries(group,state.page);
    entries.forEach((entry,i) => {
      const xOffset = entries.length === 1 ? 0 : (i-(entries.length-1)/2) * (entries.length===2 ? Math.min(122,width-64) : Math.min(105,width/2-27));
      const y = Math.abs(xOffset) < 1 ? 27 : 50;
      add({key:`r-${entry.index}`,kind:'record',type:group.type,index:entry.index,ordinal:entry.ordinal,x:cx+xOffset,y,size:46},hub);
    });
  } else {
    model.populated.forEach(group => {
      const angle = -90 + RECORD_TYPES.indexOf(group.type)*(360/RECORD_TYPES.length);
      const pos = point(cx,cy,inner,compact?111:inner,angle);
      const hub = add({key:`g-${group.type}`,kind:'group',type:group.type,...pos,size:compact?54:60},root);
      if (!compact) {
        const entries = pageEntries(group,state.type === group.type ? state.page : 0);
        entries.forEach((entry,i) => {
          const offset = (i-(entries.length-1)/2)*Math.min(18, (360/RECORD_TYPES.length)/3);
          add({key:`r-${entry.index}`,kind:'record',type:group.type,index:entry.index,ordinal:entry.ordinal,...point(cx,cy,outer,outer,angle+offset),size:46},hub);
        });
      }
    });
  }
  return {width,height,cx,cy,outer,inner,compact,focus:Boolean(focus),nodes,edges};
}

/** Arrow-key navigation uses the current rendered node order, with wrapping. */
export function nextConstellationKey(keys,current,key) {
  if (!keys.length) return null;
  if (key === 'Home') return keys[0];
  if (key === 'End') return keys.at(-1);
  const index = keys.indexOf(current);
  if (['ArrowRight','ArrowDown'].includes(key)) return keys[(index+1)%keys.length];
  if (['ArrowLeft','ArrowUp'].includes(key)) return keys[(Math.max(0,index)-1+keys.length)%keys.length];
  return null;
}

/** No guessed TTL; zero and absence have different meanings. */
export function describeTTL(ttl) {
  if (ttl == null) return { value:'Not reported', explanation:'This response did not include a TTL.' };
  return { value:`${ttl} s`, explanation:ttl===0 ? 'A zero TTL means this answer should not be retained for later queries.' : 'The returned TTL permits caching for up to this many seconds from the response. A recursive resolver may report the remaining lifetime of a cached answer.' };
}
