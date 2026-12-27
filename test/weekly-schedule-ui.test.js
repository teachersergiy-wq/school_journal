import test from 'node:test';
import assert from 'node:assert/strict';
import { renderWeeklyScheduleSettings } from '../src/weekly-schedule-ui.js';
import { activateSettingsGear } from '../src/settings-ui.js';

class Control {
  constructor(tag, attrs) {
    this.tag = tag; this.attrs = attrs; this.dataset = {};
    for (const [key, value] of Object.entries(attrs)) if (key.startsWith('data-')) this.dataset[key.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = value;
    this.value = attrs.value ?? ''; this.disabled = 'disabled' in attrs; this.listeners = {};
  }
  matches(selector) { return selector.split(',').some((part) => { const m = part.trim().match(/^\[([\w-]+)(?:="([^"]*)")?\]$/); return m && this.attrs[m[1]] !== undefined && (m[2] === undefined || this.attrs[m[1]] === m[2]); }); }
  addEventListener(type, fn) { this.listeners[type] = fn; }
  async fire(type, extra = {}) { return this.listeners[type]?.({ target: this, currentTarget: this, preventDefault() {}, ...extra }); }
  focus() {}
}
class App {
  constructor() { this.nodes = []; this.renders = 0; }
  set innerHTML(html) {
    this.html = html; this.renders++; this.nodes = [];
    for (const match of html.matchAll(/<([a-z]+)\b([^>]*)>/gi)) {
      const attrs = {}; for (const a of match[2].matchAll(/([\w-]+)(?:="([^"]*)")?/g)) attrs[a[1]] = a[2] ?? '';
      this.nodes.push(new Control(match[1].toLowerCase(), attrs));
    }
  }
  querySelector(selector) { return this.nodes.find((node) => node.matches(selector)) ?? null; }
  querySelectorAll(selector) { return this.nodes.filter((node) => selector.split(',').some((part) => { const p=part.trim(); return p.startsWith('[') ? node.matches(p) : p === node.tag; })); }
}
const term = { id: 'term-a', name: 'I семестр', schoolYear: 2026, startsOn: '2026-09-01', endsOn: '2027-01-30' };
const otherTerm = { id: 'term-b', name: 'II семестр', schoolYear: 2026, startsOn: '2027-02-01', endsOn: '2027-06-01' };
const foreignTerm = { id: 'term-c', name: 'I семестр', schoolYear: 2027, startsOn: '2027-09-01', endsOn: '2028-01-30' };
const row = (day, validFrom, journalId = 'j1') => ({ weekday: day, slotNumber: 1, journalId, room: '', validFrom, validTo: null });
function baseRepo(overrides = {}) {
  return {
    async getTerms() { return [term, otherTerm, foreignTerm]; }, async getJournals() { return [{ id:'j1', schoolYear:2026, className:'8-А', subject:'Алгебра' }]; },
    async getWeeklyScheduleForDate() { return [row(1, term.startsOn)]; },
    async getWeeklyScheduleInRange() { return [row(1, term.startsOn)]; },
    async getBellScheduleForYear() { return { slots: [] }; }, async setWeeklySchedule() {}, async generateLessonsPreview() { return []; },
    async getLessonPlanCounts() { return {}; }, async getCalendarDays() { return []; }, ...overrides
  };
}
async function screen(repo, options = {}) { const app = new App(); await renderWeeklyScheduleSettings({ app, repo, onBack() {}, confirmGenerate:()=>true, confirmReplace:()=>true, ...options }); return app; }

test('draft state follows unnamed grid controls and day/term copies until saved or reverted', async () => {
  const app = await screen(baseRepo());
  assert.equal(app.settingsDraftState().dirty, false);
  const form = app.querySelector('[data-weekly-form]');
  const room = app.querySelector('[data-cell-room]');
  room.value = '204';
  await form.fire('input', { target: room });
  assert.equal(app.settingsDraftState().dirty, true);
  room.value = '';
  await form.fire('input', { target: room });
  assert.equal(app.settingsDraftState().dirty, false);
  const journal = app.querySelector('[data-cell-journal]');
  journal.value = 'j2';
  await form.fire('change', { target: journal });
  assert.equal(app.settingsDraftState().dirty, true);
  let navigated = false;
  const leave = (confirm) => activateSettingsGear({ current: 'weekly-settings', ...app.settingsDraftState(),
    confirm, navigate() { navigated = true; } });
  assert.equal(leave(() => false), false);
  assert.equal(navigated, false);
  assert.equal(leave(() => true), true);
  assert.equal(navigated, true);

  const copied = await screen(baseRepo());
  copied.querySelector('[data-copy-from]').value = '1';
  copied.querySelector('[data-copy-to]').value = '2';
  await copied.querySelector('[data-weekly-action="copy-day"]').fire('click');
  assert.equal(copied.settingsDraftState().dirty, true);

  const termCopy = await screen(baseRepo({
    async getWeeklyScheduleInRange(from) { return [row(from === otherTerm.startsOn ? 4 : 1, from)]; },
    async getWeeklyScheduleForDate(date) { return [row(date === otherTerm.startsOn ? 4 : 1, date)]; }
  }));
  termCopy.querySelector('[data-copy-term]').value = otherTerm.id;
  await termCopy.querySelector('[data-weekly-action="copy-term"]').fire('click');
  assert.equal(termCopy.settingsDraftState().dirty, true);
});

test('failed date load disables save and copy actions and handlers cannot write', async () => {
  let writes = 0;
  const app = await screen(baseRepo({ async getWeeklyScheduleForDate() { throw new Error('offline'); }, async setWeeklySchedule() { writes++; } }));
  assert.equal(app.querySelector('[data-weekly-save]').disabled, true);
  assert.equal(app.querySelector('[data-weekly-action="copy-day"]').disabled, true);
  await app.querySelector('[data-weekly-form]').fire('submit');
  await app.querySelector('[data-weekly-action="copy-day"]').fire('click');
  assert.equal(writes, 0);
});

test('weekday version dates are visible and replacement requires confirmation', async () => {
  let writes=0, prompt='';
  const app=await screen(baseRepo({ async getWeeklyScheduleInRange() { return [row(1,'2026-09-01'),row(2,'2026-10-05'),{...row(3,'2026-09-01'),validTo:'2026-11-07'}]; }, async setWeeklySchedule(){writes++;} }), {confirmReplace:(text)=>{prompt=text;return false;}});
  assert.match(app.html,/2026-10-05/); assert.match(app.html,/2026-11-07/);
  await app.querySelector('[data-weekly-form]').fire('submit');
  assert.match(prompt,/2026-10-05/); assert.equal(writes,0);
});

test('copy term reads the latest schedule date and leaves grid unchanged when source is empty', async () => {
  const dates=[]; let calls=0;
  const app=await screen(baseRepo({
    async getWeeklyScheduleInRange(from) { if(from===otherTerm.startsOn) return [row(1,otherTerm.startsOn),row(2,'2027-03-12')]; return [row(1,term.startsOn)]; },
    async getWeeklyScheduleForDate(date) { dates.push(date); if(date==='2027-03-12') return [row(4,date)]; return [row(1,term.startsOn)]; }
  }));
  const source=app.querySelector('[data-copy-term]'); source.value=otherTerm.id;
  await app.querySelector('[data-weekly-action="copy-term"]').fire('click');
  assert.deepEqual(dates,['2026-09-01','2027-03-12']); assert.match(app.html,/Розклад семестру скопійовано/);
  const emptyApp=await screen(baseRepo({ async getWeeklyScheduleInRange(from){return from===otherTerm.startsOn?[]:[row(1,term.startsOn)];}, async setWeeklySchedule(){calls++;} }));
  const gridBefore=emptyApp.html.includes('option value="j1" selected'); emptyApp.querySelector('[data-copy-term]').value=otherTerm.id;
  await emptyApp.querySelector('[data-weekly-action="copy-term"]').fire('click');
  assert.match(emptyApp.html,/Поточну сітку не змінено/); assert.equal(calls,0); assert.equal(emptyApp.html.includes('option value="j1" selected'),gridBefore);
  const optionsStart=emptyApp.html.indexOf('<select data-copy-term>'), optionsEnd=emptyApp.html.indexOf('</select>',optionsStart); const sourceOptions=emptyApp.html.slice(optionsStart,optionsEnd); assert.doesNotMatch(sourceOptions,/value="term-c"/);
});

test('effective date outside the selected term is rejected before schedule load', async () => {
  let dateLoads=0, writes=0;
  const app=await screen(baseRepo({ async getWeeklyScheduleForDate(){dateLoads++; return [row(1,term.startsOn)]; }, async setWeeklySchedule(){writes++;} }));
  const before=dateLoads;
  const input=app.querySelector('[data-effective-from]'); input.value='2026-08-31';
  await input.fire('blur');
  assert.equal(dateLoads,before); assert.match(app.html,/в межах обраного семестру/);
  app.querySelector('[data-effective-from]').value='2026-08-31';
  await app.querySelector('[data-weekly-form]').fire('submit'); assert.equal(writes,0); assert.match(app.html,/в межах обраного семестру/);
});

test('room change does not redraw the screen or detach the save control', async () => {
  const app=await screen(baseRepo());
  const renders=app.renders, save=app.querySelector('[data-weekly-save]');
  const room=app.querySelector('[data-cell-room]'); room.value='204';
  await app.querySelector('[data-weekly-form]').fire('change',{target:room});
  assert.equal(app.renders,renders); assert.equal(app.querySelector('[data-weekly-save]'),save);
});

test('effective date waits for blur or Enter instead of reloading on every change', async () => {
  let loads = 0;
  const app = await screen(baseRepo({ async getWeeklyScheduleForDate(date) { loads++; return [row(1, date)]; } }));
  const input = app.querySelector('[data-effective-from]');
  const renders = app.renders;
  input.value = '2026-10-01';
  await input.fire('change');
  assert.equal(loads, 1);
  assert.equal(app.renders, renders);
  await input.fire('blur');
  assert.equal(loads, 2);
  assert.equal(app.querySelector('[data-effective-from]').value, '2026-10-01');
  const next = app.querySelector('[data-effective-from]');
  next.value = '2026-10-02';
  let prevented = false;
  await next.fire('keydown', { key: 'Enter', preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(loads, 3);
  assert.equal(app.querySelector('[data-effective-from]').value, '2026-10-02');
});

test('a schedule ending on semester end shows no replacement warning or confirmation', async () => {
  let confirmations = 0, saves = 0;
  const app = await screen(baseRepo({
    async getWeeklyScheduleInRange() { return [{ ...row(1, term.startsOn), validTo: term.endsOn }]; },
    async setWeeklySchedule() { saves++; }
  }), { confirmReplace() { confirmations++; return true; } });
  assert.doesNotMatch(app.html, /потрібно підтвердити заміну/);
  await app.querySelector('[data-weekly-form]').fire('submit');
  assert.equal(saves, 1);
  assert.equal(confirmations, 0);
});

test('saving refreshes weekday range state before the next save', async () => {
  let rangeCalls = 0, confirmations = 0, saves = 0;
  const app = await screen(baseRepo({
    async getWeeklyScheduleInRange() {
      rangeCalls++;
      return rangeCalls === 1
        ? [row(1, term.startsOn), row(2, '2026-10-01')]
        : [{ ...row(1, term.startsOn), validTo: term.endsOn }];
    },
    async setWeeklySchedule() { saves++; }
  }), { confirmReplace() { confirmations++; return true; } });
  assert.match(app.html, /2026-10-01/);
  await app.querySelector('[data-weekly-form]').fire('submit');
  assert.equal(confirmations, 1);
  assert.doesNotMatch(app.html, /2026-10-01/);
  assert.doesNotMatch(app.html, /потрібно підтвердити заміну/);
  await app.querySelector('[data-weekly-form]').fire('submit');
  assert.equal(saves, 2);
  assert.equal(confirmations, 1);
});
