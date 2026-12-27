import test from 'node:test';
import assert from 'node:assert/strict';
import { renderAcademicSettings } from '../src/academic-settings-ui.js';

const attrs = (html) => {
  const result = Object.fromEntries([...html.matchAll(/([a-zA-Z][\w-]*)="([^"]*)"/g)].map((match) => [match[1], match[2]]));
  for (const match of html.matchAll(/(?:^|\s)(data-[\w-]+)(?=\s|$)/g)) result[match[1]] ??= '';
  for (const match of html.matchAll(/(?:^|\s)(selected|disabled|readonly)(?=\s|$)/g)) result[match[1]] ??= '';
  return result;
};
const dataset = (values) => Object.fromEntries(Object.entries(values).filter(([key]) => key.startsWith('data-')).map(([key, value]) => [key.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()), value]));

class Control {
  constructor(values = {}) {
    Object.assign(this, { name: '', value: '', disabled: false, readOnly: false, listeners: new Map() }, values);
    this.dataset = dataset(values);
  }
  focus() { this.focused = true; }
  addEventListener(type, handler) {
    const handlers = this.listeners.get(type) ?? [];
    handlers.push(handler);
    this.listeners.set(type, handlers);
  }
  dispatch(type, extra = {}) {
    const event = { currentTarget: this, target: this, preventDefault() {}, ...extra };
    return Promise.all((this.listeners.get(type) ?? []).map((handler) => handler(event)));
  }
  matches(selector) {
    return selector === '[data-settings-year]' && this.dataset.settingsYear !== undefined;
  }
}

class SlotRow {
  constructor(html) {
    const inputs = [...html.matchAll(/<input\b([^>]*)>/g)].map((match) => new Control({ ...attrs(match[1]), ...attrs(match[1]), name: attrs(match[1]).name, value: attrs(match[1]).value }));
    this.inputs = inputs;
  }
  querySelector(selector) { return this.inputs.find((input) => selector.includes(input.name)) ?? null; }
}

class Form extends Control {
  constructor(markup, body) {
    const values = attrs(markup);
    super({ ...values, dataset: dataset(values) });
    this.dataset = dataset(values);
    this.body = body;
    this.elements = {};
    for (const match of body.matchAll(/<input\b([^>]*)>/g)) {
      const parsed = attrs(match[1]);
      const control = new Control({ ...parsed, name: parsed.name ?? '', value: parsed.value ?? '', disabled: /(?:^|\s)disabled(?:\s|$)/.test(match[1]), readOnly: /readonly/.test(match[1]) });
      if (control.name) this.elements[control.name] = control;
    }
    for (const match of body.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/g)) {
      const parsed = attrs(match[1]);
      const options = [...match[2].matchAll(/<option\b([^>]*)>/g)].map((item) => attrs(item[1]));
      const selected = options.find((option) => Object.hasOwn(option, 'selected')) ?? options[0] ?? {};
      const control = new Control({ ...parsed, name: parsed.name ?? '', value: selected.value ?? '' });
      if (control.name) this.elements[control.name] = control;
    }
    this.rows = [...body.matchAll(/<div class="academic-slot-row">([\s\S]*?)<\/div>/g)].map((match) => new SlotRow(match[1]));
  }
  querySelectorAll(selector) { return selector === '.academic-slot-row' ? this.rows : []; }
  querySelector(selector) {
    for (const row of this.rows) { const found = row.querySelector(selector); if (found) return found; }
    return null;
  }
}

