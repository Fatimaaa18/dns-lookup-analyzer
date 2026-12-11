import { api, validateDomain, RECORD_TYPES } from './api.js';
import { initSphere } from './sphere.js';
import { initLearn } from './learn.js';
import { initTTLLab } from './ttl-lab.js';
import { initMotion } from './motion.js';
import { recordRdata, recordSignature, parseSOA } from './record-utils.js';
import { initConstellation } from './constellation.js';
import { createLookupMotion } from './lookup-motion.js';
import { initCommandPalette } from './command-palette.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const icon = name => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const statusNames = {success:'Successful',partial:'Partial response',no_records:'No records',nxdomain:'Domain not found',timeout:'Timed out',error:'Query failed',not_queried:'Not queried',unknown:'Not reported'};
const state = { view:'lookup', lookup:null, recordFilter:'ALL', resultTab:'records', comparison:null, history:[], historyStatus:'idle', controllers:new Map(), toastTimer:null };
let constellation = null;
let sphere = null;
let commandPalette = null;
const lookupMotion = createLookupMotion(({pending, outcome, isDemo}) => {
  const home = $('#lookup-home');
  home.dataset.lookupState = pending ? 'pending' : 'idle';
  home.dataset.lookupOutcome = outcome;
  setBusy($('#lookup-form'),pending,pending ? 'Analyzing…' : 'Analyze');
  const caption = $('#lookup-pending-caption');
  caption.hidden = !pending;
  caption.textContent = pending ? (isDemo ? 'Opening sample response…' : $('#lookup-form input[value="ALL"]').checked ? 'Querying record types (one request at a time)…' : 'Awaiting API response…') : '';
  sphere?.setLookupPending(pending);
  commandPalette?.refresh();
  if (outcome === 'cancelled') announce('Lookup cancelled.');
});
const resultTabs = ['records', 'analysis', 'constellation'];
const comparisonInitial = $('#compare-content').innerHTML;
const allowedViews = ['lookup','compare','history','learn'];
const motion = initMotion({nav:$('.main-nav')});
const isSuccessful = result => result.backendStatus !== 'error' && ['success','no_records'].includes(result.status);
const number = value => value == null || !Number.isFinite(Number(value)) ? '—' : new Intl.NumberFormat(undefined, {maximumFractionDigits:2}).format(value);
const duration = value => value == null ? 'Not reported' : `${number(value)} ms`;
const ttl = value => value == null ? 'Not reported' : `${number(value)} s`;
const status = value => `<span class="status-label status-${escape(value)}">${escape(statusNames[value] || 'Not reported')}</span>`;
const source = isDemo => `<span class="data-source-tag${isDemo ? '' : ' is-live'}">${isDemo ? 'DEMONSTRATION DATA' : 'LIVE API RESPONSE'}</span>`;
const time = value => {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return {full:'Time not reported',date:'Not reported',clock:''};
  return {full:date.toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}),date:date.toLocaleDateString(undefined,{dateStyle:'medium'}),clock:date.toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'})};
};

function announce(message) { $('#announcer').textContent = message; }
function toast(message) {
  clearTimeout(state.toastTimer);
  $('#toast').textContent = message;
  $('#toast').hidden = false;
  state.toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 3500);
}
function request(scope) {
  state.controllers.get(scope)?.abort();
  const controller = new AbortController();
  state.controllers.set(scope, controller);
  return controller;
}
function errorMessage(error) {
  if (error?.code === 'timeout') return 'The API did not respond in time. Check the service, then try again. No sample response was substituted.';
  if (error?.code === 'network') return 'The API could not be reached. Check your connection and the configured service, then try again. No sample response was substituted.';
  if (error?.code === 'invalid_response') return 'The API response could not be read. Its JSON format needs to match the frontend adapter. No sample response was substituted.';
  return error?.message || 'The request could not be completed. Please try again.';
}
function setBusy(form, busy, text) {
  form.setAttribute('aria-busy', String(busy));
  $$('input,select,button', form).forEach(control => { control.disabled = busy; });
  const submit = $('button[type="submit"]', form);
  submit?.classList.toggle('is-loading', busy);
  if (submit && text) $('.submit-label', submit).textContent = text;
  if (!busy) syncModeControls();
}
function syncModeControls({reset=false}={}) {
  const live = api.mode === 'live';
  const all = $('#lookup-form input[value="ALL"]');
  const compare = $('#compare-type');
  const compareAll = $('option[value="ALL"]',compare);
  if (reset) $('#lookup-form input[value="'+(live?'A':'ALL')+'"]').checked=true;
  if (reset || (live && compare.value==='ALL')) compare.value='A';
  all.disabled = $('#lookup-form').getAttribute('aria-busy') === 'true';
  all.parentElement.title = live ? 'Queries seven record types, one request at a time.' : '';
  compareAll.disabled = live;
  compareAll.textContent = live ? 'All records (demo only)' : 'All records';
}
function setError(input, target, message) {
  input.setAttribute('aria-invalid', String(Boolean(message)));
  target.textContent = message || '';
  target.hidden = !message;
}
function emptyMarkup(title, description, {failure=false, action='', glyph='search'}={}) {
  return `<div class="empty-state${failure ? ' failure-state' : ''}">${icon(glyph)}<h2>${escape(title)}</h2><p>${escape(description)}</p>${action}</div>`;
}
function loadingMarkup(label) {
  return `<div class="loading-state" role="status"><svg class="query-orbit" viewBox="0 0 80 80" aria-hidden="true"><circle class="orbit-core" cx="40" cy="40" r="19"/><ellipse cx="40" cy="40" rx="35" ry="13" transform="rotate(-35 40 40)"/><ellipse cx="40" cy="40" rx="25" ry="32" transform="rotate(20 40 40)" opacity=".35"/><circle class="packet" cx="68.7" cy="19.9" r="2.5"/></svg><p>${escape(label)}</p><small>Waiting for the requested response. No resolution path is observed.</small></div>`;
}
function focusHeading(view) {
  const heading = view === 'lookup' && !$('#lookup-results').hidden ? $('#lookup-results h1') : $(`#${view}-view h1`);
  if (heading) { heading.tabIndex = -1; heading.focus({preventScroll:true}); }
}
function showView(view, {focus=false, updateHash=false}={}) {
  if (!allowedViews.includes(view)) view = 'lookup';
  if (state.view !== view) {
    state.controllers.get(state.view)?.abort();
    if (state.view === 'history') state.controllers.get('history-detail')?.abort();
  }
  state.view = view;
  $$('.view').forEach(section => { section.hidden = section.id !== `${view}-view`; });
  $$('[data-nav]').forEach(link => {
    if (link.dataset.nav === view) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  });
  if (updateHash && location.hash !== `#${view}`) history.pushState(null,'',`#${view}`);
  document.title = view === 'lookup' ? 'DNS Atlas — Beyond the Domain.' : `${view[0].toUpperCase()+view.slice(1)} — DNS Atlas`;
  if (view === 'history') loadHistory();
  document.dispatchEvent(new CustomEvent('dnsatlas:viewchange',{detail:{view}}));
  constellation?.setVisible(view === 'lookup' && state.resultTab === 'constellation' && !$('#lookup-results').hidden);
  motion.viewChanged($(`#${view}-view`));
  if (focus) { window.scrollTo({top:0,behavior:'auto'}); focusHeading(view); }
}
function newLookup() {
  constellation?.destroy(); constellation = null;
  state.controllers.get('lookup')?.abort();
  $('#lookup-home').hidden = false;
  $('#lookup-results').hidden = true;
  showView('lookup',{updateHash:true});
  setError($('#domain-input'),$('#lookup-error'),'');
  window.scrollTo({top:0,behavior:'auto'});
  $('#domain-input').focus({preventScroll:true});
  commandPalette?.refresh();
}

