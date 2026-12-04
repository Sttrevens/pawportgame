// The household's plan and confirmed servings. No game bowl, DOM or hardware calls.
export const dateKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export const minuteOf = date => date.getHours() * 60 + date.getMinutes();
export const timeMinute = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const round = n => Math.round(n * 1000) / 1000;
const sum = xs => xs.reduce((a, b) => a + b, 0);
const copy = value => JSON.parse(JSON.stringify(value));
export const defaultPlan = () => ({
  meals: [{ time: '08:00', portions: 2 }, { time: '14:00', portions: 2 }, { time: '20:00', portions: 2 }],
  roles: ['main', 'extra', 'extra'], extraLimit: 1, portionMs: 6000
});
const newDay = (plan, now) => ({ date: dateKey(now), plan: copy(plan), records: [], water: null, settled: false, reward: 0, bonus: 0 });
export function newCare(now = new Date(), demo = false) {
  const plan = defaultPlan();
  return { configured: demo, plan, nextPlan: null, day: newDay(plan, now), totalEarned: 0, streak: 0, lastSuccess: '', lastSettlement: null, pending: null };
}
export function validatePlan(plan) {
  if (!plan || !Array.isArray(plan.meals) || !plan.meals.length || plan.meals.length > 6) return false;
  if (!plan.meals.every(m => /^([01]\d|2[0-3]):[0-5]\d$/.test(m.time) && Number.isFinite(m.portions) && m.portions >= 0.25 && m.portions <= 6 && m.portions * 4 % 1 === 0)) return false;
  if (new Set(plan.meals.map(m => m.time)).size !== plan.meals.length) return false;
  const total = sum(plan.meals.map(m => m.portions));
  return total <= 12 && Array.isArray(plan.roles) && plan.roles.length === 3 && plan.roles.includes('main') && plan.roles.every(r => ['main', 'extra', 'off'].includes(r)) &&
    Number.isFinite(plan.extraLimit) && plan.extraLimit >= 0 && plan.extraLimit < total && Number.isFinite(plan.portionMs) && plan.portionMs >= 1000 && plan.portionMs <= 30000;
}
export function setPlan(care, plan, now) {
  if (!validatePlan(plan)) return 'invalid_plan';
  if (care.pending) return 'pending';
  const next = copy(plan);
  next.meals.sort((a, b) => a.time.localeCompare(b.time));
  care.configured = true;
  // Once a day has activity its targets stay fixed; edits take effect tomorrow.
  if (care.day.records.length || care.day.water || care.day.settled) { care.nextPlan = next; return 'tomorrow'; }
  care.plan = next; care.day = newDay(next, now); care.nextPlan = null;
  return 'today';
}
export function progress(care) {
  const d = care.day, p = d.plan;
  const total = sum(p.meals.map(m => m.portions));
  const amounts = p.meals.map((_, i) => round(sum(d.records.filter(r => r.meal === i).map(r => r.amount))));
  const served = round(sum(d.records.map(r => r.amount)));
  const main = round(sum(d.records.filter(r => r.role === 'main').map(r => r.amount)));
  const extra = round(sum(d.records.filter(r => r.role === 'extra').map(r => r.amount)));
  const mainTarget = total - p.extraLimit;
  const timely = sum(d.records.map(r => r.amount * (r.onTime ? 1 : 0.8)));
  const score = Math.min(100, Math.round(50 * Math.min(1, timely / total) + 30 * Math.min(1, main / mainTarget) + (d.water ? 20 : 0)));
  const mealsDone = amounts.every((a, i) => a >= p.meals[i].portions - 0.001);
  return { total, amounts, served, main, extra, mainTarget, left: round(Math.max(0, total - served)), extraLeft: round(Math.max(0, p.extraLimit - extra)), score, complete: mealsDone && Boolean(d.water) && main >= mainTarget - 0.001 };
}
// Both meal reminders and manual water care are tasks with a due time and completion.
export function tasks(care, now) {
  const p = progress(care), plan = care.day.plan;
  return [
    ...plan.meals.map((m, i) => ({ id: 'meal-' + i, kind: 'meal', time: m.time, amount: p.amounts[i], target: m.portions, done: p.amounts[i] >= m.portions - 0.001 })),
    { id: 'water', kind: 'water', time: plan.meals[0].time, done: Boolean(care.day.water) }
  ].map(t => ({ ...t, due: !t.done && minuteOf(now) >= timeMinute(t.time) }));
}
export function offer(care, kind, now) {
  if (!care.configured) return { reason: 'setup' };
  if (care.pending) return { reason: 'pending' };
  const p = progress(care), plan = care.day.plan, role = plan.roles[kind];
  if (!role || role === 'off') return { reason: 'food_off' };
  if (p.left < 0.001) return { reason: 'daily_limit' };
  const meal = tasks(care, now).findIndex(t => t.kind === 'meal' && t.due);
  if (meal < 0) return { reason: 'not_due' };
  const amount = round(Math.min(1, p.left, plan.meals[meal].portions - p.amounts[meal], role === 'extra' ? p.extraLeft : Infinity));
  if (amount < 0.001) return { reason: 'extra_limit' };
  return { kind, role, meal, amount, durationMs: Math.round(amount * plan.portionMs), leftAfter: round(p.left - amount) };
}
export function recordServing(care, record, amount, now, source = 'device') {
  if (care.day.records.some(r => r.id === record.id)) return false;
  if (amount > 0) care.day.records.push({ id: record.id, kind: record.kind, role: record.role, meal: record.meal, amount: round(Math.min(record.amount, amount)), at: record.at, minute: record.minute, onTime: record.minute <= timeMinute(care.day.plan.meals[record.meal].time) + 60, source });
  settle(care, now);
  return true;
}
export function checkWater(care, now) {
  if (care.configured && !care.day.water) care.day.water = now.toISOString();
  return settle(care, now);
}
export function settle(care, now, endOfDay = false) {
  const d = care.day, p = progress(care);
  if (!care.configured || care.pending || d.settled || (!p.complete && !endOfDay)) return 0;
  d.settled = true;
  d.reward = Math.floor(p.score / 5);
  if (p.complete) {
    const previous = new Date(d.date + 'T12:00:00'); previous.setDate(previous.getDate() - 1);
    care.streak = care.lastSuccess === dateKey(previous) ? care.streak + 1 : 1;
    care.lastSuccess = d.date;
    if (care.streak % 3 === 0) d.bonus = 5;
  } else care.streak = 0;
  care.totalEarned += d.reward + d.bonus;
  care.lastSettlement = { date: d.date, score: p.score, reward: d.reward, bonus: d.bonus, complete: p.complete };
  return d.reward + d.bonus;
}
export function advance(care, now) {
  if (care.pending || care.day.date === dateKey(now)) return;
  settle(care, now, true);
  if (care.nextPlan) { care.plan = care.nextPlan; care.nextPlan = null; }
  care.day = newDay(care.plan, now);
}
