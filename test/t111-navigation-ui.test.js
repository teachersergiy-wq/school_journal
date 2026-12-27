import test from 'node:test';
import assert from 'node:assert/strict';

// A small DOM adapter for the rendered controls used by these flows.
function createPage() {
  const listeners = new Map();
  const decode = (value) => value.replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  class Element {
    constructor(tag = 'div', attrs = {}) {
      this.tag = tag; this.attrs = attrs; this.events = new Map(); this.children = [];
      this.dataset = Object.fromEntries(Object.entries(attrs).filter(([k]) => k.startsWith('data-'))
        .map(([k, v]) => [k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase()), v]));
      this.value = attrs.value ?? ''; this.disabled = 'disabled' in attrs;
    }
    set innerHTML(html) {
      this.html = html; this.children = [];
      for (const match of html.matchAll(/<([a-z][\w-]*)(\s[^<>]*?)?\/?>/gi)) {
        const attrs = {};
        for (const attr of (match[2] ?? '').matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) attrs[attr[1]] = decode(attr[2] ?? '');
        this.children.push(new Element(match[1], attrs));
      }
      const lessonForm = this.children.find((el) => el.attrs.id === 'add-lesson');
      if (lessonForm) {
        lessonForm.elements = Object.fromEntries(['kind', 'topic', 'otherTeacherName', 'date', 'number']
          .map((name) => [name, new Element('input')]));
        lessonForm.elements.kind.value = 'regular';
        const hint = new Element();
        lessonForm.querySelector = () => hint;
      }
    }
    get innerHTML() { return this.html ?? ''; }
    matches(selector) {
      if (selector.startsWith('#')) return this.attrs.id === selector.slice(1);
      if (selector.startsWith('.')) return (this.attrs.class ?? '').split(/\s+/).includes(selector.slice(1));
      const m = selector.match(/^(\w+)?\[([\w-]+)(?:="([^"]*)")?\]$/);
      if (m) return (!m[1] || this.tag === m[1]) && m[2] in this.attrs && (m[3] === undefined || this.attrs[m[2]] === m[3]);
      return this.tag === selector;
    }
    querySelectorAll(selector) { return this.children.filter((el) => selector.split(',').some((s) => el.matches(s.trim()))); }
    querySelector(selector) {
      if ('data-record-form' in this.attrs && ['[data-add-exit]', '[data-exit-list]'].includes(selector)) {
        this.nested ??= new Map();
        if (!this.nested.has(selector)) this.nested.set(selector, new Element());
        return this.nested.get(selector);
      }
      return this.querySelectorAll(selector)[0] ?? null;
    }
    closest(selector) { return this.matches(selector) ? this : null; }
    addEventListener(type, fn) { this.events.set(type, [...(this.events.get(type) ?? []), fn]); }
    setAttribute(key, value) { this.attrs[key] = value; }
    focus() {}
  }
  const app = new Element();
  const document = {
    querySelector(selector) { return selector === '#app' ? app : app.querySelector(selector); },
    addEventListener(type, fn) { listeners.set(type, [...(listeners.get(type) ?? []), fn]); }
  };
  async function send(el, type, value) {
    assert.ok(el, 'Expected rendered control for ' + type);
    if (value !== undefined) el.value = value;
    const event = { target: el, currentTarget: el, preventDefault() {} };
    for (const fn of el.events.get(type) ?? []) await fn(event);
    if (type === 'click') for (const fn of listeners.get(type) ?? []) await fn(event);
    for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
  }
  return { app, document, send, find: (selector) => app.querySelector(selector) };
}