async function runLookup(event) {
  event.preventDefault();
  const form = $('#lookup-form');
  const input = $('#domain-input');
  // Disabled controls enforce the same single-request policy for keyboard and
  // programmatic submit events. Invalid input never enters the motion lifecycle.
  if (form.getAttribute('aria-busy') === 'true') return;
  const validated = validateDomain(input.value);
  if (!validated.valid) { setError(input,$('#lookup-error'),validated.error); input.focus(); return; }
  const type = new FormData(form).get('record_type') || (api.mode==='live'?'A':'ALL');
  input.value = validated.domain;
  setError(input,$('#lookup-error'),'');
  const controller = request('lookup');
  if (!lookupMotion.begin(controller,{isDemo:api.mode === 'demo'})) return;
  announce(api.mode === 'demo' ? 'Loading the sample response.' : 'Requesting DNS records.');
  try {
    const result = await api.lookup(validated.domain,type,{signal:controller.signal});
    if (!lookupMotion.owns(controller)) return;
    const failed = ['nxdomain','timeout','error'].includes(result.status);
    lookupMotion.settle(controller,failed ? 'failed' : 'response');
    state.lookup = result;
    state.recordFilter = 'ALL';
    state.resultTab = 'records';
    renderLookup({lookupResponse:true,failed});
    announce(`${result.isDemo ? 'Demonstration response. ' : ''}${statusNames[result.status]}. ${result.records.length} records returned for ${result.domain}.`);
    window.scrollTo({top:0,behavior:'auto'});
    focusHeading('lookup');
  } catch (error) {
    if (!lookupMotion.owns(controller) || error.code === 'aborted') return;
    lookupMotion.settle(controller,'failed');
    setError(input,$('#lookup-error'),errorMessage(error));
    announce('The lookup could not be completed.');
    // The disabled submit button may have lost focus during the request.
    // Restore the input only if focus did not move to another control.
    if (document.activeElement === document.body || form.contains(document.activeElement)) input.focus({preventScroll:true});
  } finally {
    lookupMotion.settle(controller);
  }
}

function renderLookup({lookupResponse=false, failed=false}={}) {
  const data = state.lookup;
  if (!data) return;
  constellation?.destroy(); constellation = null;
  const count = number(data.reportedRecordCount ?? (Array.isArray(data.records) ? data.records.length : null));
  const stamp = time(data.queriedAt);
  const aggregate = data.aggregation;
  const timing = aggregate ? data.elapsedMs : data.durationMs;
  $('#domain-input').value = data.domain;
  $('#lookup-home').hidden = true;
  $('#lookup-results').hidden = false;
  $('#lookup-results').innerHTML = `
    <div class="results-topline"><p class="eyebrow">LOOKUP / THE RESPONSE</p>${aggregate ? '<span class="data-source-tag is-live">LIVE API LOOKUP</span>' : source(data.isDemo)}</div>
    <div class="results-heading"><div><h1 class="result-domain">${escape(data.domain)}</h1><div class="result-subtitle">${status(data.status)}<span>${escape(aggregate ? 'Seven independent queries' : stamp.full)}${data.queriedAt?' · local time':''}</span></div></div><div class="results-actions"><button type="button" class="button button-secondary" data-action="compare-domain">${icon('network')}Compare resolvers</button><button type="button" class="button button-primary" data-action="new-lookup">${icon('plus')}New lookup</button></div></div>
    <div class="query-metrics" aria-label="Query details">
      <div class="metric"><span class="metric-label">${aggregate ? 'OVERALL ELAPSED TIME' : 'RESPONSE TIME'}</span><div class="metric-value">${number(timing)}${timing == null ? '' : '<small>ms</small>'}</div>${aggregate ? '<span class="metric-meta">Measured in browser</span>' : timing == null ? '<span class="metric-meta">Not reported</span>' : ''}</div>
      <div class="metric"><span class="metric-label">RECORDS RETURNED</span><div class="metric-value">${count}</div></div>
      <div class="metric"><span class="metric-label">DNS RESOLVER</span><div class="metric-value metric-text">${escape(data.resolver.name)}</div><span class="metric-meta">${escape(aggregate ? 'See individual outcomes' : data.resolver.address || 'Address not reported')}</span>${data.resolver.nameservers?.length?`<span class="metric-meta">Configured: ${escape(data.resolver.nameservers.join(', '))}</span>`:''}</div>
      <div class="metric"><span class="metric-label">QUERY SCOPE</span><div class="metric-value metric-text">${data.recordType === 'ALL' ? 'All record types' : escape(data.recordType)}</div><span class="metric-meta">${data.isDemo ? 'Illustrative sample' : aggregate ? '7 individual API requests' : 'Reported by API'}</span></div>
    </div>
    ${data.isDemo ? `<p class="info-note">${icon('info')}<span>These are illustrative records, timings, and resolver details. No live DNS request was sent for ${escape(data.domain)}.</span></p>` : ''}
    ${data.error?.code ? `<p class="info-note">${icon('info')}<span>${escape(data.error.code)}${data.httpStatus!=null?' · HTTP '+number(data.httpStatus):''} — ${escape(data.error.message||data.message||'Error details not reported.')}</span></p>` : ''}
    ${aggregate ? aggregateSummary(data) : ''}
    <div class="results-tabs" role="tablist" aria-label="Lookup views"><button type="button" id="records-tab" role="tab" aria-selected="${state.resultTab === 'records'}" aria-controls="records-panel" tabindex="${state.resultTab === 'records' ? '0' : '-1'}" data-result-tab="records">Resource records</button><button type="button" id="analysis-tab" role="tab" aria-selected="${state.resultTab === 'analysis'}" aria-controls="analysis-panel" tabindex="${state.resultTab === 'analysis' ? '0' : '-1'}" data-result-tab="analysis">DNS analysis</button><button type="button" id="constellation-tab" role="tab" aria-selected="${state.resultTab === 'constellation'}" aria-controls="constellation-panel" tabindex="${state.resultTab === 'constellation' ? '0' : '-1'}" data-result-tab="constellation">DNS constellation</button></div>
    <section id="records-panel" role="tabpanel" tabindex="0" aria-labelledby="records-tab" ${state.resultTab === 'records' ? '' : 'hidden'}></section>
    <section id="analysis-panel" role="tabpanel" tabindex="0" aria-labelledby="analysis-tab" ${state.resultTab === 'analysis' ? '' : 'hidden'}></section>
    <section id="constellation-panel" role="tabpanel" tabindex="0" aria-labelledby="constellation-tab" ${state.resultTab === 'constellation' ? '' : 'hidden'}></section>`;
  renderRecords(false);
  renderAnalysis();
  motion.viewChanged($('#lookup-results'),{lookupResponse, immediate:failed});
  commandPalette?.refresh();
}

