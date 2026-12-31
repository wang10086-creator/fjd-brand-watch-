import {createHmac} from 'node:crypto';
import {addDay,bjDay,cycleAt} from '../report-cycle.js';

// One basic POST costs one credit. Reservations survive timeouts, restarts
// and missing responses. No POST before an acknowledged conditional write.
export const DAILY_LIMIT = 35;
const MONTHLY_LIMIT = 1000;
const TTL = 15 * 60000;
const REFRESH_BUFFER = 2 * 60000;
const ledger = '/contents/tavily-daily.json';
const integer = n => Number.isSafeInteger(n) && n >= 0;
const validDay = day => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && addDay(day,0) === day;
const period = now => {
  const day = bjDay(now);
  return {day,month:day.slice(0,7),cycleDay:cycleAt(now).day};
};
const isCurrent = (frame,now) => frame.day === bjDay(now) && frame.cycleDay === cycleAt(now).day;
// Leave room for the ledger round-trip, both locally and after a handoff.
const fresh = (time,now) => integer(time) && time <= now && now - time < TTL - REFRESH_BUFFER;

function overrideLimit(override) {
  if (override == null || override === '') return DAILY_LIMIT;
  const cap = Number(override);
  return integer(cap) ? Math.min(DAILY_LIMIT,cap) : 0;
}

export function dailyQuota(day, available, override) {
  if (!validDay(day) || !integer(available) || !available) return 0;
  const [year,month,date] = day.split('-').map(Number);
  const daysLeft = new Date(Date.UTC(year,month,0)).getUTCDate() - date + 1;
  return Math.min(overrideLimit(override),Math.max(1,Math.floor(available / daysLeft)));
}

export async function freeCredits(apiKey, fetcher = fetch, signal) {
  const timeout = AbortSignal.timeout(6000);
  const response = await fetcher('https://api.tavily.com/usage', {
    headers: {Authorization: 'Bearer ' + apiKey}, redirect: 'error',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout
  });
  if (!response.ok) throw Error('usage-unavailable');
  const {account,key} = await response.json();
  if (!account || !key || typeof key !== 'object' || Array.isArray(key) ||
      !integer(account.plan_limit) || !integer(account.plan_usage) ||
      account.plan_limit > MONTHLY_LIMIT || account.paygo_usage !== 0 || account.paygo_enabled === true ||
      typeof account.current_plan !== 'string' || !/^(researcher|free)$/i.test(account.current_plan)) throw Error('free-plan-unconfirmed');
  let available = account.plan_limit - account.plan_usage;
  if (key.limit != null && key.limit !== -1) {
    if (!integer(key.limit) || !integer(key.usage)) throw Error('key-limit-unconfirmed');
    available = Math.min(available, key.limit - key.usage);
  }
  return Math.max(0,available);
}

function counters(entry,frame) {
  const {day,month,cycleDay} = frame;
  const result = {...frame, usedToday:0, usedInCycle:0, monthUsed:0};
  if (!entry) return result;
  if (!validDay(entry.day) || entry.day > day) throw Error('invalid-ledger');
  if (entry.version === 1) {
    if (!integer(entry.used) || entry.used > 30) throw Error('invalid-legacy-ledger');
    // V1 had no time of day. Attribute all possible overlap to this cycle.
    if (entry.day === day) result.usedToday = entry.used;
    if (entry.day === day || addDay(entry.day,1) === cycleDay) result.usedInCycle = entry.used;
    if (entry.day.slice(0,7) === month) result.monthUsed = entry.used;
    return result;
  }
  if (entry.version !== 2 || entry.month !== entry.day.slice(0,7) ||
      ![entry.day,addDay(entry.day,1)].includes(entry.cycleDay) || entry.cycleDay > cycleDay ||
      ![entry.usedToday,entry.usedInCycle,entry.cycleLimit].every(n=>integer(n) && n <= DAILY_LIMIT) ||
      entry.usedInCycle > entry.cycleLimit ||
      entry.dailyCap !== undefined && (!integer(entry.dailyCap) || entry.dailyCap > DAILY_LIMIT) ||
      !integer(entry.monthUsed ?? entry.usedToday) || (entry.monthUsed ?? entry.usedToday) < entry.usedToday ||
      (entry.monthUsed ?? entry.usedToday) > MONTHLY_LIMIT ||
      entry.monthlyAvailable !== undefined && (!integer(entry.monthlyAvailable) || entry.monthlyAvailable + (entry.monthUsed ?? entry.usedToday) > MONTHLY_LIMIT))
    throw Error('invalid-ledger');
  if (entry.day === day) {
    result.usedToday = entry.usedToday;
    result.dailyCap = entry.dailyCap;
  }
  if (entry.cycleDay === cycleDay) {
    result.usedInCycle = entry.usedInCycle;
    result.cycleLimit = entry.cycleLimit;
  }
  if (entry.month === month) {
    result.monthUsed = entry.monthUsed ?? entry.usedToday;
    result.monthlyAvailable = entry.monthlyAvailable;
  }
  return result;
}