test('journal card, lessons and Back preserve the selected journal and refresh its data', async () => {
  const page = createPage();
  const media = {
    matches: true, listeners: [],
    addEventListener(type, fn) { if (type === 'change') this.listeners.push(fn); },
    async change(matches) { this.matches = matches; for (const fn of this.listeners) await fn({ matches }); }
  };
  globalThis.document = page.document;
  globalThis.window = { SCHOOL_JOURNAL_CONFIG: {}, matchMedia: () => media,
    addEventListener() {}, confirm: () => true, alert: (message) => { throw Error(message); } };
  globalThis.location = { protocol: 'file:' };
  if (!('navigator' in globalThis)) globalThis.navigator = {};
  const NativeFormData = globalThis.FormData;
  globalThis.FormData = class {
    constructor(form) { this.values = form.formValues ?? { email: 'teacher@example.test', password: 'demo' }; }
    get(key) { return this.values[key]; }
    [Symbol.iterator]() { return Object.entries(this.values)[Symbol.iterator](); }
  };
  try {
    await import('../src/main.js');
    await page.send(page.find('#login'), 'submit');
    await page.send(page.find('[data-action="journals"]'), 'click');
    const cards = page.app.querySelectorAll('[data-journal]');
    assert.equal(cards.length, 2);
    const geometry = cards.find((card) => card.dataset.journal === 'geometry-8a');
    await page.send(geometry, 'click');
    assert.match(page.app.innerHTML, /Класний журнал/);
    assert.ok(page.find('[data-grid-term]'));
    assert.ok(page.app.querySelectorAll('[data-grid-lesson]').some((el) => el.dataset.gridLesson === 'geo-10'));
    assert.ok(!page.app.querySelectorAll('[data-grid-lesson]').some((el) => el.dataset.gridLesson === 'alg-01'));
    const scroll = page.find('.journal-grid-scroll');
    scroll.scrollLeft = 123; scroll.scrollTop = 45;
    await page.send(page.find('[data-action="lessons"]'), 'click');
    assert.match(page.app.innerHTML, /Геометрія/);
    assert.ok(page.find('#add-lesson'));
    await page.send(page.find('[data-action="back"]'), 'click');
    assert.ok(page.find('[data-grid-term]'));
    const restoredScroll = page.find('.journal-grid-scroll');
    assert.equal(restoredScroll.scrollLeft, 123);
    assert.equal(restoredScroll.scrollTop, 45);
    await page.send(page.find('[data-action="back"]'), 'click');
    assert.equal(page.app.querySelectorAll('[data-journal]').length, 2);

    await page.send(page.app.querySelectorAll('[data-journal]').find((card) => card.dataset.journal === 'algebra-8a'), 'click');
    await page.send(page.find('[data-grid-term]'), 'change', 'demo-term-2026-1');
    await page.send(page.find('[data-action="lessons"]'), 'click');
    const lessonForm = page.find('#add-lesson');
    lessonForm.formValues = { date: '2026-12-21', number: '1', kind: 'regular', topic: '' };
    await page.send(lessonForm, 'submit');
    await page.send(page.find('[data-action="lesson-plan"]'), 'click');
    for (let i = 0; i < 16; i++) {
      await page.send(page.find('[data-action="plan-add"]'), 'click');
      await page.send(page.find('[data-plan-topic="' + i + '"]'), 'input', 'Тестова тема ' + i);
    }
    const topic = page.find('[data-plan-topic="15"]');
    await page.send(topic, 'input', 'Оновлена тестова тема');
    await page.send(page.find('[data-action="plan-save"]'), 'click');
    await page.send(page.find('[data-action="back"]'), 'click');
    await page.send(page.find('[data-action="back"]'), 'click');
    assert.ok(page.find('[data-grid-term]'));
    const labels = page.app.querySelectorAll('[data-grid-lesson]').map((el) => el.attrs['aria-label']);
    assert.ok(labels.some((label) => label.includes('Оновлена тестова тема')), 'Grid shows the saved plan topic');
    await page.send(page.find('[data-action="lessons"]'), 'click');
    const extraForm = page.find('#add-lesson');
    extraForm.formValues = { date: '2026-12-22', number: '4', kind: 'extra', topic: 'Новий тестовий урок' };
    await page.send(extraForm, 'submit');
    await page.send(page.find('[data-action="back"]'), 'click');
    assert.ok(page.app.querySelectorAll('[data-grid-lesson]').some((el) =>
      el.attrs['aria-label'].includes('Новий тестовий урок')), 'Grid shows the added lesson');

    await page.send(page.find('[data-grid-term]'), 'change', 'demo-term-2026-2');
    await page.send(page.find('[data-action="lessons"]'), 'click');
    await page.send(page.find('[data-action="lesson-plan"]'), 'click');
    await page.send(page.find('#plan-editor-term'), 'change', 'demo-term-2026-2');
    await page.send(page.find('[data-action="plan-add"]'), 'click');
    await page.send(page.find('[data-plan-topic="0"]'), 'input', 'Тема другого семестру');
    await page.send(page.find('[data-action="plan-save"]'), 'click');
    await page.send(page.find('[data-action="back"]'), 'click');
    await page.send(page.find('[data-action="planned-lessons"]'), 'click');
    await page.send(page.find('#sequence-term'), 'change', 'demo-term-2026-2');
    await page.send(page.find('[data-action="sequence-preview"]'), 'click');
    await page.send(page.find('[data-action="sequence-generate"]'), 'click');
    await page.send(page.find('[data-action="back"]'), 'click');
    await page.send(page.find('[data-action="back"]'), 'click');
    const generated = page.app.querySelectorAll('[data-grid-lesson]')
      .find((el) => el.dataset.gridLesson.startsWith('demo-generated-'));
    assert.ok(generated, 'Generated lesson date appears in the grid');
    await page.send(generated, 'click');
    assert.match(page.app.innerHTML, /Вікно уроку/, 'Generated date opens its lesson');
    await page.send(page.find('[data-action="back"]'), 'click');
    await page.send(page.find('[data-action="lessons"]'), 'click');
    const { MockJournalRepository } = await import('../src/data.js');
    const original = MockJournalRepository.prototype.getJournalGrid;
    let release, started;
    const waiting = new Promise((resolve) => { started = resolve; });
    const gate = new Promise((resolve) => { release = resolve; });
    let delay = true;
    MockJournalRepository.prototype.getJournalGrid = async function (...args) {
      if (delay) { delay = false; started(); await gate; }
      return original.apply(this, args);
    };
    try {
      await page.send(page.find('[data-action="back"]'), 'click');
      await waiting;
      await media.change(false);
      release();
      for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
      assert.ok(page.find('[data-action="lessons"]'), 'Resize completes the grid refresh');
      assert.doesNotMatch(page.app.innerHTML, /Завантажуємо журнал/);
      assert.ok(page.find('[data-grid-term]'), 'Phone keeps semester selection');
      assert.ok(page.find('.journal-grid-compact'), 'Phone keeps the shared table');
      assert.equal(page.find('[data-month-shift]'), null);
      assert.equal(page.find('[data-show-future]'), null);
    } finally {
      release();
      MockJournalRepository.prototype.getJournalGrid = original;
    }
  } finally {
    globalThis.FormData = NativeFormData;
  }
});

