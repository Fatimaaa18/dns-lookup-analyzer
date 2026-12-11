/**
 * DNS Atlas · the small, state-driven motion layer.
 *
 * This module never requests data, defers a result, or changes a form's behavior.
 * CSS supplies the appearance; Web Animations supplies cancellable transitions.
 * Call refresh() after rendering data or revealing a previously hidden tab.
 */
export function initMotion({ nav, indicator } = {}) {
  const doc = nav?.ownerDocument || globalThis.document;
  const win = doc?.defaultView || globalThis.window;
  const noop = () => {};
  if (!doc || !win) return { viewChanged:noop, refresh:noop, toggleDisclosure:noop, acknowledgeCopy:noop, destroy:noop };

  nav ||= doc.querySelector('.main-nav');
  const reduced = win.matchMedia?.('(prefers-reduced-motion: reduce)');
  const precise = win.matchMedia?.('(hover: hover) and (pointer: fine)');
  const easing = 'cubic-bezier(.22,.72,.22,1)';
  const animations = new Set();
  const lookupReveals = new Set();
  const revealed = new WeakSet();
  const disclosures = new Map();
  const copyTimers = new Map();
  const cleanups = [];
  let destroyed = false;
  let viewAnimation = null;
  let ownsIndicator = false;
  let magnet = null;
  let magnetFrame = null;
  let previousFrameTime = 0;
  let resizeObserver;
  let intersectionObserver;

  const canAnimate = () => !destroyed && !reduced?.matches && !doc.hidden;
  const isVisible = node => Boolean(node?.isConnected && !node.closest('[hidden]') && node.getClientRects().length);
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  function listen(target, event, handler, options) {
    target?.addEventListener?.(event, handler, options);
    cleanups.push(() => target?.removeEventListener?.(event, handler, options));
  }

  function listenMedia(query, handler) {
    if (query?.addEventListener) listen(query, 'change', handler);
    else if (query?.addListener) {
      query.addListener(handler);
      cleanups.push(() => query.removeListener(handler));
    }
  }

  function animate(node, keyframes, options, complete) {
    if (!canAnimate() || typeof node?.animate !== 'function') return null;
    let animation;
    try {
      animation = node.animate(keyframes, { easing, fill:'backwards', ...options });
    } catch {
      // Unsupported animation APIs must leave a fully usable static interface.
      return null;
    }
    animations.add(animation);
    animation.finished.then(() => {
      animations.delete(animation);
      lookupReveals.delete(animation);
      if (!destroyed) complete?.();
    }, () => { animations.delete(animation); lookupReveals.delete(animation); });
    return animation;
  }

  function cancel(animation) {
    if (!animation) return;
    animations.delete(animation);
    lookupReveals.delete(animation);
    animation.cancel();
  }

  function updateIndicator() {
    if (destroyed || !nav || !indicator) return;
    const active = nav.querySelector('[aria-current="page"]');
    if (!isVisible(nav) || !active) {
      indicator.style.opacity = '0';
      return;
    }
    const container = nav.getBoundingClientRect();
    const link = active.getBoundingClientRect();
    const x = link.left - container.left + nav.scrollLeft;
    indicator.style.transition = reduced?.matches ? 'none' : `transform 320ms ${easing}, width 320ms ${easing}, opacity 180ms ease`;
    indicator.style.width = `${link.width}px`;
    indicator.style.transform = `translate3d(${x}px,0,0)`;
    indicator.style.opacity = '1';
    nav.classList.add('has-motion-indicator');
  }

  if (nav) {
    indicator ||= nav.querySelector('.nav-indicator');
    if (!indicator) {
      indicator = doc.createElement('span');
      indicator.className = 'nav-indicator';
      indicator.setAttribute('aria-hidden', 'true');
      nav.append(indicator);
      ownsIndicator = true;
    }
    const ResizeObserverClass = win.ResizeObserver;
    if (ResizeObserverClass) {
      resizeObserver = new ResizeObserverClass(updateIndicator);
      resizeObserver.observe(nav);
      nav.querySelectorAll('a').forEach(link => resizeObserver.observe(link));
    }
    doc.fonts?.ready?.then(() => { if (!destroyed) updateIndicator(); });
    updateIndicator();
  }

  /** Parent calls this once the intended view/result is already visible. */
  function viewChanged(viewNode, { lookupResponse = false, immediate = false } = {}) {
    if (destroyed) return;
    cancel(viewAnimation);
    viewAnimation = null;
    // Navigation or a new result must not leave old row reveals running.
    for (const animation of lookupReveals) cancel(animation);
    resetMagnet();
    updateIndicator();
    if (!isVisible(viewNode)) return;
    if (immediate) {
      // Failed DNS answers are readable at once; no success-style flourish.
      viewNode.querySelectorAll('.reveal-row, .chart-fill, .query-metrics .metric').forEach(node => {
        if (isVisible(node)) revealed.add(node);
      });
      return;
    }
    viewAnimation = animate(viewNode, [
      { opacity:lookupResponse ? .94 : .3, transform:lookupResponse ? 'translateY(3px)' : 'translateY(8px)' },
      { opacity:1, transform:'translateY(0)' }
    ], { duration:lookupResponse ? 260 : 360 });
    refresh(viewNode, {lookupResponse});
  }

  /** Hidden panels remain eligible for their first reveal when opened. */
  function refresh(root = doc, { lookupResponse = false } = {}) {
    if (destroyed || !root?.querySelectorAll) return;
    const selector = '.reveal-row, .chart-fill, .query-metrics .metric';
    const nodes = [...root.querySelectorAll(selector)];
    if (root.matches?.(selector)) nodes.unshift(root);
    let index = 0;
    for (const node of nodes) {
      if (revealed.has(node) || !isVisible(node)) continue;
      revealed.add(node);
      const delay = Math.min(index++, 7) * (lookupResponse ? 16 : 20);
      if (node.classList.contains('chart-fill')) {
        // Width is already calculated from returned measurements by script.js.
        animate(node, [{ transform:'scaleX(0)' }, { transform:'scaleX(1)' }], { duration:540, delay });
      } else {
        const reveal = animate(node, [
          { opacity:lookupResponse ? .9 : 0, transform:lookupResponse ? 'translateY(3px)' : 'translateY(6px)' },
          { opacity:1, transform:'translateY(0)' }
        ], { duration:lookupResponse ? 290 : 380, delay });
        if (lookupResponse && reveal) lookupReveals.add(reveal);
      }
    }
  }

  function finishDisclosure(row, entry) {
    if (disclosures.get(row) !== entry) return;
    disclosures.delete(row);
    row.hidden = !entry.expanded;
    entry.inner.style.overflow = entry.original.overflow;
    entry.inner.style.boxSizing = entry.original.boxSizing;
    cancel(entry.animation);
  }

  /**
   * Semantic state updates immediately. Only the closing presentation waits for
   * its animation; a reversal measures the current height before cancelling it.
   */
  function toggleDisclosure(row, button) {
    if (destroyed || !row || !button) return false;
    const expanded = button.getAttribute('aria-expanded') !== 'true';
    const label = button.getAttribute('aria-label') || 'Show record details';
    button.setAttribute('aria-expanded', String(expanded));
    button.setAttribute('aria-label', /^(Show|Hide)\b/.test(label)
      ? label.replace(/^(Show|Hide)\b/, expanded ? 'Hide' : 'Show')
      : `${expanded ? 'Hide' : 'Show'} record details`);

    const inner = row.querySelector('.record-detail');
    if (!inner) { row.hidden = !expanded; return expanded; }
    const prior = disclosures.get(row);
    const wasHidden = row.hidden;
    const currentStyle = win.getComputedStyle(inner);
    const from = {
      height:wasHidden ? 0 : inner.getBoundingClientRect().height,
      paddingTop:wasHidden ? '0px' : currentStyle.paddingTop,
      paddingBottom:wasHidden ? '0px' : currentStyle.paddingBottom,
      opacity:wasHidden ? 0 : Number.parseFloat(currentStyle.opacity) || 0
    };
    const original = prior?.original || { overflow:inner.style.overflow, boxSizing:inner.style.boxSizing };
    disclosures.delete(row);
    cancel(prior?.animation);
    row.hidden = false;

    if (!canAnimate() || !isVisible(row) || typeof inner.animate !== 'function') {
      row.hidden = !expanded;
      inner.style.overflow = original.overflow;
      inner.style.boxSizing = original.boxSizing;
      return expanded;
    }

    // Capture the natural size after cancellation, before constraining the box.
    const naturalStyle = win.getComputedStyle(inner);
    const to = {
      height:expanded ? inner.getBoundingClientRect().height : 0,
      paddingTop:expanded ? naturalStyle.paddingTop : '0px',
      paddingBottom:expanded ? naturalStyle.paddingBottom : '0px',
      opacity:expanded ? 1 : 0
    };
    inner.style.overflow = 'hidden';
    inner.style.boxSizing = 'border-box';
    const entry = { inner, button, expanded, original, animation:null };
    disclosures.set(row, entry);
    entry.animation = animate(inner, [
      { ...from, height:`${from.height}px` },
      { ...to, height:`${to.height}px` }
    ], { duration:250, fill:'both' }, () => finishDisclosure(row, entry));
    if (!entry.animation) finishDisclosure(row, entry);
    return expanded;
  }

  function acknowledgeCopy(button) {
    if (destroyed || !button) return;
    win.clearTimeout(copyTimers.get(button));
    button.classList.add('is-copied');
    copyTimers.set(button, win.setTimeout(() => {
      button.classList.remove('is-copied');
      copyTimers.delete(button);
    }, 900));
  }

  // Magnetic motion changes inherited CSS variables, never the hit target.
  // Apply them to a .button-content wrapper (or direct label/icon children).
  function resetMagnet() {
    if (magnetFrame != null) win.cancelAnimationFrame?.(magnetFrame);
    magnetFrame = null;
    previousFrameTime = 0;
    intersectionObserver?.disconnect();
    if (magnet) {
      magnet.node.style.removeProperty('--magnet-x');
      magnet.node.style.removeProperty('--magnet-y');
      magnet.node.classList.remove('is-magnetic');
      magnet = null;
    }
  }

  function scheduleMagnet() {
    if (magnetFrame == null && win.requestAnimationFrame) magnetFrame = win.requestAnimationFrame(moveMagnet);
  }

  function moveMagnet(time) {
    magnetFrame = null;
    if (!magnet || !canAnimate() || !precise?.matches || !isVisible(magnet.node) || magnet.node.disabled) {
      resetMagnet();
      return;
    }
    const step = previousFrameTime ? clamp((time - previousFrameTime) / 16.667, .5, 2) : 1;
    previousFrameTime = time;
    for (const axis of ['x', 'y']) {
      const velocity = `v${axis}`;
      magnet[velocity] = (magnet[velocity] + (magnet[`target${axis}`] - magnet[axis]) * .16 * step) * Math.pow(.66, step);
      magnet[axis] = clamp(magnet[axis] + magnet[velocity] * step, -3, 3);
      magnet.node.style.setProperty(`--magnet-${axis}`, `${magnet[axis].toFixed(3)}px`);
    }
    const moving = Math.abs(magnet.x - magnet.targetx) + Math.abs(magnet.y - magnet.targety)
      + Math.abs(magnet.vx) + Math.abs(magnet.vy) > .025;
    if (moving) scheduleMagnet();
    else if (!magnet.targetx && !magnet.targety) resetMagnet();
    else previousFrameTime = 0;
  }

  function pointerMoved(event) {
    if (!canAnimate() || !precise?.matches || event.pointerType === 'touch') return;
    const button = event.target?.closest?.('.button-primary, .analyze-button');
    if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true' || button.classList.contains('is-loading')) return;
    if (button.matches(':focus-visible')) { resetMagnet(); return; }
    if (magnet?.node !== button) {
      resetMagnet();
      magnet = { node:button, x:0, y:0, vx:0, vy:0, targetx:0, targety:0 };
      button.classList.add('is-magnetic');
      intersectionObserver?.observe(button);
    }
    const box = button.getBoundingClientRect();
    if (!box.width || !box.height) return;
    magnet.targetx = clamp(((event.clientX - box.left) / box.width - .5) * 6, -3, 3);
    magnet.targety = clamp(((event.clientY - box.top) / box.height - .5) * 6, -3, 3);
    scheduleMagnet();
  }

  function pointerLeft(event) {
    if (!magnet || magnet.node.contains(event.relatedTarget)) return;
    magnet.targetx = 0;
    magnet.targety = 0;
    scheduleMagnet();
  }

  if (win.IntersectionObserver) {
    intersectionObserver = new win.IntersectionObserver(entries => {
      if (entries.some(entry => entry.target === magnet?.node && !entry.isIntersecting)) resetMagnet();
    });
  }

  function settleMotion() {
    resetMagnet();
    for (const [row, entry] of disclosures) finishDisclosure(row, entry);
    for (const animation of animations) cancel(animation);
    viewAnimation = null;
  }

  listen(doc, 'dnsatlas:viewchange', () => { resetMagnet(); updateIndicator(); });
  listen(win, 'resize', updateIndicator, { passive:true });
  listen(doc, 'pointermove', pointerMoved, { passive:true });
  listen(doc, 'pointerout', pointerLeft, { passive:true });
  listen(doc, 'pointercancel', resetMagnet, { passive:true });
  listen(doc, 'focusin', resetMagnet);
  listen(win, 'blur', resetMagnet);
  listen(win, 'scroll', resetMagnet, { passive:true });
  listen(doc, 'visibilitychange', () => { if (doc.hidden) settleMotion(); });
  listenMedia(reduced, () => { if (reduced.matches) settleMotion(); updateIndicator(); });
  listenMedia(precise, () => { if (!precise.matches) resetMagnet(); });

  function destroy() {
    if (destroyed) return;
    settleMotion();
    destroyed = true;
    cleanups.forEach(cleanup => cleanup());
    resizeObserver?.disconnect();
    intersectionObserver?.disconnect();
    for (const [button, timer] of copyTimers) {
      win.clearTimeout(timer);
      button.classList.remove('is-copied');
    }
    copyTimers.clear();
    nav?.classList.remove('has-motion-indicator');
    if (ownsIndicator) indicator.remove();
  }

  return { viewChanged, refresh, toggleDisclosure, acknowledgeCopy, destroy };
}