/** Per-type API outcomes are the source of provenance; the aggregate has no history ID. */
function aggregateSummary(data) {
  const aggregate = data.aggregation;
  return `<section class="aggregate-summary" aria-labelledby="aggregate-title">
    <div class="aggregate-heading"><h2 id="aggregate-title">Individual query outcomes</h2><p>${aggregate.successful} with records · ${aggregate.empty} empty · ${aggregate.failed} failed or incomplete</p></div>
    <p class="info-note">${icon('info')}<span>Seven separate DNS API requests, one request at a time. Overall elapsed time includes waiting and processing; timings below are individual API-reported DNS durations. Each completed API request may save its own history entry. No combined history ID exists.</span></p>
    <div class="aggregate-outcomes">${aggregate.outcomes.map(entry => {
      const result = entry.result, failure = entry.requestError;
      const error = failure ?? result?.error;
      const httpStatus = failure?.httpStatus ?? result?.httpStatus;
      const resolver = result?.resolver;
      return `<details class="aggregate-outcome"><summary><code>${escape(entry.type)}</code>${status(entry.status)}<span>${result ? `${number(result.records.length)} records` : 'No API result'}</span><span class="mono">${escape(duration(result?.durationMs))}</span></summary><div class="aggregate-detail"><dl><div><dt>Resolver</dt><dd>${escape(resolver?.name ?? 'Not reported')}${resolver?.address ? ` · ${escape(resolver.address)}` : ''}</dd></div><div><dt>Resolver source</dt><dd>${escape(resolver?.source ?? 'Not reported')}</dd></div><div><dt>Nameservers</dt><dd>${escape(resolver?.nameservers?.join(', ') || 'Not reported')}</dd></div><div><dt>History ID</dt><dd>${escape(result?.historyId ?? 'Not reported')}</dd></div><div><dt>HTTP status</dt><dd>${escape(httpStatus ?? 'Not reported')}</dd></div></dl>${error ? `<p class="aggregate-error"><strong>${failure ? 'API request failure' : 'DNS outcome'} · ${escape(error.code ?? 'Not reported')}</strong> — ${escape(error.message ?? result?.message ?? 'No message reported.')}</p>` : ''}${result?.analysis ? `<details class="aggregate-analysis"><summary>Returned analysis metadata</summary><pre>${escape(JSON.stringify(result.analysis,null,2))}</pre></details>` : ''}</div></details>`;
    }).join('')}</div>
  </section>`;
}

