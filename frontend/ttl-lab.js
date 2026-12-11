/** Educational UI only. Uses the Learn view; never imports the DNS API. */
import { createTTLModel, createLabTicker, MAX_TTL } from './ttl-model.js';

const descriptions = {
  empty: ['Cold cache', 'No cached answer yet. Send a simulated query to resolve and store an answer.'],
  valid: ['Cache valid', 'The answer can be reused until its original TTL expires. A cache hit does not renew this lifetime.'],
  expired: ['Cache expired', 'The answer can no longer be reused. The next query must obtain a fresh answer using the configured TTL.'],
  zero: ['TTL zero · not cached', 'A fresh answer was returned, but its TTL was zero. The next query must resolve again.'],
};
const glyph = (body) => `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const clientIcon = glyph('<rect x="4" y="5" width="24" height="17" rx="2"/><path d="M16 22v5m-6 0h12"/>');
const resolverIcon = glyph('<rect x="5" y="5" width="22" height="9" rx="2"/><rect x="5" y="18" width="22" height="9" rx="2"/><path d="M10 9.5h1m-1 13h1m5-13h6m-6 13h6"/>');
const upstreamIcon = glyph('<circle cx="16" cy="16" r="11"/><ellipse cx="16" cy="16" rx="5" ry="11"/><path d="M5 16h22M8 10h16M8 22h16"/>');
const arrows = '<svg viewBox="0 0 36 32" aria-hidden="true"><path d="M2 11H33l-4-4M34 21H3l4 4"/><path class="ttl-lab-flow-pulse" d="M2 11H33M34 21H3"/></svg>';
const clockIcon = '<svg class="ttl-lab-small-icon" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5"/><path d="M10 5.5v5l3 1.8"/></svg>';
const ticks = Array.from({length:60}, (_, index) => `<line x1="160" y1="17" x2="160" y2="${index % 5 === 0 ? 29 : 23}" transform="rotate(${index * 6} 160 160)" class="${index % 5 === 0 ? 'ttl-major-tick' : ''}"/>`).join('');
const formatTime = seconds => `${seconds.toFixed(1)} s`;
const integer = new Intl.NumberFormat(undefined, {maximumFractionDigits:0});
const remainingText = n => integer.format(Math.ceil(n));
const percentText = n => n === 0 ? '0%' : `${Math.max(.1, Math.round(n * 10) / 10)}%`;

export function initTTLLab(learnView) {
  if (!learnView) return { destroy() {} };
  const section = document.createElement('section');
  section.className = 'ttl-lab';
  section.id = 'atlas-lab';
  section.setAttribute('aria-labelledby', 'ttl-lab-title');
  section.innerHTML = `
    <header class="ttl-lab-header">
      <div><p class="eyebrow">ATLAS LAB / 01 &nbsp;·&nbsp; DNS CACHING</p><h2 id="ttl-lab-title" tabindex="-1">The lifetime of<br class="ttl-lab-title-break"> an answer<span>.</span></h2></div>
      <div><span class="learn-simulation-label">Educational simulation</span><p>Control one simulated recursive resolver's cache. Observe how time and repeated questions change the result.</p></div>
    </header>
    <div class="ttl-lab-workbench">
      <section class="ttl-lab-instrument" aria-labelledby="ttl-lab-instrument-title">
        <div class="ttl-lab-panel-heading"><h3 id="ttl-lab-instrument-title">Cache lifetime</h3><span class="ttl-lab-state" data-ttl-state><i aria-hidden="true"></i><span data-ttl-state-label></span></span></div>
        <div class="ttl-lab-dial" aria-hidden="true">
          <svg viewBox="0 0 320 320" focusable="false">
            <defs><radialGradient id="ttl-lab-dial-depth"><stop offset="0" stop-color="#1a2324" stop-opacity=".12"/><stop offset=".73" stop-color="#5f2e1b" stop-opacity=".10"/><stop offset="1" stop-color="#020403" stop-opacity="0"/></radialGradient><linearGradient id="ttl-lab-metal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e8b89b"/><stop offset=".47" stop-color="#c98c68"/><stop offset="1" stop-color="#92563b"/></linearGradient></defs>
            <circle cx="160" cy="160" r="155" fill="url(#ttl-lab-dial-depth)"/>
            <circle cx="160" cy="160" r="145" class="ttl-lab-dial-orbit"/>
            <g class="ttl-lab-ticks">${ticks}</g>
            <circle cx="160" cy="160" r="120" class="ttl-lab-dial-track"/>
            <circle cx="160" cy="160" r="120" pathLength="100" transform="rotate(-90 160 160)" class="ttl-lab-dial-arc" stroke-dasharray="0 100" data-ttl-arc/>
            <circle cx="160" cy="160" r="108" class="ttl-lab-dial-inner"/>
            <path d="M160 7v5m153 148h-5M160 313v-5M7 160h5" class="ttl-lab-dial-marks"/>
          </svg>
          <div class="ttl-lab-dial-readout"><span>REMAINING TTL</span><strong data-ttl-remaining-visual title="Remaining seconds rounded up">0</strong><span class="ttl-lab-unit">seconds left</span><span class="ttl-lab-percent" data-ttl-percent-visual>0%</span></div>
        </div>
        <p class="sr-only" data-ttl-readable>Remaining TTL: 0 seconds, 0 percent.</p>
        <dl class="ttl-lab-metadata"><div><dt>Last fresh answer TTL</dt><dd data-ttl-stored>—</dd></div><div><dt>Simulated elapsed time</dt><dd data-ttl-elapsed>0.0 s</dd></div></dl>
        <div class="ttl-lab-clock-controls"><button type="button" data-ttl-play class="ttl-lab-control">${clockIcon}<span>Play clock</span></button><button type="button" data-ttl-reset class="ttl-lab-control">Reset lab</button></div>
        <p class="ttl-lab-clock-note" data-ttl-clock-note>Clock paused. Advance time manually or play the clock.</p>
      </section>
      <section class="ttl-lab-console" aria-labelledby="ttl-lab-console-title">
        <div class="ttl-lab-panel-heading"><h3 id="ttl-lab-console-title">Resolver workbench</h3><span class="ttl-lab-kicker">ONE SIMULATED ANSWER</span></div>
        <form data-ttl-config class="ttl-lab-form"><label for="ttl-lab-initial">Initial TTL <span>(seconds)</span></label><div class="ttl-lab-form-row"><input id="ttl-lab-initial" type="number" inputmode="numeric" min="0" max="${MAX_TTL}" step="1" value="60" required aria-describedby="ttl-lab-config-note"><button type="submit" class="ttl-lab-control">Apply TTL</button></div><p id="ttl-lab-config-note" class="ttl-lab-help"><strong data-ttl-configured>60 s</strong> configured for the next fresh answer. Existing cached TTL stays unchanged.</p></form>
        <form data-ttl-advance class="ttl-lab-form"><label for="ttl-lab-step">Advance elapsed time <span>(seconds)</span></label><div class="ttl-lab-form-row"><input id="ttl-lab-step" type="number" inputmode="numeric" min="0" max="${MAX_TTL}" step="1" value="10" required aria-describedby="ttl-lab-step-note"><button type="submit" class="ttl-lab-control">Advance time</button></div><p id="ttl-lab-step-note" class="ttl-lab-help">Jump forward, even while paused. Time never moves backward.</p></form>
        <button type="button" data-ttl-query class="button button-primary ttl-lab-query"><span>Simulate DNS query</span><svg class="icon" aria-hidden="true"><use href="#i-arrow-up-right"/></svg></button>
        <div class="ttl-lab-flow" aria-hidden="true">
          <div class="ttl-lab-flow-node">${clientIcon}<span>Client</span></div><div class="ttl-lab-link ttl-lab-client-link">${arrows}</div><div class="ttl-lab-flow-node ttl-lab-resolver">${resolverIcon}<span>Recursive<br>resolver</span></div><div class="ttl-lab-link ttl-lab-upstream-link">${arrows}</div><div class="ttl-lab-flow-node ttl-lab-upstream">${upstreamIcon}<span>DNS<br>resolution</span></div>
        </div>
        <p class="ttl-lab-flow-note" data-ttl-flow-note>Query to see which path the simulated resolver uses.</p>
        <div class="ttl-lab-explanation"><strong data-ttl-outcome>Awaiting first query</strong><p data-ttl-explanation></p></div>
        <p class="sr-only" role="status" aria-live="polite" aria-atomic="true" data-ttl-announcement></p>
      </section>
    </div>
    <section class="ttl-lab-ledger" aria-labelledby="ttl-lab-log-title">
      <div class="ttl-lab-ledger-head"><div><p class="eyebrow">EXPERIMENT LOG</p><h3 id="ttl-lab-log-title">Query event timeline</h3><p>Simulated elapsed time · latest events first · last 40 events</p></div><dl class="ttl-lab-counters"><div><dt>Cache hits</dt><dd data-ttl-hits>0</dd></div><div><dt>Cache misses</dt><dd data-ttl-misses>0</dd></div></dl></div>
      <div class="ttl-lab-log-wrap" tabindex="0" role="region" aria-label="Recent simulation events"><ol class="ttl-lab-events" data-ttl-events></ol><p data-ttl-empty-log class="ttl-lab-empty-log">No events yet. Send a simulated DNS query to begin.</p></div>
    </section>
    <div class="ttl-lab-footnotes"><div><h3>Why cache?</h3><p>Reusing a valid answer avoids repeated upstream resolution work. A shorter TTL may allow changes to be picked up sooner after old cached answers expire, but can increase resolution work.</p></div><div><h3>Model boundaries</h3><p>This is an isolated, single-answer simulation, not an actual DNS lookup, latency measurement or packet trace. Real resolvers may use additional policies, including prefetch, negative caching, TTL limits and serving stale answers. The input limit (0–86,400 s) is for this lab, not the DNS protocol.</p></div></div>`;
  const cacheNote = learnView.querySelector('.learn-cache-note');
  if (cacheNote) cacheNote.before(section); else learnView.append(section);
  const jump = document.createElement('button');
  jump.type = 'button'; jump.className = 'ttl-lab-jump'; jump.innerHTML = 'Explore Atlas Lab <svg class="icon" aria-hidden="true"><use href="#i-arrow-up-right"/></svg>';
  learnView.querySelector('.learn-intro')?.append(jump);

  const select = selector => section.querySelector(selector);
  const model = createTTLModel();
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const listeners = [];
  const listen = (target, type, handler) => {
    target.addEventListener(type, handler); listeners.push(() => target.removeEventListener(type, handler));
  };
  let mounted = true, pageActive = true, previous = null, lastFlow = 'none';
  let animations = [];
  const ticker = createLabTicker({ tick: () => render(model.read()) });
  function canPaint() { return mounted && pageActive && !document.hidden && !learnView.hidden; }
  function text(selector, value) {
    const target = select(selector);
    if (target.textContent !== String(value)) target.textContent = String(value);
  }
  function announce(message) { text('[data-ttl-announcement]', message); }
  function cancelFlow() { animations.forEach(animation => animation.cancel()); animations = []; }
  function pulseFlow(kind) {
    cancelFlow();
    if (!canPaint() || preference.matches) return;
    const paths = [...section.querySelectorAll('.ttl-lab-client-link .ttl-lab-flow-pulse'), ...(kind === 'miss' ? section.querySelectorAll('.ttl-lab-upstream-link .ttl-lab-flow-pulse') : [])];
    paths.forEach(path => {
      if (typeof path.animate !== 'function') return;
      try { animations.push(path.animate([{opacity:0,strokeDashoffset:18},{opacity:.95,offset:.2},{opacity:0,strokeDashoffset:-18}],{duration:850,easing:'ease-out'})); } catch { /* static path still explains the state */ }
    });
  }
  function renderEvents(events) {
    const fragment = document.createDocumentFragment();
    [...events].reverse().forEach(event => {
      const row = document.createElement('li'); row.className = `ttl-lab-event ttl-event-${event.kind}`;
      const when = document.createElement('span'); when.className = 'ttl-lab-event-time'; when.textContent = `T+${formatTime(event.at)}`;
      const kind = document.createElement('strong'); kind.textContent = event.kind === 'hit' ? 'Cache hit' : event.kind === 'miss' ? 'Cache miss' : 'Expired';
      const detail = document.createElement('span'); detail.textContent = event.kind === 'hit' ? `${remainingText(event.ttl)} s left · no refresh` : event.kind === 'miss' ? event.ttl === 0 ? 'Fresh answer · TTL 0, not cached' : `Fresh answer · TTL ${integer.format(event.ttl)} s` : 'Stored answer reached its TTL';
      row.append(when,kind,detail); fragment.append(row);
    });
    select('[data-ttl-events]').replaceChildren(fragment);
    select('[data-ttl-empty-log]').hidden = events.length > 0;
  }
  function render(snapshot, message = '') {
    const {cacheState, configuredTTL, storedTTL, remaining, percent, elapsed, running, hits, misses, events, sequence} = snapshot;
    section.dataset.cacheState = cacheState;
    section.dataset.clock = running ? 'running' : 'paused';
    section.dataset.flow = lastFlow;
    text('[data-ttl-state-label]', descriptions[cacheState][0]);
    text('[data-ttl-remaining-visual]', remainingText(remaining));
    text('[data-ttl-percent-visual]', percentText(percent));
    text('[data-ttl-readable]', `Remaining TTL: ${remainingText(remaining)} seconds (rounded up), ${percentText(percent)} of stored lifetime.`);
    select('[data-ttl-arc]').setAttribute('stroke-dasharray', `${percent} 100`);
    text('[data-ttl-stored]', storedTTL === null ? 'Not stored' : `${integer.format(storedTTL)} s`);
    text('[data-ttl-elapsed]', formatTime(elapsed));
    text('[data-ttl-configured]', `${integer.format(configuredTTL)} s`);
    text('[data-ttl-play] span', running ? 'Pause clock' : 'Play clock');
    text('[data-ttl-clock-note]', running ? 'Clock running at 1×. Time continues while away; display updates resume on return.' : 'Clock paused. Advance time manually or play the clock.');
    text('[data-ttl-hits]', integer.format(hits)); text('[data-ttl-misses]', integer.format(misses));
    const last = events.at(-1);
    const eventChanged = !previous || previous.sequence !== sequence || previous.hits !== hits || previous.misses !== misses;
    if (eventChanged) renderEvents(events);
    text('[data-ttl-outcome]', last?.kind === 'hit' ? 'Cache hit · reuse' : last?.kind === 'miss' ? 'Cache miss · fresh answer' : last?.kind === 'expired' ? 'Cache expired · fresh answer needed' : 'Awaiting first query');
    text('[data-ttl-explanation]', descriptions[cacheState][1]);
    text('[data-ttl-flow-note]', lastFlow === 'hit' ? 'Last query: client and resolver only. The resolver reused its cached answer; no fresh upstream resolution.' : lastFlow === 'miss' ? 'Last query: the resolver obtained a fresh answer through simplified DNS resolution, then returned it to the client.' : 'Query to see which path the simulated resolver uses.');
    if (message) announce(message);
    else if (eventChanged && last?.kind === 'expired') announce(`Cache expired at ${formatTime(last.at)}. The next query will miss.`);
    previous = snapshot;
    ticker.setActive(running && canPaint());
    section.dataset.sampling = ticker.active ? 'active' : 'inactive';
  }
  function reconcile() {
    if (!canPaint()) { cancelFlow(); ticker.setActive(false); section.dataset.sampling = 'inactive'; return; }
    render(model.read());
  }
  listen(jump, 'click', () => { select('#ttl-lab-title').focus({preventScroll:true}); section.scrollIntoView({block:'start',behavior:'auto'}); });
  listen(select('[data-ttl-config]'), 'submit', event => {
    event.preventDefault(); const input = select('#ttl-lab-initial');
    if (!input.reportValidity()) return;
    const result = model.setTTL(input.valueAsNumber);
    render(result, `Configured TTL ${result.configuredTTL} seconds for future fresh answers. Existing cache unchanged.`);
  });
  listen(select('[data-ttl-advance]'), 'submit', event => {
    event.preventDefault(); const input = select('#ttl-lab-step');
    if (!input.reportValidity()) return;
    const result = model.advance(input.valueAsNumber);
    render(result, `Advanced simulated time by ${input.valueAsNumber} seconds. ${descriptions[result.cacheState][0]}.`);
  });
  listen(select('[data-ttl-play]'), 'click', () => {
    const next = model.read().running ? model.pause() : model.play();
    render(next, next.running ? 'Simulation clock running.' : 'Simulation clock paused.');
  });
  listen(select('[data-ttl-reset]'), 'click', () => {
    cancelFlow(); lastFlow = 'none'; previous = null;
    render(model.reset(), 'Lab reset. Cache empty; clock paused. Configured TTL retained.');
    select('#ttl-lab-initial').value = String(model.read().configuredTTL);
  });
  listen(select('[data-ttl-query]'), 'click', () => {
    const result = model.query(); lastFlow = result.events.at(-1).kind;
    const outcome = lastFlow === 'hit' ? `Cache hit. ${remainingText(result.remaining)} seconds remaining. TTL not refreshed.` : `Cache miss. Fresh simulated answer. ${result.cacheState === 'zero' ? 'TTL zero; answer not cached.' : `Stored for ${result.storedTTL} seconds.`}`;
    render(result, `Query ${result.hits + result.misses}. ${outcome}`);
    pulseFlow(lastFlow);
  });
  listen(document, 'dnsatlas:viewchange', reconcile);
  listen(document, 'visibilitychange', reconcile);
  if (preference.addEventListener) listen(preference, 'change', () => { if (preference.matches) cancelFlow(); });
  listen(window, 'pagehide', () => { pageActive = false; reconcile(); });
  listen(window, 'pageshow', () => { pageActive = true; reconcile(); });
  render(model.read());
  return { destroy() {
    if (!mounted) return;
    mounted = false; ticker.destroy(); cancelFlow(); listeners.splice(0).forEach(remove => remove());
    jump.remove(); section.remove();
  } };
}