class App {
  constructor() { this.forms = []; this.controls = []; this.buttons = []; this.markup = ''; }
  set innerHTML(markup) {
    this.markup = markup;
    this.forms = [...markup.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)].map((match) => new Form(match[1], match[2]));
    this.outsideSelects = [...markup.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/g)].map((match) => {
      const values = attrs(match[1]);
      const options = [...match[2].matchAll(/<option\b([^>]*)>/g)].map((item) => attrs(item[1]));
      const selected = options.find((option) => Object.hasOwn(option, 'selected')) ?? options[0] ?? {};
      return new Control({ ...values, value: selected.value ?? '' });
    }).filter((control) => !control.name);
    this.buttons = [...markup.matchAll(/<button\b([^>]*)>/g)].map((match) => new Control(attrs(match[1])));
  }
  get innerHTML() { return this.markup; }
  querySelectorAll(selector) {
    if (selector === '[data-term-form]') return this.forms.filter((form) => form.dataset.termForm !== undefined);
    if (selector === '[data-calendar-form]') return this.forms.filter((form) => form.dataset.calendarForm !== undefined);
    if (selector === '[data-bell-form]') return this.forms.filter((form) => form.dataset.bellForm !== undefined);
    if (selector === '[data-exception-form]') return this.forms.filter((form) => form.dataset.exceptionForm !== undefined);
    if (selector === '[data-settings-action]') return this.buttons.filter((button) => button.dataset.settingsAction !== undefined);
    if (selector === 'button, input, select') return [...this.buttons, ...this.outsideSelects, ...this.forms.flatMap((form) => Object.values(form.elements))];
    return [];
  }
  querySelector(selector) {
    if (selector === '[data-term-form]') return this.forms.find((form) => form.dataset.termForm !== undefined) ?? null;
    if (selector === '[data-calendar-form]') return this.forms.find((form) => form.dataset.calendarForm !== undefined) ?? null;
    if (selector === '[data-bell-form]') return this.forms.find((form) => form.dataset.bellForm !== undefined) ?? null;
    if (selector === '[data-exception-form]') return this.forms.find((form) => form.dataset.exceptionForm !== undefined) ?? null;
    if (selector === '[data-settings-year]') return this.outsideSelects.find((control) => control.dataset.settingsYear !== undefined) ?? null;
    if (selector === '[data-preview-term]') return this.outsideSelects.find((control) => control.dataset.previewTerm !== undefined) ?? null;
    return null;
  }
}

const formDataFactory = (form) => Object.entries(form.elements).filter(([, control]) => control.name && !control.disabled).map(([key, control]) => [key, control.value]);
const termRows = [
  { id: 'term-one', schoolYear: 2026, number: 1, name: 'Тестовий семестр 1', startsOn: '2026-09-01', endsOn: '2026-12-24' },
  { id: 'term-two', schoolYear: 2026, number: 2, name: 'Тестовий семестр 2', startsOn: '2027-01-11', endsOn: '2027-05-28' },
  { id: 'term-three', schoolYear: 2027, number: 1, name: 'Тестовий семестр 3', startsOn: '2027-09-01', endsOn: '2027-12-24' },
  { id: 'term-four', schoolYear: 2027, number: 2, name: 'Тестовий семестр 4', startsOn: '2028-01-10', endsOn: '2028-05-26' }
];
const slot = (startsAt, endsAt) => [{ number: 1, startsAt, endsAt }];

const makeRepo = (overrides = {}) => ({
  async getTerms() { return termRows; },
  async getCalendarDays() { return []; },
  async getBellExceptions() { return []; },
  async getBellScheduleForYear(year) { return { terms: termRows.filter((term) => term.schoolYear === year), slots: year === 2027 ? slot('09:00', '09:45') : slot('08:30', '09:15') }; },
  async saveTerm() {},
  async saveCalendarDaysRange() {},
  async saveBellScheduleForYear() {},
  async saveBellException() {},
  async deleteCalendarDay() {},
  async deleteBellException() {},
  async generateLessonsPreview() { return []; },
  ...overrides
});
const render = (app, repo, extra = {}) => renderAcademicSettings({ app, repo, onBack() {}, confirmDelete: () => true, confirmDiscard: () => true, formDataFactory, ...extra });
const submit = (form) => form.dispatch('submit');

test('academic draft state compares loaded forms and clears only the saved form', async () => {
  const app = new App();
  await render(app, makeRepo());
  assert.equal(app.settingsDraftState().dirty, false);
  const calendar = app.querySelector('[data-calendar-form]');
  calendar.elements.name.value = 'Тестові канікули';
  assert.equal(app.settingsDraftState().dirty, true);
  calendar.elements.name.value = '';
  assert.equal(app.settingsDraftState().dirty, false);
  const bell = app.querySelector('[data-bell-form]');
  bell.querySelectorAll('.academic-slot-row')[0].querySelector('[name="startsAt"]').value = '08:35';
  calendar.elements.name.value = 'Тестові канікули';
  assert.equal(app.settingsDraftState().dirty, true);
  await submit(bell);
  assert.equal(app.settingsDraftState().dirty, true);
  app.querySelector('[data-calendar-form]').elements.name.value = '';
  assert.equal(app.settingsDraftState().dirty, false);
  const exception = app.querySelector('[data-exception-form]');
  exception.elements.name.value = 'Тестовий день';
  assert.equal(app.settingsDraftState().dirty, true);
});

