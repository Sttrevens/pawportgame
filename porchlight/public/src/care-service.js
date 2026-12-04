import * as C from './care.js';

// The same care ledger on desktop and iOS; only persistence belongs to the host.
export function createCareService(saved, save, scopeOf) {
  const persist = () => save(JSON.stringify(saved));
  const entry = () => {
    const scope = scopeOf();
    if (!saved.scopes[scope]) saved.scopes[scope] = { care: C.newCare(new Date(), scope === 'simulator'), clock: { days: 0, minutes: null } };
    return saved.scopes[scope];
  };
  const now = () => {
    const date = new Date(), clock = entry().clock;
    if (scopeOf() === 'simulator') {
      date.setDate(date.getDate() + clock.days);
      if (clock.minutes !== null) date.setHours(Math.floor(clock.minutes / 60), clock.minutes % 60, 0, 0);
    }
    return date;
  };
  const state = () => entry().care;
  async function snapshot() {
    const care = state(), before = care.day.date;
    C.advance(care, now());
    if (care.day.date !== before) await persist();
    return { scope: scopeOf(), now: now().toISOString(), minute: C.minuteOf(now()), care };
  }
  async function action(kind, body) {
    await snapshot();
    const care = state();
    let result;
    if (kind === 'plan') {
      result = C.setPlan(care, body, now());
      if (!['today', 'tomorrow'].includes(result)) return { error: result };
    } else if (kind === 'water') C.checkWater(care, now());
    else if (kind === 'manual') {
      const offered = C.offer(care, body.kind, now());
      if (offered.reason) return { error: offered.reason };
      if (typeof body.id !== 'string' || !Number.isFinite(body.amount) || body.amount <= 0 || body.amount > offered.amount) return { error: 'invalid_confirmation' };
      C.recordServing(care, { ...offered, id: body.id, at: now().toISOString(), minute: C.minuteOf(now()) }, body.amount, now(), 'manual');
    }
    else if (kind === 'resolve') {
      const pending = care.pending;
      if (!pending || body.id !== pending.id || !Number.isFinite(body.amount) || body.amount < 0 || body.amount > pending.amount) return { error: 'invalid_confirmation' };
      if (!pending.uncertain) return { error: 'pending' };
      care.pending = null;
      C.recordServing(care, pending, body.amount, now(), 'manual');
    } else if (kind === 'clock' && scopeOf() === 'simulator' && !care.pending) {
      if (body.tomorrow) entry().clock.days += 1;
      if (body.minutes === null || Number.isInteger(body.minutes) && body.minutes >= 0 && body.minutes < 1440) entry().clock.minutes = body.minutes;
      C.advance(care, now());
    } else return { error: 'invalid_action' };
    await persist();
    return { ...(await snapshot()), result };
  }
  async function begin(body) {
    await snapshot();
    const care = state(), pending = care.pending;
    if (!/^[a-f\d]{32}$/i.test(body.requestId || '') || !Number.isInteger(body.channel) || body.channel < 1 || body.channel > 3 || !Number.isInteger(body.durationMs) || body.durationMs < 1000 || body.durationMs > 30000 || typeof body.bootId !== 'string') return { error: 'invalid_parameters' };
    const recorded = care.day.records.find(r => r.id === body.requestId);
    if (recorded) return { replay: true, requestId: recorded.id, active: false, result: 'completed' };
    if (pending) {
      return pending.id === body.requestId && pending.bootId === body.bootId && pending.durationMs === body.durationMs && pending.kind + 1 === body.channel ? {} : { error: 'pending' };
    }
    const offered = C.offer(care, body.channel - 1, now());
    if (offered.reason) return { error: offered.reason };
    if (body.durationMs > offered.durationMs) return { error: 'portion_limit' };
    care.pending = { ...offered, id: body.requestId, bootId: body.bootId, durationMs: body.durationMs, amount: body.durationMs / care.day.plan.portionMs, at: now().toISOString(), minute: C.minuteOf(now()), begunAt: Date.now(), progress: 0, uncertain: false };
    await persist();
    return {};
  }
  async function observe(status, data, posting = false) {
    const care = state(), pending = care.pending;
    if (!pending) return;
    if (posting && status >= 400 && status < 500 || posting && status === 503) {
      care.pending = null; await persist(); return;
    }
    if (status !== 200 || data.requestId !== pending.id || data.bootId && data.bootId !== pending.bootId) {
      if (Date.now() - pending.begunAt > pending.durationMs + 8000) pending.uncertain = true;
      await persist(); return;
    }
    if (data.active) {
      pending.progress = Math.max(pending.progress, Math.min(1, 1 - data.remainingMs / pending.durationMs));
      pending.uncertain = false;
    } else if (['completed', 'stopped'].includes(data.result)) {
      care.pending = null;
      C.recordServing(care, pending, pending.amount * (data.result === 'completed' ? 1 : pending.progress), now());
    } else pending.uncertain = true;
    await persist();
  }
  return { snapshot, action, begin, observe, pending: () => state().pending };
}