test('a journal without semesters shows an empty state and opens lessons and plan', async () => {
  const page = createPage();
  globalThis.document = page.document;
  globalThis.window = { SCHOOL_JOURNAL_CONFIG: {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
    addEventListener() {}, confirm: () => true, alert: (message) => { throw Error(message); } };
  globalThis.location = { protocol: 'file:' };
  if (!('navigator' in globalThis)) globalThis.navigator = {};
  const nativeFormData = globalThis.FormData;
  const { MockJournalRepository } = await import('../src/data.js');
  const getTerms = MockJournalRepository.prototype.getTerms;
  MockJournalRepository.prototype.getTerms = async () => [];
  globalThis.FormData = class {
    constructor() { this.values = { email: 'teacher@example.test', password: 'demo' }; }
    get(key) { return this.values[key]; }
    [Symbol.iterator]() { return Object.entries(this.values)[Symbol.iterator](); }
  };
  try {
    await import('../src/main.js?empty-terms');
    await page.send(page.find('#login'), 'submit');
    await page.send(page.find('[data-action="journals"]'), 'click');
    await page.send(page.app.querySelectorAll('[data-journal]')[0], 'click');
    assert.match(page.app.innerHTML, /немає семестрів/);
    assert.equal(page.find('.journal-grid-compact'), null);
    await page.send(page.find('[data-action="lessons"]'), 'click');
    assert.ok(page.find('#add-lesson'));
  } finally {
    MockJournalRepository.prototype.getTerms = getTerms;
    globalThis.FormData = nativeFormData;
  }
});
