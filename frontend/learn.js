/** A conceptual DNS lesson. It never observes or initiates a DNS query. */
const STAGES = [
  {
    label: 'Client', tag: 'THE QUESTION', title: 'It begins with a name.',
    description: 'Your device asks its configured recursive resolver for a record associated with a domain. Here, the example question is an A record for example.com.',
    detail: 'An A record associates a name with an IPv4 address.', exchange: 'Client asks the recursive resolver',
    icon: '<rect x="-12" y="-10" width="24" height="17" rx="1"/><path d="M-5 12h10M0 7v5"/>'
  },
  {
    label: 'Recursive resolver', tag: 'THE COORDINATOR', title: 'One question. A little investigation.',
    description: 'The resolver looks for a usable cached answer. In this cold-cache illustration, it must find the answer by asking upstream DNS servers.',
    detail: 'A cached answer can make the remaining discovery steps unnecessary.', exchange: 'Resolver asks a root server',
    icon: '<path d="M-11-10h22v8h-22zM-11 2h22v8h-22z"/><path d="M-7-6h2M-7 6h2M2-6h5M2 6h5"/>'
  },
  {
    label: 'Root server', tag: 'THE FIRST REFERRAL', title: 'Start at the root.',
    description: 'The root server refers the resolver to name servers for the top-level domain: .com in this example. It does not normally supply the address of example.com.',
    detail: 'The referral returns to the recursive resolver, which continues the lookup.', exchange: 'Root referral, then a query to the TLD server',
    icon: '<circle r="12"/><ellipse rx="5" ry="12"/><path d="M-12 0h24M-10-6h20M-10 6h20"/>'
  },
  {
    label: 'TLD server', tag: 'THE NEXT REFERRAL', title: 'A more precise direction.',
    description: 'The .com server refers the resolver to the authoritative name servers for example.com. The resolver now knows where to ask for this domain’s records.',
    detail: 'TLD means top-level domain, such as .com, .org or .pk.', exchange: 'TLD referral, then a query to the authoritative server',
    icon: '<path d="M0-12v8M-10 12V2h20v10M0 2v10"/><rect x="-4" y="-12" width="8" height="8"/><path d="M-13 12h6M-3 12h6M7 12h6"/>'
  },
  {
    label: 'Authoritative server', tag: 'THE ANSWER', title: 'The name finds its destination.',
    description: 'The authoritative server supplies the requested record, if it exists. The recursive resolver returns the answer to the client and may cache it for subsequent requests.',
    detail: 'The record’s TTL limits how long the answer may remain in a cache.', exchange: 'Answer returns through the resolver to the client',
    icon: '<path d="M0-13l11 5v8c0 7-11 13-11 13S-11 7-11 0v-8z"/><path d="M-5 0l4 4 7-8"/>'
  }
];

// One diagram, two projections. Native stage buttons follow their SVG nodes so
// the authoritative server remains as readable and selectable on a phone.
const WIDE_LAYOUT = { width: 1064, height: 264, labelOffset: 64, positions: [[106, 110], [319, 110], [532, 110], [745, 110], [958, 110]] };
const COMPACT_LAYOUT = { width: 420, height: 464, labelOffset: 58, positions: [[70, 78], [210, 78], [350, 78], [124, 300], [296, 300]] };
const ROUTES = [[0, 1], [1, 2], [2, 1, 3], [3, 1, 4], [4, 1, 0]];
const CONNECTIONS = [[0, 1], [1, 0], [1, 2], [2, 1], [1, 3], [3, 1], [1, 4], [4, 1]];
const FRAME_INTERVAL = 1000 / 30;
const PLAY_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m7 4 9 6-9 6Z"/></svg>';
const PAUSE_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7 4v12M13 4v12"/></svg>';
const RESET_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 7a7 7 0 1 1-1 5M4 2v5h5"/></svg>';