function soaDetails(record) {
  const soa = record.type==='SOA' ? (record.soa ?? parseSOA(record.value)) : null;
  if (!soa) return '';
  return [['Primary nameserver',soa.primary],['Responsible mailbox (DNS name)',soa.contact],['Serial',soa.serial],['Refresh (s)',soa.refresh],['Retry (s)',soa.retry],['Expire (s)',soa.expire],['Minimum (s)',soa.minimum]].map(([label,value])=>`<div><dt>${label}</dt><dd><code>${escape(value)}</code></dd></div>`).join('');
}
function renderRecords(animate=true) {
  const data = state.lookup;
  const records = data.records.map((record,index) => ({...record,index})).filter(record => state.recordFilter === 'ALL' || record.type === state.recordFilter);
  const filters = ['ALL',...RECORD_TYPES].map(type => {
    const count = type === 'ALL' ? data.records.length : data.records.filter(record => record.type === type).length;
    return `<button type="button" class="filter-button" aria-pressed="${state.recordFilter === type}" data-record-filter="${type}">${type === 'ALL' ? 'All records' : type}<span class="filter-count">${count}</span></button>`;
  }).join('');
  let content;
  if (records.length) {
    content = `<table class="data-table records-table"><caption class="sr-only">DNS records for ${escape(data.domain)}${data.isDemo ? ', demonstration data' : ''}</caption><thead><tr><th scope="col">Type</th><th scope="col">Value / answer</th><th scope="col">TTL</th><th scope="col"><span class="sr-only">Record actions</span></th></tr></thead><tbody>${records.map((record,i) => `
      <tr class="reveal-row" style="--row:${Math.min(i,8)}"><td><span class="type-label">${record.type}</span></td><td><code class="record-value">${record.priority == null ? '' : `<span class="record-priority" title="MX priority">${escape(record.priority)} </span>`}${escape(record.value)}</code></td><td><span class="ttl-value">${ttl(record.ttl)}</span></td><td><div class="row-actions"><button type="button" class="icon-button" data-copy-record="${record.index}" aria-label="Copy ${record.type} record ${i+1} value">${icon('copy')}</button><button type="button" class="icon-button" data-expand-record="${record.index}" aria-expanded="false" aria-controls="record-detail-${record.index}" aria-label="Show details for ${record.type} record ${i+1}">${icon('chevron')}</button></div></td></tr>
      <tr class="record-detail-row" id="record-detail-${record.index}" hidden><td colspan="4"><dl class="record-detail"><div><dt>Owner name</dt><dd><code>${escape(record.name ?? 'Not reported')}</code></dd></div><div><dt>Record type</dt><dd><code>${record.type}</code></dd></div><div class="detail-full"><dt>Complete value</dt><dd><code>${escape(recordRdata(record))}</code></dd></div>${soaDetails(record)}${record.priority == null ? '' : `<div><dt>Mail priority</dt><dd>${number(record.priority)} · Lower values are preferred.</dd></div>`}<div><dt>Time to live</dt><dd>${ttl(record.ttl)}</dd></div><div class="detail-full"><dt>Caching context</dt><dd class="detail-explanation">${record.ttl == null ? 'The response did not include a TTL for this record.' : record.ttl === 0 ? 'A zero TTL means this response should not be retained for later queries.' : `The returned TTL permits caching for up to ${number(record.ttl)} seconds from this response. A recursive resolver may report the remaining lifetime of a cached answer.`}</dd></div></dl></td></tr>`).join('')}</tbody></table>`;
  } else {
    const selectedStatus = state.recordFilter === 'ALL' ? data.status : data.recordStatus[state.recordFilter]?.status || 'unknown';
    const failed = ['timeout','error','nxdomain'].includes(selectedStatus);
    const selectedMessage = state.recordFilter === 'ALL' ? data.message : data.recordStatus[state.recordFilter]?.message || (data.recordType === 'ALL' ? '' : data.message);
    const transportFailure = data.aggregation && (state.recordFilter === 'ALL' ? data.aggregation.outcomes.some(entry=>entry.requestError) : data.aggregation.outcomes.find(entry=>entry.type===state.recordFilter)?.requestError);
    const emptyMessages = {
      no_records: ['No records returned.',`The query completed, but no ${state.recordFilter === 'ALL' ? data.recordType === 'ALL' ? 'requested' : data.recordType : state.recordFilter} records were returned. An empty answer is different from a failed query.`],
      not_queried:['This record type was not queried.','Start a new lookup with this record type or select All.'],
      unknown:['This record type was not reported.','The response did not provide enough information to determine whether this record type is available.'],
      nxdomain:['This domain was not found.',selectedMessage || 'The resolver reported NXDOMAIN. Check the domain spelling and try again.'],
      timeout:[transportFailure ? 'The API request timed out.' : 'The resolver timed out.',selectedMessage || 'The resolver did not complete this query in time. You can try the lookup again.'],
      error:['The query could not be completed.',selectedMessage || 'The resolver returned a query failure. This does not mean that records are absent.'],
      partial:['No records in this view.', 'Some record queries were incomplete. Review the availability summary for the returned states.'],
      success:['No matching records.', 'No records match the selected filter.'],
    };
    const [title,description] = emptyMessages[selectedStatus] || emptyMessages.unknown;
    content = emptyMarkup(title,description,{failure:failed,glyph:failed ? 'alert' : 'search'});
  }
  $('#records-panel').innerHTML = `<div class="table-toolbar"><h2>Resource records</h2><button type="button" class="text-button" data-action="copy-all" ${data.records.length ? '' : 'disabled'}>${icon('copy')}Copy all records</button></div><div class="record-filter-group" role="group" aria-label="Filter displayed records">${filters}</div>${content}<div class="records-summary" aria-label="Record availability">${RECORD_TYPES.map(type => `<span><code>${type}</code>${status(data.recordStatus[type]?.status || 'unknown')}</span>`).join('')}</div><p class="info-note">${icon('info')}<span>TTL is shown in seconds. Expand a record for its complete value and caching context.</span></p>`;
  if (animate) motion.refresh($('#records-panel'));
}