test('semester submit reads populated FormData before controls become disabled', async () => {
  const app = new App();
  let saved;
  const repo = makeRepo({ async saveTerm(values) { saved = values; } });
  await render(app, repo);
  const form = app.querySelector('[data-term-form]');
  Object.assign(form.elements.name, { value: 'Заповнений тестовий семестр' });
  Object.assign(form.elements.startsOn, { value: '2026-09-01' });
  Object.assign(form.elements.endsOn, { value: '2026-12-24' });
  await submit(form);
  assert.equal(saved.name, 'Заповнений тестовий семестр');
  assert.equal(saved.schoolYear, 2026);
  assert.equal(saved.number, 1);
});

test('changing school year loads and displays that year bell slots without restoring old year draft', async () => {
  const app = new App();
  const repo = makeRepo();
  await render(app, repo);
  const bell = app.querySelector('[data-bell-form]');
  bell.querySelectorAll('.academic-slot-row')[0].querySelector('[name="startsAt"]').value = '08:45';
  app.oninput();
  const year = app.querySelector('[data-settings-year]');
  year.value = '2027';
  const pending = year.dispatch('change');
  app.onchange({ target: year });
  await pending;
  assert.match(app.innerHTML, /value="09:00"/);
  assert.doesNotMatch(app.innerHTML, /value="08:45"/);
});

test('calendar form input is restored after repository failure', async () => {
  const app = new App();
  const repo = makeRepo({ async saveCalendarDaysRange() { throw new Error('temporary failure'); } });
  await render(app, repo);
  const form = app.querySelector('[data-calendar-form]');
  form.elements.from.value = '2027-01-11';
  form.elements.to.value = '2027-01-13';
  form.elements.kind.value = 'break';
  form.elements.name.value = 'Тестові канікули';
  await submit(form);
  const restored = app.querySelector('[data-calendar-form]');
  assert.equal(restored.elements.from.value, '2027-01-11');
  assert.equal(restored.elements.to.value, '2027-01-13');
  assert.equal(restored.elements.kind.value, 'break');
  assert.equal(restored.elements.name.value, 'Тестові канікули');
});

test('rapid double semester submit sends one repository request', async () => {
  const app = new App();
  let calls = 0;
  let release;
  const repo = makeRepo({ saveTerm() { calls += 1; return new Promise((resolve) => { release = resolve; }); } });
  await render(app, repo);
  const form = app.querySelector('[data-term-form]');
  form.elements.name.value = 'Тестовий семестр';
  const first = submit(form);
  const second = submit(form);
  assert.equal(calls, 1);
  release();
  await Promise.all([first, second]);
});

test('preview keeps selected term across redraw and sends that term id', async () => {
  const app = new App();
  let previewed;
  const repo = makeRepo({ async generateLessonsPreview(termId) { previewed = termId; return []; } });
  await render(app, repo);
  const calendar = app.querySelector('[data-calendar-form]');
  calendar.elements.from.value = '2027-01-11';
  calendar.elements.kind.value = 'break';
  calendar.elements.name.value = 'Тестові канікули';
  repo.saveCalendarDaysRange = async () => {};
  await submit(calendar);
  const selected = app.querySelector('[data-preview-term]');
  selected.value = 'term-four';
  app.onchange({ target: selected });
  const previewButton = app.buttons.find((button) => button.dataset.settingsAction === 'preview');
  const click = previewButton.listeners.get('click')[0];
  await click({ currentTarget: previewButton, target: previewButton });
  assert.equal(previewed, 'term-four');
});

