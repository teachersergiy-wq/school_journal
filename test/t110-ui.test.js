import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { renderScheduleCardHtml } from '../src/data/schedule.js';

const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
const nav = main.slice(main.indexOf('function desktopNav()'), main.indexOf('function header('));

test('desktop navigation no longer exposes plan or replacements and the home shortcuts are gone', () => {
  assert.doesNotMatch(nav, /План уроків|Заміни/);
  assert.doesNotMatch(main, /home-quick-links|<strong>Тижневий розклад<\/strong>/);
});

test('phone bottom navigation exposes and activates the week screen', () => {
  const bottomNav = main.slice(main.indexOf('function nav()'), main.indexOf('function signIn('));
  assert.match(bottomNav, /data-action="week"/);
  assert.match(bottomNav, /s\.screen === 'week' \? 'active'/);
  assert.match(main, /if \(b\.dataset\.action === 'week'\)/);
});

test('today schedule time is stacked and cannot overlap the class title', () => {
  const html = renderScheduleCardHtml({
    slot_number: 1, starts_at: '08:30:00', ends_at: '09:15:00',
    class_grade: 8, class_letter: 'А', subject_name: 'Алгебра',
    lesson_status: 'planned', lesson_kind: 'regular'
  });
  assert.match(html, /<span class="day-schedule-time"><span>08:30<\/span><span>09:15<\/span><\/span>/);
  assert.match(styles, /\.day-schedule-time\{display:grid/);
  assert.match(styles, /\.day-schedule-time span\{display:block\}/);
});

test('mobile week cards use the full content width without an empty time column', () => {
  const mobileStyles = styles.slice(styles.indexOf('@media(max-width:700px)'), styles.indexOf('/* T-097: stack every lesson'));
  assert.match(mobileStyles, /\.week-slot-cell \.day-schedule-card\{grid-template-columns:minmax\(0,1fr\) 18px/);
  assert.doesNotMatch(mobileStyles, /grid-template-columns:70px|minmax\(0,1fr\) 18px 70px/);
  assert.match(mobileStyles, /\.week-slot-cell \.day-schedule-chevron\{display:block\}/);
});

test('theme control cycles directly without opening a theme picker', () => {
  assert.match(main, /data-action="theme-cycle"/);
  assert.match(main, /dataset\.action === 'theme-cycle'/);
  assert.doesNotMatch(main, /theme-menu|theme-choice/);
});
