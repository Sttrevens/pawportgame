import * as C from './care.js';
import { careUI as T, foods } from './copy.js';
import { makeRequestId } from './device.js';
const foodNames = Object.values(foods).map(f => f.name);
const amount = n => String(Math.round(n * 100) / 100);
export function careDate(data) {
  const date = new Date(data.care.day.date + 'T00:00:00');
  date.setMinutes(data.minute);
  return date;
}
export function careHint(data) {
  if (!data) return T.loading;
  const care = data.care;
  if (!care.configured) return T.setup;
  if (care.pending) return T.pending;
  if (C.progress(care).complete) return T.completed;
  const tasks = C.tasks(care, careDate(data));
  const due = tasks.find(t => t.due);
  if (due) return due.kind === 'water' ? T.waterDue : `${T.meal(due.time)}, ${T.due.toLowerCase()}`;
  const next = tasks.find(t => !t.done && t.kind === 'meal');
  return next ? T.next(next.time) : T.waterDue;
}
export function todayView({ h, data, selected, select, serve, stop, serving, action, edit, busy, error }) {
  if (!data) return [h('p', {}, error || T.loading)];
  const care = data.care, p = C.progress(care), offered = C.offer(care, selected, careDate(data));
  const taskRows = C.tasks(care, careDate(data)).map(task => h('div', { class: 'care-task' },
    h('span', { class: 'care-check ' + (task.done ? 'done' : '') }, task.done ? '✓' : '○'),
    h('div', {}, h('b', {}, task.kind === 'water' ? T.water : T.meal(task.time)),
      h('small', {}, task.kind === 'water' ? (task.done ? T.manualNote : T.waterNote) : T.progress(amount(task.amount), amount(task.target)))),
    task.kind === 'water' && !task.done
      ? h('button', { class: 'keep', type: 'button', disabled: busy || !care.configured, onclick: () => action('water') }, T.waterButton)
      : h('span', { class: 'care-tag ' + (task.due ? 'due' : '') }, task.done ? T.done : task.due ? T.due : T.later)));
  const controls = [];
  if (serving || care.pending) {
    controls.push(h('p', {}, care.pending?.uncertain ? T.uncertain : T.pouring));
    if (care.pending?.uncertain) {
      const input = h('input', { type: 'number', min: 0, max: care.pending.amount, step: 0.001, value: amount(care.pending.amount), 'aria-label': T.confirm });
      controls.push(h('div', { class: 'inline' }, input, h('button', { class: 'go', type: 'button', disabled: busy, onclick: () => action('resolve', { id: care.pending.id, amount: Number(input.value) }) }, T.confirm)));
    } else controls.push(h('button', { class: 'go', type: 'button', onclick: stop }, T.stop));
  } else {
    controls.push(h('div', { class: 'care-foods' }, foodNames.map((name, kind) => h('button', { type: 'button', 'aria-pressed': kind === selected, onclick: () => select(kind) }, name,
      h('small', {}, care.day.plan.roles[kind] === 'main' ? T.mainRole : care.day.plan.roles[kind] === 'extra' ? T.extraRole : T.offRole)))));
    if (offered.reason) controls.push(h('p', { class: 'hint' }, T.blocks[offered.reason]));
    else {
      controls.push(h('p', { class: 'care-preview' }, T.preview(amount(offered.amount), foodNames[selected], amount(offered.leftAfter))));
      controls.push(h('div', { class: 'care-actions' },
        h('button', { class: 'go', type: 'button', disabled: busy || offered.durationMs < 1000, onclick: () => serve(selected, offered) }, T.serve(offered.amount)),
        h('button', { class: 'plain', type: 'button', disabled: busy, onclick: () => action('manual', { kind: selected, amount: offered.amount, id: makeRequestId() }) }, T.manual)));
      if (offered.durationMs < 1000) controls.push(h('p', { class: 'hint' }, T.blocks.small));
    }
  }
  const records = care.day.records.slice(-6).reverse().map(r => h('li', {}, `${foodNames[r.kind]}, ${amount(r.amount)} at ${r.minute === undefined ? new Date(r.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : String(Math.floor(r.minute / 60)).padStart(2, '0') + ':' + String(r.minute % 60).padStart(2, '0')}`, h('small', {}, r.source === 'manual' ? T.manualNote : T.deviceSource)));
  return [
    h('section', { class: 'care-summary' }, h('h3', {}, busy ? T.updating : careHint(data)), h('p', {}, T.progress(amount(p.served), amount(p.total))),
      h('div', { class: 'care-meter' }, h('i', { style: `width:${p.score}%` })),
      h('p', {}, care.day.settled ? T.earnings(care.day.reward, care.day.bonus) : T.estimate(p.score)), h('small', {}, T.rhythm(care.streak))),
    !care.configured && h('div', { class: 'field' }, h('p', {}, T.realSetup), h('button', { class: 'go', type: 'button', onclick: edit }, T.setup)),
    h('section', { class: 'care-tasks' }, taskRows),
    h('section', { class: 'field' }, h('h3', {}, T.balance), h('p', { class: 'hint' }, `${T.main(amount(p.main), amount(p.mainTarget))}. ${T.extra(amount(p.extraLeft))}.`), controls,
      error && h('p', { class: 'warn', role: 'status' }, error)),
    h('section', { class: 'field' }, h('p', { class: 'hint' }, T.configured), h('p', { class: 'hint' }, T.rewardHint),
      h('button', { class: 'plain', type: 'button', onclick: edit }, T.edit), care.nextPlan && h('p', { class: 'hint' }, T.tomorrow)),
    h('details', { class: 'care-history' }, h('summary', {}, T.history), records.length ? h('ul', {}, records) : h('p', {}, T.emptyHistory))
  ].filter(Boolean);
}
export function planView({ h, data, save }) {
  const plan = data.care.nextPlan || data.care.plan;
  const form = h('form', { class: 'care-plan' });
  const rows = h('div', { class: 'care-plan-rows' });
  const makeRow = meal => {
    const row = h('div', { class: 'care-plan-row' });
    row.append(h('input', { type: 'time', value: meal.time, required: true, 'aria-label': T.mealTime }),
      h('input', { type: 'number', value: meal.portions, min: 0.25, max: 6, step: 0.25, required: true, 'aria-label': T.mealSize }),
      h('button', { class: 'plain', type: 'button', onclick: () => { if (rows.children.length > 1) row.remove(); } }, T.remove));
    return row;
  };
  rows.append(...plan.meals.map(makeRow));
  const roles = plan.roles.map((role, i) => {
    const select = h('select', { 'aria-label': foodNames[i] });
    for (const [value, label] of [['main', T.mainRole], ['extra', T.extraRole], ['off', T.offRole]]) select.append(h('option', { value, selected: value === role }, label));
    return select;
  });
  const extra = h('input', { type: 'number', value: plan.extraLimit, min: 0, max: 11.75, step: 0.25, required: true, id: 'plan-extra' });
  const seconds = h('input', { type: 'number', value: plan.portionMs / 1000, min: 1, max: 30, step: 0.5, required: true, id: 'plan-seconds' });
  const warning = h('p', { class: 'warn', role: 'status' });
  const submit = h('button', { type: 'submit', class: 'go' }, T.save);
  form.append(h('p', { class: 'soft' }, data.scope === 'simulator' ? T.example : T.planHint),
    h('section', { class: 'field' }, rows, h('button', { class: 'plain', type: 'button', onclick: () => { if (rows.children.length < 6) rows.append(makeRow({ time: '12:00', portions: 1 })); } }, T.addMeal), h('p', { class: 'hint' }, T.minuteNote)),
    h('section', { class: 'field' }, h('p', { class: 'hint' }, T.roleHint), ...roles.map((select, i) => h('label', { class: 'care-role' }, foodNames[i], select))),
    h('section', { class: 'field' }, h('label', { for: 'plan-extra' }, T.extraLabel), extra, h('label', { for: 'plan-seconds' }, T.portionLabel), seconds),
    warning, submit);
  form.onsubmit = async event => {
    event.preventDefault();
    const next = { meals: [...rows.children].map(row => ({ time: row.children[0].value, portions: Number(row.children[1].value) })), roles: roles.map(select => select.value), extraLimit: Number(extra.value), portionMs: Number(seconds.value) * 1000 };
    if (!C.validatePlan(next)) { warning.textContent = T.invalidPlan; return; }
    submit.disabled = true;
    if (!await save(next)) { warning.textContent = T.offline; submit.disabled = false; }
  };
  return [form];
}