test('editing exception date is readonly and repository update stays on original day', async () => {
  const app = new App();
  const original = { day: '2027-01-12', name: 'Тестовий день', slots: slot('08:30', '09:00') };
  let saved;
  const repo = makeRepo({
    async getBellExceptions() { return [original]; },
    async saveBellException(values) { saved = values; }
  });
  await render(app, repo);
  const edit = app.buttons.find((button) => button.dataset.settingsAction === 'edit-exception');
  await edit.listeners.get('click')[0]({ currentTarget: edit, target: edit });
  const form = app.querySelector('[data-exception-form]');
  assert.equal(form.elements.day.readOnly, true);
  form.elements.day.value = '2027-01-13';
  await submit(form);
  assert.equal(saved.day, '2027-01-12');
});

test('deletion asks for confirmation and cancellation does not call repository', async () => {
  const app = new App();
  let confirmations = 0, deletions = 0;
  const repo = makeRepo({ async getCalendarDays() { return [{ day: '2027-01-11', kind: 'holiday', name: 'Тестове свято' }]; }, async deleteCalendarDay() { deletions += 1; } });
  await render(app, repo, { confirmDelete() { confirmations += 1; return false; } });
  const button = app.buttons.find((item) => item.dataset.settingsAction === 'delete-day');
  await button.listeners.get('click')[0]({ currentTarget: button, target: button });
  assert.equal(confirmations, 1);
  assert.equal(deletions, 0);
});

test('bell load failure restores the committed year and slots and shows an error', async () => {
  const app = new App();
  const repo = makeRepo({ async getBellScheduleForYear(year) {
    if (year === 2027) throw new Error('Тестова помилка завантаження');
    return { terms: [], slots: slot('08:30', '09:15') };
  } });
  await render(app, repo);
  const year = app.querySelector('[data-settings-year]');
  year.value = '2027';
  const pending = year.dispatch('change');
  app.onchange({ target: year });
  await pending;
  assert.equal(app.querySelector('[data-settings-year]').value, '2026');
  assert.match(app.innerHTML, /value="08:30"/);
  assert.match(app.innerHTML, /Тестова помилка завантаження/);
});

test('bell form submit during year loading does not save the schedule and focus returns to year selector', async () => {
  const app = new App();
  let resolveSchedule, saves = 0;
  const repo = makeRepo({
    getBellScheduleForYear(year) {
      if (year === 2027) return new Promise((resolve) => { resolveSchedule = resolve; });
      return Promise.resolve({ terms: [], slots: slot('08:30', '09:15') });
    },
    async saveBellScheduleForYear() { saves += 1; }
  });
  await render(app, repo);
  const year = app.querySelector('[data-settings-year]');
  year.value = '2027';
  const pending = year.dispatch('change');
  app.onchange({ target: year });
  assert.equal(app.querySelector('[data-bell-form]').elements.startsAt.disabled, true);
  await submit(app.querySelector('[data-bell-form]'));
  assert.equal(saves, 0);
  resolveSchedule({ terms: [], slots: slot('09:00', '09:45') });
  await pending;
  assert.equal(app.querySelector('[data-settings-year]').value, '2027');
  assert.equal(app.querySelector('[data-settings-year]').focused, true);
});

test('a late response for an older year selection is ignored', async () => {
  const app = new App();
  let resolve2027, resolve2028;
  const repo = makeRepo({ getBellScheduleForYear(year) {
    if (year === 2027) return new Promise((resolve) => { resolve2027 = resolve; });
    if (year === 2028) return new Promise((resolve) => { resolve2028 = resolve; });
    return Promise.resolve({ terms: [], slots: slot('08:30', '09:15') });
  } });
  await render(app, repo);
  let year = app.querySelector('[data-settings-year]');
  year.value = '2027';
  const pending2027 = year.dispatch('change');
  app.onchange({ target: year });
  year = app.querySelector('[data-settings-year]');
  year.value = '2028';
  const pending2028 = year.dispatch('change');
  app.onchange({ target: year });
  resolve2028({ terms: [], slots: slot('10:00', '10:45') });
  await pending2028;
  resolve2027({ terms: [], slots: slot('09:00', '09:45') });
  await pending2027;
  assert.equal(app.querySelector('[data-settings-year]').value, '2028');
  assert.match(app.innerHTML, /value="10:00"/);
  assert.doesNotMatch(app.innerHTML, /value="09:00"/);
});


