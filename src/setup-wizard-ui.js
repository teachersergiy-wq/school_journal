import { settingsGearButton } from './settings-ui.js';
import { loadSetupReadiness } from './data/setup-readiness.js';

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

export async function renderSetupWizard({ app, repo, termId, journalId, today, focusStep, onBack, onOpen }) {
  let data = null, error = '', request = 0, selectedTerm = termId ?? '', selectedJournal = journalId ?? '';
  async function load(restoreFocus = false) {
    const token = ++request;
    error = '';
    app.innerHTML = '<main class="page-content"><p role="status">Перевіряємо налаштування…</p></main>';
    try {
      const next = await loadSetupReadiness(repo, selectedTerm, today);
      if (token !== request) return;
      data = next;
      selectedTerm = data.term?.id ?? '';
      if (!data.journals.some((item) => item.id === selectedJournal)) selectedJournal = data.journals[0]?.id ?? '';
    } catch (failure) {
      if (token !== request) return;
      data = null;
      error = failure.message || 'Не вдалося перевірити налаштування.';
    }
    draw();
    if (restoreFocus) app.querySelector('[data-wizard-term]')?.focus?.();
  }
  function draw() {
    const missingSteps = data?.steps.filter((step) => !step.complete).length ?? 0;
    app.innerHTML = `<header class="topbar"><button type="button" class="icon-button" data-wizard-back aria-label="Назад">←</button><div class="topbar-title"><span class="eyebrow">НАЛАШТУВАННЯ</span><strong>Майстер налаштування</strong></div>${settingsGearButton(missingSteps)}</header>
      <main class="page-content setup-wizard"><div class="section-heading"><div><h1>Підготовка семестру</h1><p class="muted">Виконайте кроки по черзі. Після повернення готовність буде перевірено знову.</p></div></div>
      ${error ? `<p role="alert">${esc(error)}</p><button type="button" class="secondary-button" data-wizard-retry>Повторити</button>` : ''}
      ${data ? `<label class="plan-term-select">Семестр<select data-wizard-term>${data.terms.map((item) => `<option value="${esc(item.id)}" ${item.id === selectedTerm ? 'selected' : ''}>${esc(item.name)} · ${esc(item.schoolYear)}–${String(Number(item.schoolYear) + 1).slice(-2)}</option>`).join('')}</select></label>
      ${!data.term ? '<p>Спочатку створіть семестри.</p>' : ''}
      ${data.journals.length ? `<label class="plan-term-select">Журнал для тем і формування<select data-wizard-journal>${data.journals.map((item) => `<option value="${esc(item.id)}" ${item.id === selectedJournal ? 'selected' : ''}>${esc(item.className)} · ${esc(item.subject)}</option>`).join('')}</select></label>` : ''}
      <ol class="wizard-steps">${data.steps.map((step) => `<li><div><strong>${esc(step.label)}</strong><span class="wizard-state">${step.complete ? 'Заповнено' : 'Бракує'}</span></div><button type="button" class="secondary-button" data-wizard-step="${step.id}" ${['topics', 'generation'].includes(step.id) && !selectedJournal ? 'disabled' : ''}>Відкрити<span class="sr-only"> ${esc(step.label)}</span></button></li>`).join('')}</ol>
      ${data.previewError ? `<p role="alert">${esc(data.previewError)}</p>` : ''}` : ''}</main>`;
    app.querySelector('[data-wizard-back]')?.addEventListener('click', onBack);
    app.querySelector('[data-wizard-retry]')?.addEventListener('click', () => load(true));
    app.querySelector('[data-wizard-term]')?.addEventListener('change', (event) => { selectedTerm = event.target.value; void load(true); });
    app.querySelector('[data-wizard-journal]')?.addEventListener('change', (event) => { selectedJournal = event.target.value; });
    app.querySelectorAll('[data-wizard-step]').forEach((button) => button.addEventListener('click', () => onOpen(button.dataset.wizardStep, selectedTerm, selectedJournal)));
  }
  await load();
  if (focusStep) {
    const step = app.querySelector(`[data-wizard-step="${focusStep}"]`);
    const fallback = app.querySelector('.setup-wizard h1');
    if (step && !step.disabled) step.focus();
    else if (fallback) { fallback.setAttribute('tabindex', '-1'); fallback.focus(); }
  }
}