export function createTavilyBudget({request,branch,apiKey,clock=Date.now,fetcher=fetch,
  capOverride=process.env.FJD_TAVILY_DAILY_CAP_OVERRIDE}) {
  const key = String(apiKey || '').trim();
  const hardCap = overrideLimit(capOverride);
  let view = {}, sha, entry, checked, blocked, tail = Promise.resolve();
  let sent = 0, skipped = 0;
  // The shared ledger carries a bounded, key-specific cache, never raw usage
  // responses or secrets. A cache miss/rotation requires a new /usage check.
  const stamp = r => createHmac('sha256',key).update(JSON.stringify([
    'fjd-usage-v2',branch,r.month,r.monthUsed,r.monthlyAvailable,r.usageAt
  ])).digest('base64url');
  function stop(reason) {
    blocked = reason;
    view.remaining = 0;
    return 0;
  }
  async function load() {
    let file;
    try {
      file = await request(ledger+'?ref='+encodeURIComponent(branch)+'&fresh='+crypto.randomUUID());
    } catch (e) {
      if (e.status !== 404 || sha) throw e;
      entry = null;
      return;
    }
    if (!file?.sha || file.encoding !== 'base64') throw Error('invalid-ledger');
    entry = JSON.parse(Buffer.from(file.content,'base64').toString('utf8'));
    if (!entry || typeof entry !== 'object') throw Error('invalid-ledger');
    sha = file.sha;
  }
  async function allowance(frame, now, signal) {
    if (!checked || checked.month !== frame.month || !fresh(checked.at,now)) {
      if (entry?.month === frame.month && fresh(entry.usageAt,now) &&
          integer(entry.monthlyAvailable) && entry.usageStamp === stamp(entry)) {
        checked = {month:frame.month, at:entry.usageAt, credits:entry.monthlyAvailable, used:frame.monthUsed};
      } else {
        const credits = await freeCredits(key,fetcher,signal);
        checked = {month:frame.month, at:now, credits, used:frame.monthUsed};
      }
    }
    if (frame.monthUsed < checked.used) throw Error('stale-ledger');
    // Deduct every intervening booking, including those of a competing job.
    return Math.max(0,Math.min(MONTHLY_LIMIT-frame.monthUsed,
      checked.credits - (frame.monthUsed-checked.used),
      entry?.month === frame.month ? entry.monthlyAvailable ?? MONTHLY_LIMIT : MONTHLY_LIMIT));
  }
  async function plan(reserve,signal) {
    const now = clock();
    if (!isCurrent(view,now)) {
      view = {...period(now),remaining:0};
      blocked = !key ? 'missing-key' : !branch || !request ? 'missing-store' : !hardCap ? 'daily-limit' : '';
      entry = undefined;
    }
    if (blocked || signal?.aborted) return 0;
    for (let retry=0; retry<=2; retry++) {
      if (entry === undefined) await load();
      view = {...counters(entry,period(now)),remaining:0};
      if (view.monthUsed >= MONTHLY_LIMIT || view.monthlyAvailable === 0) return stop('monthly-limit');
      if (view.usedToday >= Math.min(hardCap,view.dailyCap ?? DAILY_LIMIT) ||
          view.usedInCycle >= Math.min(hardCap,view.cycleLimit ?? DAILY_LIMIT)) return stop('daily-limit');
      // If the worker was suspended during verification, refresh once before
      // calculating limits. Age alone must never block the next reservation.
      let verifiedAt = clock();
      for (let attempt=0; attempt<2; attempt++) {
        if (signal?.aborted || !isCurrent(view,verifiedAt)) return 0;
        try { view.monthlyAvailable = await allowance(view,verifiedAt,signal); }
        catch { return stop('usage-unconfirmed'); }
        verifiedAt = clock();
        if (fresh(checked.at,verifiedAt)) break;
      }
      if (signal?.aborted || !isCurrent(view,verifiedAt) || !fresh(checked.at,verifiedAt)) return 0;
      if (!view.monthlyAvailable) return stop('monthly-limit');
      // Fix today's share once, rather than dividing the already-debited
      // allowance again after each reservation. The cycle lock survives midnight.
      view.dailyCap = Math.min(hardCap,view.dailyCap ?? dailyQuota(view.day,view.monthlyAvailable));
      view.cycleLimit = Math.min(hardCap,view.cycleLimit ?? view.dailyCap);
      view.remaining = Math.max(0, Math.min(view.monthlyAvailable,
        view.dailyCap-view.usedToday, Math.min(view.dailyCap,view.cycleLimit)-view.usedInCycle));
      if (!view.remaining) return stop('daily-limit');
      if (!reserve) return view.remaining;
      const value = {version:2,day:view.day,month:view.month,cycleDay:view.cycleDay,
        usedToday:view.usedToday+1,usedInCycle:view.usedInCycle+1,monthUsed:view.monthUsed+1,
        dailyCap:view.dailyCap,cycleLimit:view.cycleLimit,monthlyAvailable:view.monthlyAvailable-1,
        usageAt:checked.at,updatedAt:new Date(verifiedAt).toISOString()};
      value.usageStamp = stamp(value);
      let result;
      try {
        result = await request(ledger,'PUT',{
          message:'Reserve free search credit',branch,...(sha ? {sha} : {}),
          content:Buffer.from(JSON.stringify(value)).toString('base64')
        });
      } catch (error) {
        if (error.status !== 409 || retry === 2) throw error;
        entry = undefined;
        continue;
      }
      if (!result?.content?.sha || !result?.commit?.sha) throw Error('unconfirmed');
      sha = result.content.sha;
      entry = value;
      const {usageStamp,usageAt,updatedAt,version,...counts} = value;
      view = {...counts,remaining:view.remaining-1};
      return {day:view.day,cycleDay:view.cycleDay};
    }
  }
  function access(reserve,signal) {
    const next = tail.then(()=>plan(reserve,signal)).catch(()=>stop('ledger-unconfirmed'));
    tail = next;
    return next;
  }
  function skip(reason) {
    skipped++;
    throw Object.assign(Error('Tavily 已转免费备用检索'),{code:'quota-skip',reason});
  }
  return {
    remaining: signal => access(false,signal),
    async search(url,options,send) {
      let body;
      try { body = JSON.parse(options.body); } catch { return skip('invalid-request'); }
      if (url !== 'https://api.tavily.com/search' || options.method !== 'POST' ||
          body?.search_depth !== 'basic' || body.auto_parameters ||
          (body.max_results != null && (!integer(body.max_results) || body.max_results<1 || body.max_results>10))) return skip('invalid-request');
      const payload = JSON.stringify(body);
      const booked = await access(true,options.signal);
      if (!booked) return skip(blocked || (options.signal?.aborted?'aborted':'expired'));
      // Cache expiry governs the next booking, not a confirmed CAS debit.
      if (options.signal?.aborted || !isCurrent(booked,clock())) return skip('expired');
      sent++;
      const response = await send(url,{method:'POST',body:payload,signal:options.signal,redirect:'error',headers:{
        'Content-Type':'application/json','X-Client-Source':'fjd-brand-watch',Authorization:'Bearer '+key
      }});
      if ([401,403,429,432,433].includes(response.status)) stop('service-limit');
      return response;
    },
    summary: () => ({...view,limit:view.dailyCap ?? hardCap,reserved:view.usedToday,
      sent,skipped,reason:blocked || undefined})
  };
}