test('adding school year 2027 opens two blank term forms and leaves 2026 terms unchanged', async () => {
  const app = new App();
  let saves = 0;
  const originalTerms = termRows.filter((term) => term.schoolYear === 2026).map((term) => ({ ...term }));
  const repo = makeRepo({
    async getTerms() { return originalTerms.map((term) => ({ ...term })); },
    async saveTerm() { saves += 1; }
  });
  await render(app, repo);
  const addYear = app.buttons.find((button) => button.dataset.settingsAction === 'add-school-year');
  assert.match(app.innerHTML, /Додати 2027-28/);
  await addYear.listeners.get('click')[0]({ currentTarget: addYear, target: addYear });
  const newForms = app.querySelectorAll('[data-term-form]');
  assert.equal(newForms.length, 2);
  assert.deepEqual(newForms.map((form) => form.elements.schoolYear.value), ['2027', '2027']);
  assert.deepEqual(newForms.map((form) => form.elements.number.value), ['1', '2']);
  assert.deepEqual(newForms.map((form) => form.elements.id.value), ['', '']);
  for (const form of newForms) {
    assert.equal(form.elements.name.value, '');
    assert.equal(form.elements.startsOn.value, '');
    assert.equal(form.elements.endsOn.value, '');
  }
  assert.equal(saves, 0);
  assert.deepEqual(originalTerms, termRows.filter((term) => term.schoolYear === 2026));
});

test('adding year 2027 loads its bell schedule and switching back restores 2026 slots', async () => {
  const app = new App();
  const repo = makeRepo({ async getTerms() { return termRows.filter((term) => term.schoolYear === 2026); } });
  await render(app, repo);
  const addYear = app.buttons.find((button) => button.dataset.settingsAction === 'add-school-year');
  await addYear.listeners.get('click')[0]({ currentTarget: addYear, target: addYear });
  assert.equal(app.querySelector('[data-settings-year]').value, '2027');
  assert.match(app.innerHTML, /value="09:00"/);
  const year = app.querySelector('[data-settings-year]');
  year.value = '2026';
  const pending = year.dispatch('change');
  app.onchange({ target: year });
  await pending;
  assert.match(app.innerHTML, /value="08:30"/);
});


test('failed new school-year load keeps the error visible', async () => {
  const app = new App();
  const repo = makeRepo({
    async getTerms() { return termRows.filter((term) => term.schoolYear === 2026); },
    async getBellScheduleForYear(year) {
      if (year === 2027) throw new Error('Тестова помилка нового року');
      return { terms: [], slots: slot('08:30', '09:15') };
    }
  });
  await render(app, repo);
  const addYear = app.buttons.find((button) => button.dataset.settingsAction === 'add-school-year');
  await addYear.listeners.get('click')[0]({ currentTarget: addYear, target: addYear });
  assert.match(app.innerHTML, /Тестова помилка нового року/);
  assert.match(app.innerHTML, /role="alert"/);
});

test('adding a school year cannot be repeated while its bell schedule is loading', async () => {
  const app = new App();
  let resolveSchedule;
  const requests = [];
  const repo = makeRepo({
    async getTerms() { return termRows.filter((term) => term.schoolYear === 2026); },
    getBellScheduleForYear(year) {
      requests.push(year);
      if (year === 2027) return new Promise((resolve) => { resolveSchedule = resolve; });
      return Promise.resolve({ terms: [], slots: slot('08:30', '09:15') });
    }
  });
  await render(app, repo);
  requests.length = 0;
  const addYear = app.buttons.find((button) => button.dataset.settingsAction === 'add-school-year');
  const click = addYear.listeners.get('click')[0];
  const pending = click({ currentTarget: addYear, target: addYear });
  await Promise.resolve();
  await click({ currentTarget: addYear, target: addYear });
  assert.deepEqual(requests, [2027]);
  resolveSchedule({ terms: [], slots: slot('09:00', '09:45') });
  await pending;
  assert.equal(app.querySelector('[data-settings-year]').value, '2027');
});