function renderAnalysis() {
  const data = state.lookup;
  const returnedTTL = data.records.filter(record => record.ttl != null);
  const analysis = data.analysis;
  const timing = data.aggregation ? data.elapsedMs : data.durationMs;
  const backendNotes = analysis ? `<section class="analysis-section backend-analysis"><h2>Resolver analysis.</h2><p>Reported by the API; not a measurement of the entire DNS network.</p>${analysis.summary?`<p>${escape(analysis.summary)}</p>`:''}${analysis.ttl_category||analysis.latency_category?`<p class="analysis-footnote">TTL category: ${escape(analysis.ttl_category||'Not reported')} · Latency category: ${escape(analysis.latency_category||'Not reported')}</p>`:''}${Array.isArray(analysis.notes)&&analysis.notes.length?`<ul>${analysis.notes.map(note=>`<li>${escape(note)}</li>`).join('')}</ul>`:''}</section>`:'';
  const chartGroups = RECORD_TYPES.map(type => ({type,values:returnedTTL.filter(record => record.type === type).map(record => record.ttl)})).filter(group => group.values.length);
  const maxTTL = Math.max(0,...returnedTTL.map(record => record.ttl));
  const minTTL = returnedTTL.length ? Math.min(...returnedTTL.map(record => record.ttl)) : null;
  $('#analysis-panel').innerHTML = `<div class="analysis-grid"><section class="analysis-section"><h2>Record availability.</h2><p>What the response tells us, record by record. Missing data and unsuccessful queries are shown separately.</p><div>${RECORD_TYPES.map(type => `<div class="availability-row"><code>${type}</code><div class="availability-right"><span class="availability-count">${number(data.records.filter(record => record.type === type).length)}</span>${status(data.recordStatus[type]?.status || 'unknown')}</div></div>`).join('')}</div></section><section class="analysis-section"><h2>Time to live.</h2><p>Cache lifetimes reported in this response. Each bar shows the longest returned TTL for that record type.</p>${chartGroups.length ? `<div class="ttl-chart" role="img" aria-label="Returned TTL ranges by record type. ${escape(chartGroups.map(group => `${group.type}: ${Math.min(...group.values)} to ${Math.max(...group.values)} seconds`).join('; '))}">${chartGroups.map(group => {
    const min = Math.min(...group.values), max = Math.max(...group.values);
    return `<div class="ttl-chart-row"><code>${group.type}</code><div class="chart-track" aria-hidden="true"><div class="chart-fill" style="--bar:${maxTTL ? max/maxTTL*100 : 0}%"></div></div><span class="ttl-chart-value">${min === max ? number(max) : `${number(min)}–${number(max)}`} s</span></div>`;
  }).join('')}</div><p class="analysis-footnote">Returned range: <strong>${number(minTTL)}–${number(maxTTL)} seconds.</strong> ${returnedTTL.length} of ${data.records.length} records included a TTL. A shorter TTL allows caches to expire sooner; it does not indicate a configuration problem.</p>` : '<div class="empty-state"><h2>No TTL data.</h2><p>TTL analysis becomes available when a response includes records with TTL values.</p></div>'}</section></div><div class="performance-note"><section><h2>The query, in context.</h2><span class="performance-number">${number(timing)}${timing == null ? '' : '<small>ms</small>'}</span><p>${data.aggregation ? `Overall browser elapsed time for seven individual requests: ${duration(timing)}. Includes queuing, HTTP and processing; it is not the sum of resolver times. See individual outcomes above.` : data.durationMs == null ? 'The API did not include a response duration.' : `${data.isDemo ? 'This sample response includes' : 'The API reported'} a query duration of ${duration(data.durationMs)}. A single measurement describes this query; it is not a measure of overall DNS reliability.`}</p></section><section><h2>Why caching matters.</h2><p>Resolvers can reuse answers until their cache lifetime expires. A cached response can avoid upstream queries, so query time varies with the resolver, network conditions, and cache state. Returned TTLs may represent remaining cache time.</p><p style="margin-top:14px">DNS Atlas displays returned records and timing metadata. It does not infer DNS health, cache hits, or the path taken by this query.</p><p style="margin-top:14px"><a class="analysis-source-link" href="https://www.rfc-editor.org/rfc/rfc1035.html#section-3.2.1" target="_blank" rel="noopener noreferrer">TTL definition · RFC 1035</a></p></section></div>${backendNotes}`;
}

function selectResultTab(tab, focus=false) {
  if (!resultTabs.includes(tab)) return;
  state.resultTab = tab;
  $$('[data-result-tab]').forEach(button => {
    const selected = button.dataset.resultTab === tab;
    button.setAttribute('aria-selected',String(selected));
    button.tabIndex = selected ? 0 : -1;
    if (selected && focus) button.focus();
  });
  $('#records-panel').hidden = tab !== 'records';
  $('#analysis-panel').hidden = tab !== 'analysis';
  $('#constellation-panel').hidden = tab !== 'constellation';
  if (tab === 'constellation' && !constellation && state.lookup) {
    constellation = initConstellation($('#constellation-panel'), state.lookup, {onTable:()=>selectResultTab('records',true)});
  }
  constellation?.setVisible(tab === 'constellation' && state.view === 'lookup');
  motion.refresh($(`#${tab}-panel`));
}

async function runCompare(event) {
  event.preventDefault();
  const form = $('#compare-form'), input = $('#compare-domain');
  const validated = validateDomain(input.value);
  if (!validated.valid) {setError(input,$('#compare-error'),validated.error);input.focus();return;}
  input.value = validated.domain;
  const type = $('#compare-type').value;
  setError(input,$('#compare-error'),'');
  const controller = request('compare');
  setBusy(form,true,'Comparing…');
  $('#compare-content').innerHTML = loadingMarkup('Waiting for resolver responses…');
  announce('Requesting the resolver comparison.');
  try {
    const result = await api.compare(validated.domain,type,{signal:controller.signal});
    if (controller.signal.aborted) return;
    state.comparison = result;
    renderComparison();
    announce(`${result.isDemo ? 'Demonstration comparison. ' : ''}${result.results.length} resolver responses received for ${result.domain}.`);
  } catch (error) {
    if (controller.signal.aborted || error.code === 'aborted') {if (state.controllers.get('compare') === controller) $('#compare-content').innerHTML = comparisonInitial;return;}
    $('#compare-content').innerHTML = emptyMarkup('The comparison is unavailable.',errorMessage(error),{failure:true,glyph:'alert',action:'<button type="button" class="button button-secondary" data-action="retry-compare">Try again</button>'});
    announce('The resolver comparison could not be completed.');
  } finally {
    if (state.controllers.get('compare') === controller) setBusy(form,false,'Compare resolvers');
  }
}

// Identifiers are visual navigation aids; ranking always uses returned timings.
function resolverSymbol(result) {
  const identity = `${result.name} ${result.address}`.toLowerCase();
  if (identity.includes('cloudflare') || result.address === '1.1.1.1') return `<span class="resolver-symbol" aria-hidden="true">${icon('cloud')}</span>`;
  if (identity.includes('quad9') || result.address === '9.9.9.9') return '<span class="resolver-symbol quad9" aria-hidden="true">Q9</span>';
  if (identity.includes('google') || result.address === '8.8.8.8') return '<span class="resolver-symbol" aria-hidden="true">G</span>';
  return `<span class="resolver-symbol" aria-hidden="true">${icon('globe')}</span>`;
}