export function initLearn(container) {
  if (!container) return { destroy() {} };
  container.innerHTML = `
    <div class="learn-shell">
      <header class="learn-header">
        <div>
          <p class="eyebrow">UNDERSTAND THE NETWORK</p>
          <h1 class="learn-title">A name.<br><span>A destination.</span></h1>
        </div>
        <div class="learn-intro">
          <span class="learn-simulation-label">Educational simulation</span>
          <p>Follow a DNS question through the invisible architecture that connects a name to an answer.</p>
        </div>
      </header>

      <section class="learn-lab" aria-labelledby="learn-path-title">
        <div class="learn-lab-top">
          <h2 id="learn-path-title" class="eyebrow">THE RESOLUTION PATH</h2>
          <span class="learn-query">example.com <span>·</span> A</span>
        </div>
        <p class="learn-disclosure">A simplified, cold-cache lookup. DNS Atlas asks a resolver; this illustration does not trace your query or imply that the app contacts every server.</p>

        <div class="learn-diagram">
          <svg viewBox="0 0 1064 264" role="img" aria-labelledby="learn-diagram-title learn-diagram-desc">
            <title id="learn-diagram-title">DNS resolution: client, recursive resolver, root, TLD, authoritative server</title>
            <desc id="learn-diagram-desc">The recursive resolver receives referrals from the root and TLD servers, then requests an answer from the authoritative server. The answer returns through the resolver to the client.</desc>
            <defs>
              <radialGradient id="learn-node-surface" cx="27%" cy="17%" r="86%">
                <stop offset="0" stop-color="#5e7d82"/><stop offset=".24" stop-color="#304a54"/>
                <stop offset=".64" stop-color="#1d343e"/><stop offset="1" stop-color="#14242e"/>
              </radialGradient>
              <radialGradient id="learn-node-light" cx="29%" cy="20%" r="86%">
                <stop offset="0" stop-color="#b7cecc" stop-opacity=".5"/><stop offset=".43" stop-color="#124e66" stop-opacity=".42"/>
                <stop offset="1" stop-color="#124e66" stop-opacity="0"/>
              </radialGradient>
              <radialGradient id="learn-node-atmosphere">
                <stop offset=".35" stop-color="#748d92" stop-opacity=".12"/>
                <stop offset="1" stop-color="#124e66" stop-opacity="0"/>
              </radialGradient>
              <linearGradient id="learn-node-rim" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stop-color="#e0e8df" stop-opacity=".9"/>
                <stop offset=".53" stop-color="#91b1b4" stop-opacity=".38"/>
                <stop offset="1" stop-color="#748d92" stop-opacity=".04"/>
              </linearGradient>
              <linearGradient id="learn-connection-light" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stop-color="#748d92"/><stop offset=".5" stop-color="#bad7d3"/>
                <stop offset="1" stop-color="#5c8e9d"/>
              </linearGradient>
              <radialGradient id="learn-packet-light">
                <stop offset="0" stop-color="#d3d9d4" stop-opacity=".28"/>
                <stop offset="1" stop-color="#748d92" stop-opacity="0"/>
              </radialGradient>
              <linearGradient id="learn-packet-tail" gradientUnits="userSpaceOnUse" x1="-20" y1="0" x2="0" y2="0">
                <stop offset="0" stop-color="#748d92" stop-opacity="0"/>
                <stop offset=".65" stop-color="#abcac7" stop-opacity=".6"/>
                <stop offset="1" stop-color="#d3d9d4" stop-opacity=".9"/>
              </linearGradient>
            </defs>
            <g class="learn-connections" aria-hidden="true">
              ${CONNECTIONS.map(([from, to]) => `<g class="learn-link" data-learn-connection="${from}-${to}"><path class="learn-link-trail"/><path class="learn-link-line"/></g>`).join('')}
            </g>
            ${STAGES.map((stage, index) => `<g class="learn-node${index === 0 ? ' is-active' : ''}" data-learn-node="${index}">
              <circle class="learn-node-atmosphere" r="70"/>
              <ellipse class="learn-node-shadow" cx="3" cy="48" rx="34" ry="6"/>
              <ellipse class="learn-node-orbit" rx="59" ry="20" transform="rotate(-32)"/>
              <circle class="learn-node-body" r="44"/>
              <circle class="learn-node-light" r="44"/>
              <g class="learn-node-contours" aria-hidden="true"><ellipse rx="19" ry="43" transform="rotate(-21)"/><ellipse rx="43" ry="12" transform="rotate(-15)"/></g>
              <path class="learn-node-rim" d="M-40 18A44 44 0 0 1 33-29"/>
              <path class="learn-node-orbit-front" d="M-48 25C-23 41 31 13 50-22"/>
              <g class="learn-node-specks" aria-hidden="true"><circle cx="-25" cy="-20" r=".75"/><circle cx="24" cy="-27" r=".55"/><circle cx="31" cy="14" r=".7"/><circle cx="-18" cy="30" r=".6"/></g>
              <g class="learn-node-icon" transform="scale(1.2)">${stage.icon}</g>
            </g>`).join('')}
            <g class="learn-packet" aria-hidden="true"><ellipse cx="-3" rx="17" ry="9" class="learn-packet-light"/><path class="learn-packet-tail" d="M-20 0Q-9-1.6 0 0Q-9 1.6-20 0Z"/><circle r="4.8" class="learn-packet-ring"/><circle r="2.5"/></g>
          </svg>
          <ol class="learn-stages" aria-label="Explore the resolution stages">
            ${STAGES.map((stage, index) => `<li><button type="button" class="learn-stage${index === 0 ? ' is-active' : ''}" data-learn-stage="${index}" aria-pressed="${index === 0}" aria-controls="learn-explanation"><span class="learn-stage-index" aria-hidden="true">0${index + 1}</span><span>${stage.label}</span></button></li>`).join('')}
          </ol>
        </div>

        <div class="learn-explanation" id="learn-explanation" aria-live="polite" aria-atomic="true">
          <div class="learn-explanation-heading"><p class="eyebrow" data-learn-tag></p><h3 data-learn-title></h3></div>
          <div class="learn-explanation-copy"><p data-learn-description></p><p class="learn-detail" data-learn-detail></p></div>
        </div>

        <div class="learn-controls">
          <div class="learn-control-buttons">
            <button type="button" class="learn-play" data-learn-play aria-pressed="false">${PLAY_ICON}<span>Play the path</span></button>
            <button type="button" class="learn-reset" data-learn-reset aria-label="Restart the educational path">${RESET_ICON}</button>
            <button type="button" class="learn-next" data-learn-next>Next stage</button>
          </div>
          <p class="learn-playback-note" data-learn-playback>Select any stage to explore.</p>
        </div>
      </section>

      <aside class="learn-cache-note" aria-labelledby="learn-cache-heading">
        <div><p class="eyebrow">A SHORTER JOURNEY</p><h2 id="learn-cache-heading">Sometimes, the answer<br>is already close.</h2></div>
        <div><p>With a usable cached answer, a resolver can respond without repeating this entire sequence. CNAME aliases, cached referrals and other conditions can change the path.</p><p class="learn-source">Explore the standards: <a href="https://www.rfc-editor.org/rfc/rfc1034.html#section-5.3.3" target="_blank" rel="noopener noreferrer">RFC 1034</a> <span>and</span> <a href="https://www.rfc-editor.org/rfc/rfc9499.html#section-6" target="_blank" rel="noopener noreferrer">DNS terminology, RFC 9499</a>.</p></div>
      </aside>
    </div>`;

  const select = selector => container.querySelector(selector);
  const nodes = [...container.querySelectorAll('[data-learn-node]')];
  const stages = [...container.querySelectorAll('[data-learn-stage]')];
  const connections = [...container.querySelectorAll('[data-learn-connection]')];
  const diagram = select('.learn-diagram');
  const diagramSvg = diagram.querySelector('svg');
  const explanation = select('.learn-explanation');
  const packet = select('.learn-packet');
  const playButton = select('[data-learn-play]');
  const nextButton = select('[data-learn-next]');
  const playbackNote = select('[data-learn-playback]');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let stage = 0;
  let playing = false;
  let completed = false;
  let frame = 0;
  let started = 0;
  let elapsed = 0;
  let visible = false;
  let lastPaint = 0;
  let layout = WIDE_LAYOUT;
  let layoutReady = false;
  let explanationAnimation = null;

  function placePacket(x, y, angle = 0, strength = 0) {
    packet.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${angle.toFixed(2)})`);
    packet.style.setProperty('--packet-strength', strength.toFixed(3));
  }

  // Packet motion and the visible connection use the same quadratic curve.
  // Referrals always return to the recursive resolver before another query.
  function connectionCurve(from, to) {
    const [x1, y1] = layout.positions[from];
    const [x2, y2] = layout.positions[to];
    let cx = (x1 + x2) / 2;
    let cy = (y1 + y2) / 2;
    if (layout === WIDE_LAYOUT) {
      const height = from === 0 || to === 0 ? 20 : Math.min(124, Math.abs(x2 - x1) * .3);
      cy += to === 1 || to === 0 ? height * .7 : -height;
    } else {
      const distance = Math.hypot(x2 - x1, y2 - y1);
      const bend = Math.min(75, distance * .32);
      cx += (y2 - y1) / distance * bend;
      cy -= (x2 - x1) / distance * bend;
    }
    return { x1, y1, cx, cy, x2, y2 };
  }

  function placeRoutePacket(progress) {
    const route = ROUTES[stage];
    const scaled = progress * (route.length - 1);
    const part = Math.min(route.length - 2, Math.floor(scaled));
    const t = scaled - part;
    const curve = connectionCurve(route[part], route[part + 1]);
    const inverse = 1 - t;
    // Keep the short streak tangent to the existing route, including referrals.
    // Fade at each endpoint so it never rests over a server glyph or changes the
    // lesson's timing. This uses the same capped paint, with no extra loop.
    const tangentX = inverse * (curve.cx - curve.x1) + t * (curve.x2 - curve.cx);
    const tangentY = inverse * (curve.cy - curve.y1) + t * (curve.y2 - curve.cy);
    const edge = Math.max(0, Math.min(1, t * 10, inverse * 10));
    const strength = edge * edge * (3 - 2 * edge);
    placePacket(inverse * inverse * curve.x1 + 2 * inverse * t * curve.cx + t * t * curve.x2,
      inverse * inverse * curve.y1 + 2 * inverse * t * curve.cy + t * t * curve.y2,
      Math.atan2(tangentY, tangentX) * 180 / Math.PI, strength);
  }

  function updateLayout() {
    const width = diagram.clientWidth || window.innerWidth;
    const nextLayout = width < 540 ? COMPACT_LAYOUT : WIDE_LAYOUT;
    if (layoutReady && nextLayout === layout) return;
    layout = nextLayout;
    layoutReady = true;
    diagram.classList.toggle('is-compact', layout === COMPACT_LAYOUT);
    diagramSvg.setAttribute('viewBox', `0 0 ${layout.width} ${layout.height}`);
    nodes.forEach((node, index) => {
      const [x, y] = layout.positions[index];
      node.setAttribute('transform', `translate(${x} ${y})`);
      const label = stages[index].parentElement;
      label.style.setProperty('--stage-x', `${x / layout.width * 100}%`);
      label.style.setProperty('--stage-y', `${(y + layout.labelOffset) / layout.height * 100}%`);
    });
    connections.forEach((connection, index) => {
      const curve = connectionCurve(...CONNECTIONS[index]);
      const path = `M${curve.x1} ${curve.y1}Q${curve.cx} ${curve.cy} ${curve.x2} ${curve.y2}`;
      connection.querySelectorAll('path').forEach(item => item.setAttribute('d', path));
    });
    placeRoutePacket(playing ? Math.max(0, Math.min(1, (elapsed - 1000) / 2100)) : 0);
  }

  function setStage(index, announceExchange = false) {
    const previousStage = stage;
    stage = Math.max(0, Math.min(STAGES.length - 1, index));
    const item = STAGES[stage];
    select('[data-learn-tag]').textContent = item.tag;
    select('[data-learn-title]').textContent = item.title;
    select('[data-learn-description]').textContent = item.description;
    select('[data-learn-detail]').textContent = item.detail;
    stages.forEach((button, i) => {
      button.classList.toggle('is-active', i === stage);
      button.setAttribute('aria-pressed', String(i === stage));
    });
    nodes.forEach((node, i) => node.classList.toggle('is-active', i === stage));
    const route = ROUTES[stage];
    connections.forEach(connection => {
      const active = route.some((from, index) => `${from}-${route[index + 1]}` === connection.dataset.learnConnection);
      connection.classList.toggle('is-active', active);
    });
    nextButton.disabled = stage === STAGES.length - 1;
    placePacket(...layout.positions[route[0]]);
    explanationAnimation?.cancel();
    if (previousStage !== stage && !reducedMotion.matches && typeof explanation.animate === 'function') {
      try {
        explanationAnimation = explanation.animate([{ opacity: .25, transform: 'translateY(5px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 320, easing: 'cubic-bezier(.22,1,.36,1)' });
      } catch { explanationAnimation = null; }
    }
    if (announceExchange) playbackNote.textContent = item.exchange;
  }

  function updateControls() {
    playButton.setAttribute('aria-pressed', String(playing));
    playButton.innerHTML = `${playing ? PAUSE_ICON : PLAY_ICON}<span>${playing ? 'Pause the path' : completed ? 'Replay the path' : 'Play the path'}</span>`;
    container.classList.toggle('learn-is-playing', playing);
  }

  function pause(keepNote = false) {
    if (!playing) return;
    playing = false;
    cancelAnimationFrame(frame);
    updateControls();
    if (!keepNote) playbackNote.textContent = 'Paused. Explore a stage or resume the path.';
  }

  function tick(now) {
    if (!playing) return;
    if (document.hidden || container.hidden || !visible) {
      pause();
      return;
    }
    // Only the educational packet animates. It paints at 30 fps and does no
    // work while paused, offscreen, hidden, or after the lesson is complete.
    if (lastPaint && now - lastPaint < FRAME_INTERVAL) {
      frame = requestAnimationFrame(tick);
      return;
    }
    lastPaint = now - (lastPaint ? (now - lastPaint) % FRAME_INTERVAL : 0);
    if (!started) started = now - elapsed;
    elapsed = now - started;
    const segmentDuration = 3400;
    const progress = Math.max(0, Math.min(1, (elapsed - 1000) / 2100));
    if (!reducedMotion.matches) {
      placeRoutePacket(progress);
    }
    if (elapsed >= segmentDuration) {
      elapsed = 0;
      started = now;
      if (stage === STAGES.length - 1) {
        completed = true;
        placePacket(...layout.positions[0]);
        playbackNote.textContent = 'Answer returned to the client. Conceptual path complete.';
        pause(true);
        return;
      }
      setStage(stage + 1, true);
    }
    frame = requestAnimationFrame(tick);
  }

  function play() {
    if (playing) { pause(); return; }
    if (completed || stage === STAGES.length - 1) {
      completed = false;
      elapsed = 0;
      setStage(0);
    }
    visible = true;
    playing = true;
    started = 0;
    lastPaint = 0;
    playbackNote.textContent = STAGES[stage].exchange;
    updateControls();
    frame = requestAnimationFrame(tick);
  }

  function onClick(event) {
    const stageButton = event.target.closest('[data-learn-stage]');
    if (stageButton) {
      pause(true);
      elapsed = 0;
      completed = false;
      setStage(Number(stageButton.dataset.learnStage));
      updateControls();
      playbackNote.textContent = 'Select any stage to explore.';
    } else if (event.target.closest('[data-learn-play]')) {
      play();
    } else if (event.target.closest('[data-learn-reset]')) {
      pause(true);
      elapsed = 0;
      completed = false;
      setStage(0);
      updateControls();
      playbackNote.textContent = 'Path reset. Ready to explore.';
    } else if (event.target.closest('[data-learn-next]') && stage < STAGES.length - 1) {
      pause(true);
      elapsed = 0;
      completed = false;
      setStage(stage + 1);
      updateControls();
      playbackNote.textContent = STAGES[stage].exchange;
    }
  }

  function onVisibility() { if (document.hidden) { pause(); explanationAnimation?.cancel(); } }
  function onMotionPreference() { if (reducedMotion.matches) explanationAnimation?.cancel(); }
  container.addEventListener('click', onClick);
  document.addEventListener('visibilitychange', onVisibility);
  reducedMotion.addEventListener?.('change', onMotionPreference);
  const intersectionObserver = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    visible = entries.some(entry => entry.isIntersecting);
    if (!visible) pause();
  }, { threshold: 0.05 }) : null;
  intersectionObserver?.observe(select('.learn-lab'));
  const mutationObserver = new MutationObserver(() => { if (container.hidden) pause(); });
  mutationObserver.observe(container, { attributes: true, attributeFilter: ['hidden'] });
  const resizeObserver = 'ResizeObserver' in window ? new ResizeObserver(updateLayout) : null;
  resizeObserver?.observe(diagram);
  if (!resizeObserver) window.addEventListener('resize', updateLayout, { passive: true });
  updateLayout();
  setStage(0);

  return {
    destroy() {
      pause(true);
      cancelAnimationFrame(frame);
      explanationAnimation?.cancel();
      container.removeEventListener('click', onClick);
      document.removeEventListener('visibilitychange', onVisibility);
      reducedMotion.removeEventListener?.('change', onMotionPreference);
      intersectionObserver?.disconnect();
      mutationObserver.disconnect();
      resizeObserver?.disconnect();
      if (!resizeObserver) window.removeEventListener('resize', updateLayout);
    }
  };
}
