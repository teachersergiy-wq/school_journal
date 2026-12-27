import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { bindSettingsLinks, renderSettingsContent, renderTopicJournalPicker, settingsGearButton,
  settingsScreenFor, setupReturnTarget, hasUnsavedSettingsWork, runSettingsSignOut, activateSettingsGear } from '../src/settings-ui.js';
import { createNavigationState, navigateTo, navigateBack } from '../src/navigation.js';

const themeScript = readFileSync(new URL('../src/theme.js', import.meta.url), 'utf8');
function themeEnvironment(storage) {
  const context = { document: { documentElement: { dataset: {} } }, localStorage: storage };
  runInNewContext(themeScript, context);
  return context;
}

test('theme applies before rendering, persists per device and handles unavailable storage', () => {
  const values = new Map([['school-journal-theme', 'dark']]);
  const storage = { getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value) };
  const first = themeEnvironment(storage);
  assert.equal(first.document.documentElement.dataset.theme, 'dark');
  first.SchoolJournalTheme.set('color');
  assert.equal(themeEnvironment(storage).document.documentElement.dataset.theme, 'color');
  first.SchoolJournalTheme.set('invalid');
  assert.equal(first.document.documentElement.dataset.theme, 'light');
  assert.equal(first.SchoolJournalTheme.cycle(), 'dark');
  assert.equal(first.SchoolJournalTheme.cycle(), 'color');
  assert.equal(first.SchoolJournalTheme.cycle(), 'light');
  const broken = themeEnvironment({ getItem() { throw Error('blocked'); }, setItem() { throw Error('blocked'); } });
  assert.equal(broken.document.documentElement.dataset.theme, 'light');
  broken.SchoolJournalTheme.set('dark');
  assert.equal(broken.document.documentElement.dataset.theme, 'dark');
});

test('gear opens settings and each settings link opens its destination and returns', () => {
  let navigation = createNavigationState('home');
  assert.match(settingsGearButton(), /aria-label="Налаштування"/);
  assert.match(settingsGearButton(3), /aria-label="Налаштування, невиконаних кроків: 3"/);
  assert.match(settingsGearButton(3), /setup-count-badge/);
  assert.match(renderSettingsContent(3), /Майстер налаштування, невиконаних кроків: 3/);
  assert.match(renderSettingsContent(3), /setup-count-badge/);
  assert.doesNotMatch(renderSettingsContent(0), /setup-count-badge/);
  activateSettingsGear({ current: 'home', dirty: false, navigate(screen) { navigation = navigateTo(navigation, screen); } });
  assert.equal(navigation.current.screen, 'settings');
  assert.equal(activateSettingsGear({ current: 'home', dirty: true, confirm: () => false,
    navigate() { assert.fail('must stay on the current screen'); } }), false);
  const html = renderSettingsContent();
  const buttons = [...html.matchAll(/data-settings-link="([^"]+)"/g)].map((match) => ({
    dataset: { settingsLink: match[1] }, addEventListener(type, handler) { this[type] = handler; }
  }));
  const opened = [];
  bindSettingsLinks({ querySelectorAll() { return buttons; } }, (action) => {
    opened.push(action);
    const screen = settingsScreenFor(action);
    if (screen) navigation = navigateTo(navigation, screen);
  });
  for (const button of buttons) {
    button.click();
    if (button.dataset.settingsLink === 'sign-out') continue;
    assert.equal(setupReturnTarget(navigation), 'settings');
    navigation = navigateBack(navigation);
    assert.equal(navigation.current.screen, 'settings');
  }
  assert.deepEqual(opened, ['setup-wizard', 'academic-settings', 'classes-setup', 'journals-setup',
    'weekly-settings', 'settings-topics', 'replacements', 'sign-out']);
  assert.equal(settingsScreenFor('settings-topics'), 'topic-picker');
  assert.equal(settingsScreenFor('sign-out'), null);
  assert.match(renderTopicJournalPicker([{ id: 'j1', subject: 'Алгебра', className: '8-А' }]), /data-topic-journal="j1"/);
  const wizard = navigateTo(navigation, 'setup-wizard');
  const child = navigateTo(wizard, 'weekly-settings');
  assert.equal(setupReturnTarget(child), 'setup-wizard');
  assert.equal(navigateBack(child).current.screen, 'setup-wizard');
});

test('sign-out asks about drafts, waits for pending work and clears only after success', async () => {
  assert.equal(hasUnsavedSettingsWork({ quickPending: 1 }), true);
  assert.equal(hasUnsavedSettingsWork({ controls: [{ name: 'topic', value: 'new', defaultValue: '' }] }), true);
  const calls = [];
  const options = {
    dirty: true, confirm() { calls.push('confirm'); return false; },
    finishDraft() { calls.push('draft'); return true; }, async whenIdle() { calls.push('idle'); },
    async signOut() { calls.push('out'); }, clear() { calls.push('clear'); }, showError() { calls.push('error'); }
  };
  assert.equal(await runSettingsSignOut(options), 'cancelled');
  assert.deepEqual(calls, ['confirm']);
  calls.length = 0;
  options.confirm = () => { calls.push('confirm'); return true; };
  assert.equal(await runSettingsSignOut(options), 'signed-out');
  assert.deepEqual(calls, ['confirm', 'draft', 'idle', 'out', 'clear']);
  calls.length = 0;
  options.signOut = async () => { throw Error('offline'); };
  assert.equal(await runSettingsSignOut(options), 'failed');
  assert.deepEqual(calls, ['confirm', 'draft', 'idle', 'error']);
});