function renderComparison() {
  const data = state.comparison;
  if (!data.results.length) {
    $('#compare-content').innerHTML = emptyMarkup('No resolver responses.', 'The API returned an empty comparison. There is no response time or record data to compare.');
    return;
  }
  const successful = data.results.filter(isSuccessful);
  const timed = successful.filter(result => result.durationMs != null);
  const fastestTime = timed.length ? Math.min(...timed.map(result => result.durationMs)) : null;
  const fastest = timed.filter(result => result.durationMs === fastestTime);
  const maxDuration = Math.max(0,...data.results.filter(result => result.durationMs != null).map(result => result.durationMs));
  const signatures = successful.map(result => JSON.stringify([...new Set(result.records.map(recordSignature))].sort()));
  const sameAnswers = signatures.length >= 2 && signatures.every(signature => signature === signatures[0]);
  const hasDifferences = signatures.length >= 2 && !sameAnswers;
  const summary = data.summary && typeof data.summary.consistent_answers==='boolean'
    ? data.summary.consistent_answers
      ? 'The API reports consistent answer values across all successful resolvers.'
      : successful.length < data.results.length
        ? `Consistency not confirmed by the API: ${successful.length} of ${data.results.length} resolvers succeeded. A failed resolver is not an empty successful response.`
        : 'The API reports inconsistent answer values across the resolvers.'
    : successful.length < 2 ? 'At least two successful responses are needed to compare answer sets.' : sameAnswers ? `The ${successful.length} successful resolvers returned matching answer sets. TTLs and response times may still differ.` : 'The successful resolvers returned different answer sets. Compare their values below; a difference alone does not identify a fault.';
  const types = RECORD_TYPES.filter(type => data.results.some(result => result.records.some(record => record.type === type)));
  const fastestLabel = fastest.length > 1 ? 'TIED FASTEST' : 'FASTEST';
  $('#compare-content').innerHTML = `<div class="comparison-head"><div><h2>${escape(data.domain)}</h2><p>${escape(data.recordType === 'ALL' ? 'All record types' : `${data.recordType} records`)} · ${escape(time(data.queriedAt).full)}</p></div>${source(data.isDemo)}</div><div class="comparison-rows" role="list" aria-label="Resolver response times">${data.results.map(result => {
    const winner = fastest.includes(result);
    return `<article class="comparison-row${winner ? ' is-fastest' : ''}" role="listitem"><div class="resolver-identity">${resolverSymbol(result)}<div><h3 class="resolver-name">${escape(result.name)}</h3><p class="resolver-address">${escape(result.address || 'Address not reported')}</p></div></div><div class="comparison-chart"><div class="comparison-value"><span class="duration-text">${number(result.durationMs)}${result.durationMs == null ? '' : '<small>ms</small>'}</span>${winner ? `<span class="fastest-label">${fastestLabel}${data.isDemo ? ' IN SAMPLE' : ' THIS QUERY'}</span>` : ''}</div><div class="chart-track" role="img" aria-label="${escape(result.name)}: ${escape(duration(result.durationMs))}, ${escape(statusNames[result.status])}"><div class="chart-fill" style="--bar:${maxDuration && result.durationMs != null ? result.durationMs/maxDuration*100 : 0}%"></div></div></div><div class="comparison-meta">${status(result.status)}<p>${isSuccessful(result) || result.records.length ? `${number(result.records.length)} records returned` : result.status==='no_records'?'No answer (DNS outcome)':'No usable response'}</p>${result.message && !isSuccessful(result) ? `<p>${result.error?.code?escape(result.error.code)+' · ':''}${escape(result.message)}</p>` : ''}</div></article>`;
  }).join('')}</div><div class="comparison-summary">${icon(data.summary?.consistent_answers===false || hasDifferences || successful.length < 2 ? 'info' : 'check')}<span>${escape(summary)}</span></div><div class="difference-header"><h3>Answers, side by side.</h3><span>Answer values compared; TTL differences shown separately.</span></div>${types.length ? `<table class="data-table difference-table"><caption class="sr-only">Resolver answer differences for ${escape(data.domain)}</caption><thead><tr><th scope="col">Type</th>${data.results.map(result=>`<th scope="col">${escape(result.name)}</th>`).join('')}</tr></thead><tbody>${types.map(type=>`<tr><td><span class="type-label">${type}</span></td>${data.results.map(result=>{
    const records = result.records.filter(record=>record.type===type);
    return `<td><span class="difference-cell-label">${escape(result.name)}</span><div>${records.length ? records.map(record=>`<span class="difference-value">${escape(recordRdata(record))}<span class="metric-meta">TTL ${ttl(record.ttl)}</span></span>`).join('') : `<span class="difference-empty">${isSuccessful(result) ? 'No records' : escape(statusNames[result.status])}</span>`}</div></td>`;
  }).join('')}</tr>`).join('')}</tbody></table>` : emptyMarkup('No answer values to compare.','Review the resolver status above. A successful empty response is different from a failed query.')}<p class="comparison-notes">${data.isDemo ? 'All resolver answers and timings above are illustrative samples. ' : ''}The fastest label uses only successful responses with a reported duration from this comparison. Lower bars mean shorter response times. ${fastest.length ? '' : 'No successful timing was reported, so no fastest resolver is identified. '}Measurements describe a single query and are not an overall resolver ranking.</p>`;
  motion.refresh($('#compare-content'));
}

