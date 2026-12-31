import {bjDay} from '../report-cycle.js';

// A basic POST costs one credit. Count attempts, even when the reply is lost.
// The account is shared. Its free tier also enforces a hard monthly stop.
export const DAILY_LIMIT = 30;
const ledger = '/contents/tavily-daily.json';
const integer = n => Number.isSafeInteger(n) && n >= 0;

export async function freeCredits(apiKey, fetcher = fetch, signal) {
  const timeout = AbortSignal.timeout(6000);
  const response = await fetcher('https://api.tavily.com/usage', {
    headers: {Authorization: 'Bearer ' + apiKey}, redirect: 'error',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout
  });
  if (!response.ok) throw Error('usage-unavailable');
  const {account, key} = await response.json();
  if (!account || !key || !integer(account.plan_limit) || !integer(account.plan_usage) ||
      account.plan_limit > 1000 || account.paygo_usage !== 0 ||
      !/^(researcher|free)$/i.test(account.current_plan || '')) throw Error('free-plan-unconfirmed');
  let available = account.plan_limit - account.plan_usage;
  if (key.limit != null && key.limit !== -1) {
    if (!integer(key.limit) || !integer(key.usage)) throw Error('key-limit-unconfirmed');
    available = Math.min(available, key.limit - key.usage);
  }
  return Math.max(0, available);
}

// Use the data branch, independent of report rollovers, saved browser state and
// scan checkpoints. A conditional write MUST succeed before each external POST.
// A lost write response can waste a slot, never authorize a duplicate request.
export function createTavilyBudget({request, branch, apiKey, clock = Date.now, fetcher = fetch}) {
  const key = String(apiKey || '').trim();
  let day, used, sha, available, blocked, tail = Promise.resolve();
  let sent = 0, skipped = 0;
  const skip = reason => { skipped++; throw Object.assign(Error('Tavily 已转免费备用检索'), {code:'quota-skip', reason}); };
  async function load(dayNow) {
    let file;
    try {
      file = await request(ledger + '?ref=' + encodeURIComponent(branch) + '&fresh=' + crypto.randomUUID());
    } catch (error) {
      if (error.status !== 404) throw error;
      // An existing file cannot be overwritten without its current blob SHA.
      return {used:0, sha:null};
    }
    if (!file?.sha || file.encoding !== 'base64') throw Error('invalid-ledger');
    const entry = JSON.parse(Buffer.from(file.content, 'base64').toString('utf8'));
    if (entry.version !== 1 || !/^\d{4}-\d{2}-\d{2}$/.test(entry.day) ||
        entry.day > dayNow || !integer(entry.used) || entry.used > DAILY_LIMIT) throw Error('invalid-ledger');
    return {used: entry.day === dayNow ? entry.used : 0, sha:file.sha};
  }
  async function reserve(signal) {
    const today = bjDay(clock());
    if (day !== today) {
      day = today;
      used = sha = available = undefined;
      blocked = !key ? 'missing-key' : !branch || !request ? 'missing-store' : '';
    }
    if (blocked) return skip(blocked);
    if (signal?.aborted) return skip('aborted');
    try {
      if (used === undefined) ({used, sha} = await load(day));
      if (used >= DAILY_LIMIT) return skip(blocked = 'daily-limit');
      if (available === undefined) {
        try { available = await freeCredits(key, fetcher, signal); }
        catch { return skip(blocked = 'usage-unconfirmed'); }
      }
      if (available <= 0) return skip(blocked = 'monthly-limit');
      if (signal?.aborted || day !== bjDay(clock())) return skip('expired');
      const entry = {version:1, day, used:used + 1};
      const result = await request(ledger, 'PUT', {
        message:'Reserve free search credit', branch, ...(sha ? {sha} : {}),
        content:Buffer.from(JSON.stringify(entry)).toString('base64')
      });
      if (!result?.content?.sha || !result?.commit?.sha) throw Error('unconfirmed');
      sha = result.content.sha;
      used = entry.used;
      available--;
    } catch (error) {
      if (error.code === 'quota-skip') throw error;
      return skip(blocked = 'ledger-unconfirmed');
    }
    if (signal?.aborted || day !== bjDay(clock())) return skip('expired');
    return day;
  }
  function take(signal) {
    const next = tail.then(() => reserve(signal));
    tail = next.catch(() => {});
    return next;
  }
  return {
    async search(url, options, send) {
      if (url !== 'https://api.tavily.com/search' || options.method !== 'POST' ||
          JSON.parse(options.body).search_depth !== 'basic') return skip('invalid-request');
      const booked = await take(options.signal);
      if (options.signal?.aborted || booked !== bjDay(clock())) return skip('expired');
      sent++;
      const response = await send(url, {...options, redirect:'error', headers:{
        'Content-Type':'application/json', 'X-Client-Source':'fjd-brand-watch', Authorization:'Bearer '+key
      }});
      if ([401,403,429,432,433].includes(response.status)) blocked = 'service-limit';
      return response;
    },
    summary: () => ({day, limit:DAILY_LIMIT, reserved:used, sent, skipped, reason:blocked || undefined})
  };
}
