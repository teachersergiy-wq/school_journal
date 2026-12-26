import test from 'node:test';
import assert from 'node:assert/strict';
import { renderSetupWizard } from '../src/setup-wizard-ui.js';

class App {
  set innerHTML(value) {
    this.html = value;
    this.nodes = new Map();
    const add = (key, dataset = {}) => this.nodes.set(key, { dataset, listeners: {}, addEventListener(type, fn) { this.listeners[type] = fn; } });
    for (const key of ['back', 'retry', 'term', 'journal']) if (value.includes('data-wizard-' + key)) add(key);
    for (const id of ['terms', 'calendar', 'classes', 'journals', 'bells', 'weekly', 'topics', 'generation']) {
      if (value.includes('data-wizard-step="' + id + '"')) add('step-' + id, { wizardStep: id });
    }
  }
  querySelector(selector) { return this.nodes.get(selector.replace('[data-wizard-', '').replace(']', '')) ?? null; }
  querySelectorAll() { return [...this.nodes.entries()].filter(([key]) => key.startsWith('step-')).map(([, node]) => node); }
}
const term = { id: 't', name: 'ІІ семестр', schoolYear: 2026, number: 2, startsOn: '2027-01-11', endsOn: '2027-05-28' };
function repo() {
  return {
    async getTerms() { return [term]; }, async getClasses() { return [{ id: 'c', schoolYear: 2026 }]; },
    async getJournals() { return [{ id: 'j', classId: 'c', className: '8-А', subject: 'Алгебра' }]; },
    async getStudents() { return [{ isActive: true }]; }, async getCalendarDays() { return []; },
    async getBellScheduleForYear() { return { slots: [] }; }, async getWeeklyScheduleInRange() { return []; },
    async getLessonPlanCounts() { return {}; }
  };
}

test('wizard displays ordered readiness and opens the existing screen with selected context', async () => {
  const app = new App(); let opened;
  await renderSetupWizard({ app, repo: repo(), today: '2027-01-11', onBack() {}, onOpen(...args) { opened = args; } });
  assert.match(app.html, /Заповнено/);
  assert.match(app.html, /Бракує/);
  app.nodes.get('step-topics').listeners.click();
  assert.deepEqual(opened, ['topics', 't', 'j']);
  app.nodes.get('step-generation').listeners.click();
  assert.deepEqual(opened, ['generation', 't', 'j']);
});

test('failed loading offers a retry without reporting completion', async () => {
  const app = new App(); const source = repo(); let fail = true;
  source.getTerms = async () => { if (fail) throw new Error('offline'); return [term]; };
  await renderSetupWizard({ app, repo: source, today: '2027-01-11', onBack() {}, onOpen() {} });
  assert.match(app.html, /offline/); assert.doesNotMatch(app.html, /Заповнено/);
  fail = false;
  await app.nodes.get('retry').listeners.click();
  assert.match(app.html, /Бракує/);
});