async function loadHistory() {
  const controller = request('history');
  state.history = [];
  state.historyStatus = 'loading';
  $('#history-content').innerHTML = loadingMarkup(api.mode === 'demo' ? 'Opening the sample history…' : 'Retrieving history from the API…');
  try {
    const entries = await api.history({signal:controller.signal});
    if (controller.signal.aborted) return;
    state.history = entries;
    state.historyStatus = 'success';
    renderHistory();
  } catch (error) {
    if (controller.signal.aborted || error.code === 'aborted') return;
    state.historyStatus = 'error';
    $('#history-content').innerHTML = emptyMarkup('History is unavailable.',errorMessage(error),{failure:true,glyph:'clock',action:'<button type="button" class="button button-secondary" data-action="retry-history">Try again</button>'});
  }
}
function renderHistory() {
  if (state.historyStatus !== 'success') return;
  const query = $('#history-search').value.trim().toLowerCase(), filter = $('#history-status').value;
  const entries = state.history.map((entry,index)=>({...entry,index})).filter(entry=>(!query || entry.domain.toLowerCase().includes(query)) && (filter === 'all' || entry.status === filter));
  if (!entries.length) {
    const filtered = query || filter !== 'all';
    $('#history-content').innerHTML = emptyMarkup(filtered ? 'No matching lookups.' : 'Your next discovery starts here.',filtered ? 'Try a different domain or status, or clear the filters to see the complete history.' : api.mode === 'demo' ? 'Run a demonstration lookup to add a response to this session.' : 'Your API has not returned any saved lookups yet. Run a query to get started.',{glyph:'clock',action:`<button type="button" class="button button-secondary" data-action="${filtered ? 'clear-history-filters' : 'new-lookup'}">${filtered ? 'Clear filters' : 'Start a lookup'}</button>`});
    return;
  }
  $('#history-content').innerHTML = `<table class="data-table history-table"><caption class="sr-only">${api.mode === 'demo' ? 'Demonstration ' : ''}lookup history, dates shown in your local time</caption><thead><tr><th scope="col">Domain / scope</th><th scope="col">Date & local time</th><th scope="col">Query status</th><th scope="col">Records</th><th scope="col"><span class="sr-only">Open response</span></th></tr></thead><tbody>${entries.map(entry=>{
    const stamp = time(entry.queriedAt);
    return `<tr class="reveal-row"><td><span class="history-domain">${escape(entry.domain)}</span><span class="history-type">${entry.recordType === 'ALL' ? 'All records' : escape(entry.recordType)}</span></td><td><time class="history-date" ${entry.queriedAt ? `datetime="${escape(entry.queriedAt)}"` : ''}>${escape(stamp.date)}<small>${escape(stamp.clock)}</small></time></td><td>${status(entry.status)}</td><td><span class="history-count">${number(entry.recordCount)}</span></td><td><button type="button" class="text-button" data-history-index="${entry.index}" aria-label="View saved response for ${escape(entry.domain)} from ${escape(stamp.full)}">View response</button></td></tr>`;
  }).join('')}</tbody></table><p class="history-total">${number(entries.length)} ${entries.length === 1 ? 'LOOKUP' : 'LOOKUPS'}${query || filter !== 'all' ? ` OF ${number(state.history.length)}` : ''} · ${api.mode === 'demo' ? 'SAMPLE DATA & SESSION MEMORY' : 'RETRIEVED FROM THE API'}</p><p id="history-detail-error" class="history-inline-error" role="alert" hidden></p>`;
  motion.refresh($('#history-content'));
}
async function openHistory(index, button) {
  const entry = state.history[index];
  if (!entry) return;
  const controller = request('history-detail');
  button.disabled = true;
  button.textContent = 'Retrieving…';
  const errorTarget = $('#history-detail-error');
  if (errorTarget) errorTarget.hidden = true;
  try {
    const result = await api.historyDetail(entry.id,{signal:controller.signal});
    if (controller.signal.aborted) return;
    state.lookup = result;state.resultTab = 'records';state.recordFilter = 'ALL';
    renderLookup();
    showView('lookup',{updateHash:true,focus:true});
    announce(`Retrieved the saved response for ${result.domain}.`);
  } catch (error) {
    if (controller.signal.aborted || error.code === 'aborted') return;
    if (errorTarget) {errorTarget.textContent=errorMessage(error);errorTarget.hidden=false;}
    else toast(errorMessage(error));
  } finally {button.disabled=false;button.textContent='View response';}
}

async function copyText(text, trigger) {
  try {
    if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(text);
    else {
      const field = document.createElement('textarea');
      field.value=text;field.style.cssText='position:fixed;left:-9999px;top:0;opacity:0';field.setAttribute('aria-hidden','true');
      const focused = document.activeElement;
      document.body.appendChild(field);field.select();
      const copied = document.execCommand('copy');field.remove();focused?.focus({preventScroll:true});
      if (!copied) throw new Error('Clipboard unavailable');
    }
    if (trigger) motion.acknowledgeCopy(trigger);
    toast('Copied to clipboard.');
  } catch {toast('Clipboard access is unavailable. Select the record value and copy it manually.');}
}
function updateEnvironment() {
  const live = api.mode === 'live';
  document.body.classList.toggle('live-mode',live);
  $('#environment-label').textContent = live ? 'Live API mode' : 'Demo mode';
  syncModeControls({reset:true});
  $$('[data-mode-note]').forEach(node=>{node.textContent=live ? (node.closest('#compare-view') ? 'Live API · Resolver comparison supports one record type at a time.' : 'Live API · All runs seven queries, one request at a time. Separate history entries may be saved.') : 'Demonstration data. No live DNS queries.';});
  $('#history-mode-note span:last-child').textContent = live ? 'History is retrieved from the Flask API. List status and record counts are not reported; open a saved response for details. Status filters match reported statuses only. ALL lookups may create separate entries for each type. Dates use your local time.' : 'Sample history and this session’s demo lookups. Not a saved database.';
  $('.sample-links').hidden = live;
  commandPalette?.refresh();
  $('#api-endpoint').textContent = window.DNS_ATLAS_CONFIG?.apiBaseUrl ? `${window.DNS_ATLAS_CONFIG.apiBaseUrl.replace(/\/+$/,'')}/api` : 'Same origin · /api';
}
function openEnvironment() {
  $(`input[name="environment"][value="${api.mode}"]`).checked = true;
  $('#connection-status').textContent = '';
  $('#environment-dialog').showModal();
}
function closeEnvironment() {$('#environment-dialog').close();$('#environment-button').focus();}
async function testConnection() {
  const button=$('#test-connection'), output=$('#connection-status');
  const controller=request('health');
  button.disabled=true;button.textContent='Checking…';output.textContent='Checking the configured API health endpoint…';
  // Connection testing is an explicit live request; restore the selected environment immediately.
  const previous=api.mode;
  let pending;
  try {api.setMode('live');pending=api.health({signal:controller.signal});}
  finally {api.setMode(previous);}
  try {
    const result=await pending;
    if(controller.signal.aborted)return;
    output.textContent = result.status === 'ok' || result.status === 'healthy' || result.status === 'success' || result.healthy === true ? 'The API health endpoint is reachable. Lookup availability depends on the backend service.' : `The API responded: ${result.message || result.status || 'health information received'}.`;
  } catch(error) {if(!controller.signal.aborted)output.textContent=errorMessage(error);}
  finally {if(state.controllers.get('health')===controller){button.disabled=false;button.textContent='Test connection';}}
}

