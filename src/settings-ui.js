export function settingsGearButton(missingSteps = 0) {
  const count = Math.max(0, Number(missingSteps) || 0);
  const label = count ? `Налаштування, невиконаних кроків: ${count}` : 'Налаштування';
  const badge = count ? `<span class="setup-count-badge" aria-hidden="true">${count}</span>` : '';
  return `<button type="button" class="icon-button settings-gear" data-action="settings" aria-label="${label}" title="${label}">⚙${badge}</button>`;
}

export const settingsLinks = [
  { title: 'Початок семестру', links: [
    ['setup-wizard', 'Майстер налаштування'],
    ['academic-settings', 'Семестри, неробочі дні, дзвінки'],
    ['classes-setup', 'Класи й учні'],
    ['journals-setup', 'Журнали й предмети'],
    ['weekly-settings', 'Тижневий розклад'],
    ['settings-topics', 'Теми уроків']
  ] },
  { title: 'Облік', links: [['replacements', 'Заміни']] },
  { title: 'Обліковий запис', links: [['sign-out', 'Вийти']] }
];

export function renderSettingsContent(missingSteps = 0) {
  const count = Math.max(0, Number(missingSteps) || 0);
  return '<main class="page-content settings-page"><h1>Налаштування</h1>' +
    settingsLinks.map((group) => '<section class="settings-group"><h2>' + group.title + '</h2><div>' +
      group.links.map(([action, label]) => {
        const isWizard = action === 'setup-wizard';
        const badge = isWizard && count ? '<span class="setup-count-badge" aria-hidden="true">' + count + '</span>' : '';
        const accessibleLabel = isWizard && count ? ' aria-label="Майстер налаштування, невиконаних кроків: ' + count + '"' : '';
        return '<button type="button" class="settings-link" data-settings-link="' + action + '"' + accessibleLabel + '>' + label + badge + '<span aria-hidden="true">›</span></button>';
      }).join('') +
      '</div></section>').join('') + '</main>';
}

export function settingsDestination(action) {
  return settingsLinks.flatMap((group) => group.links).some(([id]) => id === action) ? action : null;
}

export function bindSettingsLinks(root, onOpen) {
  root.querySelectorAll('[data-settings-link]').forEach((button) => {
    button.addEventListener('click', () => {
      const destination = settingsDestination(button.dataset.settingsLink);
      if (destination) onOpen(destination);
    });
  });
}

export function setupReturnTarget(navigation) {
  const previous = navigation.history.at(-1)?.screen;
  return ['setup-wizard', 'settings'].includes(previous) ? previous : 'journals';
}

export function settingsScreenFor(action) {
  if (!settingsDestination(action)) return null;
  return ({ 'setup-wizard': 'setup-wizard', 'settings-topics': 'topic-picker',
    replacements: 'replacements', 'sign-out': null })[action] ?? (
    action === 'sign-out' ? null : action
  );
}

export async function runSettingsSignOut({ dirty, confirm, finishDraft, whenIdle, signOut, clear, showError }) {
  if (dirty && !confirm()) return 'cancelled';
  try {
    if (finishDraft && !finishDraft()) return 'cancelled';
    await whenIdle();
    await signOut();
    clear();
    return 'signed-out';
  } catch (error) {
    showError(error);
    return 'failed';
  }
}

export function escapeSettingsText(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function renderTopicJournalPicker(journals) {
  return '<main class="page-content settings-page"><h1>Теми уроків</h1><p class="muted">Оберіть журнал для редагування плану.</p><div class="settings-group">' +
    journals.map((journal) => '<button type="button" class="settings-link" data-topic-journal="' + escapeSettingsText(journal.id) + '">' +
      escapeSettingsText(journal.subject + ' · ' + journal.className) + '<span aria-hidden="true">›</span></button>').join('') +
    (journals.length ? '' : '<p>Журналів поки немає.</p>') + '</div></main>';
}

export function hasUnsavedSettingsWork({ planDirty = false, quickPending = 0, quickDraft = false, controls = [] } = {}) {
  return Boolean(planDirty || quickPending || quickDraft || [...controls].some((control) => {
    if (control.disabled || !control.name) return false;
    if (control.type === 'checkbox' || control.type === 'radio') return control.checked !== control.defaultChecked;
    if (control.tagName === 'SELECT') {
      const options = [...control.options];
      const defaultIndex = options.findIndex((option) => option.defaultSelected);
      return control.selectedIndex !== Math.max(0, defaultIndex);
    }
    return control.value !== control.defaultValue;
  }));
}

export function activateSettingsGear({ current, dirty, confirm, finishDraft, navigate }) {
  if (current === 'settings') return false;
  if (dirty && !confirm()) return false;
  if (finishDraft && !finishDraft()) return false;
  navigate('settings');
  return true;
}
