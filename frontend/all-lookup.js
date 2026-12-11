/** Live ALL is a client-side view of seven independent single-type requests.
 * No DNS ANY request, aggregation endpoint, or database write is introduced.
 */
export const ALL_CONCURRENCY = 1;
const cancelled = () => new DOMException('The request was cancelled.', 'AbortError');
const checkSignal = signal => { if (signal?.aborted) throw cancelled(); };
const completed = status => status === 'success' || status === 'no_records';

/** Bounded, ordered fan-out. Each task retains its complete normalized result.
 * On cancellation, reject immediately, stop dispatching and ignore late settlements.
 * Aborting a client request cannot roll back work already received by Flask.
 */
export async function aggregateLookup(domain, types, lookupOne, {signal, now=()=>performance.now()}={}) {
  checkSignal(signal);
  const start = now();
  const outcomes = new Array(types.length);
  let next = 0;
  async function worker() {
    while (next < types.length) {
      checkSignal(signal);
      const index = next++;
      const type = types[index];
      try {
        const result = await lookupOne(type, signal);
        checkSignal(signal);
        // A response for another query or a labeled sample must not contaminate live ALL.
        if (result.domain !== domain || result.recordType !== type || result.isDemo ||
            result.records.some(record => record.type !== type) ||
            !['success','no_records','partial','nxdomain','timeout','error'].includes(result.status) ||
            (['nxdomain','timeout','error'].includes(result.status) && result.records.length)) {
          const error = new Error('The response does not match the requested live DNS record type and domain.');
          error.code = 'invalid_response';
          throw error;
        }
        outcomes[index] = {type, status:result.status, result, requestError:null};
      } catch (error) {
        checkSignal(signal);
        // A failed transport has no confirmed DNS outcome or history ID.
        const code = typeof error?.code === 'string' ? error.code : 'request_failed';
        outcomes[index] = {type, status:code === 'timeout' ? 'timeout' : 'error', result:null,
          requestError:{code, message:typeof error?.message === 'string' ? error.message : 'The API request failed.', httpStatus:error?.status ?? null}};
      }
    }
  }
  let onAbort;
  const interruption = new Promise((_, reject) => {
    onAbort = () => reject(cancelled());
    signal?.addEventListener('abort', onAbort, {once:true});
  });
  try {
    await Promise.race([Promise.all(Array.from({length:Math.min(ALL_CONCURRENCY, types.length)}, worker)), interruption]);
    checkSignal(signal);
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }
  const records = outcomes.flatMap(entry => entry.result?.records ?? []);
  const successful = outcomes.filter(entry => entry.status === 'success').length;
  const empty = outcomes.filter(entry => entry.status === 'no_records').length;
  const failed = outcomes.length - successful - empty;
  const hasCompleted = outcomes.some(entry => completed(entry.status));
  const status = failed === 0 ? (records.length ? 'success' : 'no_records') :
    hasCompleted || records.length || outcomes.some(entry=>entry.status==='partial') ? 'partial' :
    outcomes.every(entry => entry.status === 'nxdomain') ? 'nxdomain' :
    outcomes.every(entry => entry.status === 'timeout') ? 'timeout' : 'error';
  return {
    id:null, historyId:null, historyIds:outcomes.flatMap(entry => entry.result?.historyId == null ? [] : [entry.result.historyId]),
    query:null, backendStatus:null, httpStatus:null, analysis:null, error:null,
    reportedRecordCount:null, reportedTTL:null, domain, recordType:'ALL', status,
    durationMs:null, elapsedMs:Math.max(0, now()-start),
    resolver:{name:'Per-type details', address:''}, queriedAt:null, records,
    recordStatus:Object.fromEntries(outcomes.map(entry => [entry.type, {status:entry.status,
      message:entry.requestError?.message || entry.result?.message || ''}])),
    isDemo:false, message:`${successful} returned records; ${empty} returned no records; ${failed} failed or incomplete. Review the individual outcomes below.`,
    aggregation:{concurrency:ALL_CONCURRENCY, successful, empty, failed, outcomes},
  };
}