// Event delegation keeps transient record rows and retrieved history lightweight.
document.addEventListener('click',event=>{
  const target=event.target.closest('button,a');
  if(!target)return;
  if(target.matches('.skip-link')){event.preventDefault();$('#main-content').focus();return;}
  if(target.matches('[data-nav]')){event.preventDefault();showView(target.dataset.nav,{updateHash:true,focus:true});return;}
  if(target.matches('.brand')){event.preventDefault();newLookup();return;}
  if(target.dataset.example && api.mode==='demo'){$('#domain-input').value=target.dataset.example;$('#lookup-form').requestSubmit();return;}
  if(target.dataset.recordFilter){const selected=target.dataset.recordFilter;state.recordFilter=selected;renderRecords();$(`[data-record-filter="${selected}"]`)?.focus({preventScroll:true});return;}
  if(target.dataset.resultTab){selectResultTab(target.dataset.resultTab);return;}
  if(target.dataset.copyRecord!=null){const record=state.lookup?.records[Number(target.dataset.copyRecord)];if(record)copyText(recordRdata(record),target);return;}
  if(target.dataset.expandRecord!=null){const row=$(`#record-detail-${target.dataset.expandRecord}`);motion.toggleDisclosure(row,target);return;}
  if(target.dataset.historyIndex!=null){openHistory(Number(target.dataset.historyIndex),target);return;}
  switch(target.dataset.action){
    case 'new-lookup':newLookup();break;
    case 'compare-domain':{const chooseType=api.mode==='live'&&state.lookup.recordType==='ALL';$('#compare-domain').value=state.lookup.domain;$('#compare-type').value=chooseType?'A':state.lookup.recordType;showView('compare',{updateHash:true,focus:true});if(chooseType)$('#compare-type').focus();else $('#compare-form').requestSubmit();break;}
    case 'copy-all':copyText(state.lookup.records.map(record=>`${record.name ?? 'Not reported'}\t${record.type}\t${recordRdata(record)}\tTTL=${record.ttl==null?'not reported':record.ttl}`).join('\n'),target);break;
    case 'retry-compare':$('#compare-form').requestSubmit();break;
    case 'retry-history':loadHistory();break;
    case 'clear-history-filters':$('#history-search').value='';$('#history-status').value='all';renderHistory();$('#history-search').focus();break;
  }
});
document.addEventListener('keydown',event=>{
  if(event.target.matches('[data-result-tab]')&&['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){
    event.preventDefault();
    const index = resultTabs.indexOf(event.target.dataset.resultTab);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? resultTabs.length-1 : (index+(event.key==='ArrowRight'?1:-1)+resultTabs.length)%resultTabs.length;
    selectResultTab(resultTabs[next],true);
  }
});
$('#lookup-form').addEventListener('submit',runLookup);
$('#compare-form').addEventListener('submit',runCompare);
$('#domain-input').addEventListener('input',()=>setError($('#domain-input'),$('#lookup-error'),''));
$('#compare-domain').addEventListener('input',()=>setError($('#compare-domain'),$('#compare-error'),''));
$('#history-search').addEventListener('input',renderHistory);
$('#history-status').addEventListener('change',renderHistory);
$('#history-refresh').addEventListener('click',loadHistory);
$('#environment-button').addEventListener('click',openEnvironment);
$('#close-environment').addEventListener('click',closeEnvironment);
$('#cancel-environment').addEventListener('click',closeEnvironment);
$('#test-connection').addEventListener('click',testConnection);
$('#environment-dialog').addEventListener('click',event=>{if(event.target===$('#environment-dialog')){const rect=event.target.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)closeEnvironment();}});
$('#environment-dialog').addEventListener('close',()=>state.controllers.get('health')?.abort());
$('#environment-form').addEventListener('submit',event=>{
  event.preventDefault();
  const mode=new FormData(event.currentTarget).get('environment');
  if(mode!==api.mode){
    state.controllers.forEach(controller=>controller.abort());
    constellation?.destroy(); constellation = null;
    api.setMode(mode);state.lookup=null;state.comparison=null;state.history=[];state.historyStatus='idle';
    $('#lookup-home').hidden=false;$('#lookup-results').hidden=true;
    $('#compare-content').innerHTML=comparisonInitial;
    $('#history-content').innerHTML='';
    setError($('#domain-input'),$('#lookup-error'),'');setError($('#compare-domain'),$('#compare-error'),'');
    updateEnvironment();
    if(state.view==='history')loadHistory();
    toast(mode==='demo'?'Demonstration mode. All responses are samples.':'Live API mode. Queries now use the configured service.');
  }
  closeEnvironment();
});
window.addEventListener('hashchange',()=>{if(location.hash==='#main-content')$('#main-content').focus();else showView(location.hash.slice(1),{focus:true});});
window.addEventListener('pagehide',()=>state.controllers.forEach(controller=>controller.abort()));

sphere = initSphere($('#network-sphere'),{toggleButton:$('#sphere-motion')});
initLearn($('#learn-view'));
initTTLLab($('#learn-view'));
// Commands are navigation only: reuse existing handlers and request ownership.
commandPalette = initCommandPalette({
  dialog:$('#command-dialog'), trigger:$('#command-trigger'),
  getContext:()=>{
    const hasResults = Boolean(state.lookup && !$('#lookup-results').hidden && ['success','partial','no_records'].includes(state.lookup.status));
    return {hasResults,hasRecords:hasResults && state.lookup.records.length>0,lookupPending:$('#lookup-form').getAttribute('aria-busy')==='true'};
  },
  execute:id=>{
    if(id==='new-lookup'){newLookup();return;}
    if(id==='focus-search'){
      if(!$('#lookup-results').hidden){newLookup();return;}
      showView('lookup',{updateHash:true});window.scrollTo({top:0,behavior:'auto'});$('#domain-input').focus({preventScroll:true});return;
    }
    if(id==='results'||id==='constellation'){
      showView('lookup',{updateHash:true,focus:true});selectResultTab(id==='results'?'records':'constellation',true);return;
    }
    if(id==='lab'){showView('learn',{updateHash:true,focus:true});$('.ttl-lab-jump').click();return;}
    if(['compare','history','learn'].includes(id))showView(id,{updateHash:true,focus:true});
  },
  fallbackFocus:()=>$('#command-trigger')
});
updateEnvironment();
showView(location.hash.slice(1) || 'lookup');
