/**
 * Owns lookup presentation, not DNS I/O. The same AbortController used by the
 * application owns the visual state. Cancellation is synchronous; a late
 * settlement can never reset a newer request's presentation.
 */
export function createLookupMotion(onChange = () => {}) {
  let active = null;
  let destroyed = false;

  function owns(controller) {
    return !destroyed && active?.controller === controller && !controller.signal.aborted;
  }

  function settle(controller, outcome = 'cancelled') {
    if (!active || active.controller !== controller) return false;
    const entry = active;
    active = null;
    controller.signal.removeEventListener('abort', entry.abort);
    onChange({ pending:false, outcome, isDemo:entry.isDemo });
    return true;
  }

  function begin(controller, { isDemo = false } = {}) {
    if (destroyed || controller.signal.aborted) return false;
    if (active?.controller === controller) return false;
    if (active) settle(active.controller);
    const abort = () => settle(controller);
    active = { controller, abort, isDemo };
    controller.signal.addEventListener('abort', abort, { once:true });
    onChange({ pending:true, outcome:'pending', isDemo });
    return true;
  }

  function destroy() {
    destroyed = true;
    if (active) settle(active.controller);
  }

  return { begin, owns, settle, destroy };
}
