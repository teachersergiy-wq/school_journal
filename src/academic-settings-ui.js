import { settingsGearButton } from './settings-ui.js';
import { validateBellSlots } from './data/academic-settings.js';
import { draftFingerprint, draftChanged } from './data/settings-draft.js';

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const labelFor = (kind) => ({ holiday: 'Свято', break: 'Канікули', other: 'Інше' }[kind] ?? kind);
const schoolYearLabel = (year) => `${year}-${String(Number(year) + 1).slice(-2)}`;
const timeInputs = (slots, prefix, disabled = false) => slots.map((slot, index) => `
  <div class="academic-slot-row">
    <span class="academic-slot-number">${index + 1}. урок</span>
    <label>Початок<input type="time" name="startsAt" value="${esc(slot.startsAt ?? '')}" ${disabled ? 'disabled' : ''} required aria-label="Початок уроку ${index + 1}"></label>
    <label>Кінець<input type="time" name="endsAt" value="${esc(slot.endsAt ?? '')}" ${disabled ? 'disabled' : ''} required aria-label="Кінець уроку ${index + 1}"></label>
    <button type="button" class="secondary-button compact" data-settings-action="remove-slot" data-slot-index="${index}" data-slot-group="${prefix}" ${disabled ? 'disabled' : ''} aria-label="Видалити урок ${index + 1}">Видалити</button>
  </div>`).join('');

export async function renderAcademicSettings({ app, repo, onBack, initialTermId = null, confirmDelete = (message) => globalThis.confirm(message), confirmDiscard = (message) => globalThis.confirm(message), formDataFactory = (form) => new FormData(form) }) {
  let terms = [], calendarDays = [], exceptions = [], year = 2026, schedule = [], editingException = null;
  let message = '', messageRole = 'status', previewRows = null, busy = false, previewTermId = null;
  let loadingBellSchedule = false, bellScheduleRequest = 0, committedYear = year, committedSchedule = [];
  let initializing = true;
  const drafts = { terms: [], calendar: null, bell: null, exception: null };
  const loadedForms = new Map();
  const formValues = (form) => Object.fromEntries(formDataFactory(form));
  const snapshotForms = () => {
    const values = new Map();
    app.querySelectorAll('[data-term-form]').forEach((form) => values.set('term:' + form.dataset.termKey, formValues(form)));
    const calendar = app.querySelector('[data-calendar-form]');
    const bell = app.querySelector('[data-bell-form]');
    const exception = app.querySelector('[data-exception-form]');
    if (calendar) values.set('calendar', formValues(calendar));
    if (bell) values.set('bell', { year, slots: slotsFrom(bell) });
    if (exception) values.set('exception', { day: exception.elements.day.value, name: exception.elements.name.value, slots: slotsFrom(exception) });
    return values;
  };
  const rememberForms = () => {
    for (const [key, value] of snapshotForms()) {
      if (!loadedForms.has(key)) loadedForms.set(key, draftFingerprint(value));
    }
  };
  const formDirty = (key) => {
    const values = snapshotForms();
    return values.has(key) && draftChanged(loadedForms.get(key), draftFingerprint(values.get(key)));
  };
  app.settingsDraftState = () => ({
    busy: initializing || busy || loadingBellSchedule,
    dirty: [...snapshotForms()].some(([key, value]) => draftChanged(loadedForms.get(key), draftFingerprint(value)))
  });
  try {
    terms = await repo.getTerms();
    const selected = terms.find((term) => term.id === initialTermId) ?? terms[0];
    year = selected?.schoolYear ?? 2026;
    previewTermId = selected?.id ?? null;
    const [days, daysOff] = await Promise.all([repo.getCalendarDays(), repo.getBellExceptions()]);
    calendarDays = days;
    exceptions = daysOff;
    const yearSchedule = await repo.getBellScheduleForYear(year);
    schedule = yearSchedule.slots;
    committedYear = year; committedSchedule = schedule.map((slot) => ({ ...slot }));
  } catch (error) { message = error.message || 'Не вдалося завантажити налаштування.'; messageRole = 'alert'; committedYear = year; committedSchedule = schedule.map((slot) => ({ ...slot })); }

  const draw = (focusSelector = null) => {
    const years = [...new Set([...terms.map((term) => term.schoolYear), year])].sort((a, b) => a - b);
    const yearTerms = terms.filter((term) => Number(term.schoolYear) === Number(year));
    const missingTerms = [1, 2].filter((number) => !yearTerms.some((term) => Number(term.number) === number));
    const termForm = (term = {}, number = term.number ?? 1) => `<form class="academic-term-form" data-term-form data-term-key="${esc(term.id || ('new-' + (term.schoolYear ?? year) + '-' + number))}">
      <input type="hidden" name="id" value="${esc(term.id ?? '')}">
      <input type="hidden" name="schoolYear" value="${esc(term.schoolYear ?? year)}">
      <input type="hidden" name="number" value="${esc(number)}">
      <p class="academic-term-year">Навчальний рік: ${schoolYearLabel(term.schoolYear ?? year)} · ${Number(number) === 1 ? 'І семестр' : 'ІІ семестр'}</p>
      <label>Назва<input name="name" maxlength="80" value="${esc(term.name ?? '')}" required></label>
      <label>Початок<input name="startsOn" type="date" value="${esc(term.startsOn ?? '')}" required></label>
      <label>Кінець<input name="endsOn" type="date" value="${esc(term.endsOn ?? '')}" required></label>
      <button class="primary-button" type="submit">Зберегти семестр</button>
    </form>`;
    const selectedSchedule = schedule.length ? schedule : [{ number: 1, startsAt: '08:30', endsAt: '09:15' }, { number: 2, startsAt: '09:25', endsAt: '10:10' }, { number: 3, startsAt: '10:20', endsAt: '11:05' }, { number: 4, startsAt: '11:15', endsAt: '12:00' }, { number: 5, startsAt: '12:10', endsAt: '12:55' }, { number: 6, startsAt: '13:05', endsAt: '13:50' }, { number: 7, startsAt: '14:00', endsAt: '14:45' }];
    const exceptionSlots = drafts.exception?.slots ?? editingException?.slots ?? selectedSchedule;
    app.innerHTML = `
      <header class="topbar"><button class="icon-button" type="button" data-settings-action="back" aria-label="Назад">←</button><div class="topbar-title"><span class="eyebrow">НАВЧАЛЬНИЙ РІК</span><strong>Календар і дзвінки</strong></div>${settingsGearButton()}</header>
      <main class="page-content academic-settings">
        <div class="crumb">НАЛАШТУВАННЯ <span>/</span> КАЛЕНДАР</div>
        <div class="section-heading"><div><h1>Налаштування семестру</h1><p class="muted">Дати, неробочі дні та час уроків.</p></div></div>
        ${message ? `<p class="academic-notice" role="${messageRole}">${esc(message)}</p>` : ''}
        ${previewRows ? `<section class="academic-preview" aria-live="polite"><h2 data-preview-heading tabindex="-1">Прев’ю генерації уроків</h2>${previewRows.length ? `<div class="table-wrap"><table><thead><tr><th>Клас</th><th>Предмет</th><th>Нові</th><th>Є</th><th>Неробочі дні</th><th>Прибрати</th><th>Залишити з даними</th></tr></thead><tbody>${previewRows.map((row) => `<tr><td>${esc(row.classGrade)}-${esc(row.classLetter)}</td><td>${esc(row.subjectName)}</td><td>${esc(row.toCreate)}</td><td>${esc(row.alreadyExist)}</td><td>${esc(row.skippedCalendar)}</td><td>${esc(row.toRemove)}</td><td>${esc(row.keptWithData)}</td></tr>`).join('')}</tbody></table></div>` : '<p>Для цього семестру поки немає журналів для генерації.</p>'}</section>` : ''}
        <section class="academic-card" aria-labelledby="terms-heading"><h2 id="terms-heading">Семестри</h2><p class="muted">Задайте межі двох семестрів навчального року.</p><div class="academic-term-list">${yearTerms.map((term) => termForm(term, term.number)).join("")}${missingTerms.map((number) => termForm({ schoolYear: year }, number)).join("")}
          <button type="button" class="secondary-button" data-settings-action="add-school-year" ${loadingBellSchedule ? 'disabled' : ''}>Додати ${schoolYearLabel(Math.max(year, ...years) + 1)}</button></div></section>
        <section class="academic-card" aria-labelledby="calendar-heading"><h2 id="calendar-heading">Неробочі дні</h2><form class="academic-calendar-form" data-calendar-form>
          <label>Від<input name="from" type="date" required></label><label>До (необов’язково)<input name="to" type="date"></label>
          <label>Тип<select name="kind"><option value="holiday">Свято</option><option value="break">Канікули</option><option value="other">Інше</option></select></label>
          <label>Назва<input name="name" maxlength="100" placeholder="Наприклад, зимові канікули" required></label>
          <button type="submit" class="primary-button">Додати дні</button>
        </form>
        <ul class="academic-list">${calendarDays.map((item) => `<li><span><strong>${esc(item.day)}</strong> · ${esc(labelFor(item.kind))} · ${esc(item.name)}</span><button type="button" class="secondary-button compact" data-settings-action="delete-day" data-day="${esc(item.day)}">Видалити</button></li>`).join('') || '<li class="muted">Неробочих днів ще не додано.</li>'}</ul></section>
        <section class="academic-card" aria-labelledby="bells-heading"><h2 id="bells-heading">Розклад дзвінків</h2><p class="muted">Один стандартний розклад копіюється в обидва семестри.</p>
          <label class="academic-year-select">Навчальний рік<select data-settings-year>${years.map((item) => `<option value="${item}" ${Number(item) === Number(year) ? 'selected' : ''}>${schoolYearLabel(item)}</option>`).join('')}</select></label>
          <form data-bell-form><div class="academic-slot-list">${timeInputs(selectedSchedule, 'bell', loadingBellSchedule)}</div><div class="academic-form-actions"><button type="button" class="secondary-button" data-settings-action="add-slot" data-slot-group="bell" ${selectedSchedule.length >= 10 || loadingBellSchedule ? 'disabled' : ''}>Додати урок</button><button type="submit" class="primary-button" ${loadingBellSchedule ? 'disabled' : ''}>Зберегти для обох семестрів</button></div></form>
        </section>
        <section class="academic-card" aria-labelledby="exception-heading"><h2 id="exception-heading">Скорочені дні</h2><p class="muted">Для дати можна задати повний список слотів, відмінний від стандартного.</p>
          <form data-exception-form><label>Дата<input name="day" type="date" value="${esc(drafts.exception?.day ?? editingException?.day ?? '')}" ${editingException ? 'readonly' : ''} required></label><label>Назва<input name="name" maxlength="100" value="${esc(drafts.exception?.name ?? editingException?.name ?? '')}" placeholder="Наприклад, передсвятковий день"></label>
          <div class="academic-slot-list">${timeInputs(exceptionSlots, 'exception')}</div><div class="academic-form-actions"><button type="button" class="secondary-button" data-settings-action="add-slot" data-slot-group="exception" ${exceptionSlots.length >= 10 ? 'disabled' : ''}>Додати урок</button><button type="submit" class="primary-button">${editingException ? 'Зберегти зміни' : 'Створити скорочений день'}</button>${editingException ? '<button type="button" class="secondary-button" data-settings-action="cancel-exception-edit">Скасувати редагування</button>' : ''}</div></form>
          <ul class="academic-list">${exceptions.map((item) => `<li><span><strong>${esc(item.day)}</strong> · ${esc(item.name || 'Скорочений день')} · ${item.slots.length} уроків</span><span class="academic-row-actions"><button type="button" class="secondary-button compact" data-settings-action="edit-exception" data-day="${esc(item.day)}">Змінити</button><button type="button" class="secondary-button compact" data-settings-action="delete-exception" data-day="${esc(item.day)}">Видалити</button></span></li>`).join('') || '<li class="muted">Винятків поки немає.</li>'}</ul>
        </section>
        ${messageRole === 'status' && message ? `<section class="academic-preview-offer"><p>Зміни збережено. Перегляньте заплановані зміни перед генерацією уроків.</p><label>Семестр<select data-preview-term>${terms.map((term) => `<option value="${esc(term.id)}" ${term.id === previewTermId ? 'selected' : ''}>${esc(term.name)} · ${schoolYearLabel(term.schoolYear)}</option>`).join('')}</select></label><button type="button" class="primary-button" data-settings-action="preview" ${terms.length ? '' : 'disabled'}>Переглянути генерацію уроків</button></section>` : ''}
      </main>`;
    restoreDrafts();
    rememberForms();
    bind();
    if (busy) setBusyControls(true);
    if (typeof focusSelector === 'function') focusSelector();
    else if (focusSelector) app.querySelector(focusSelector)?.focus();
  };

  const slotsFrom = (form) => [...form.querySelectorAll('.academic-slot-row')].map((row, index) => ({
    number: index + 1, startsAt: row.querySelector('[name="startsAt"]').value, endsAt: row.querySelector('[name="endsAt"]').value
  }));
  const captureDrafts = ({ skipBell = false } = {}) => {
    app.querySelectorAll('[data-term-form]').forEach((form) => { drafts.terms[form.dataset.termKey] = Object.fromEntries(formDataFactory(form)); });
    const calendar = app.querySelector('[data-calendar-form]');
    if (calendar) drafts.calendar = Object.fromEntries(formDataFactory(calendar));
    const bell = app.querySelector('[data-bell-form]');
    if (bell && !skipBell) drafts.bell = slotsFrom(bell);
    const exception = app.querySelector('[data-exception-form]');
    if (exception) drafts.exception = { day: exception.elements.day.value, name: exception.elements.name.value, slots: slotsFrom(exception) };
    const preview = app.querySelector('[data-preview-term]');
    if (preview) previewTermId = preview.value;
  };
  const restoreDrafts = () => {
    app.querySelectorAll('[data-term-form]').forEach((form) => {
      const values = drafts.terms[form.dataset.termKey];
      if (values) for (const [key, value] of Object.entries(values)) if (form.elements[key]) form.elements[key].value = value;
    });
    const setValues = (form, values) => { if (form && values) for (const [key, value] of Object.entries(values)) if (form.elements[key]) form.elements[key].value = value; };
    const restoreSlots = (form, slots) => {
      if (!form || !slots) return;
      const rows = form.querySelectorAll('.academic-slot-row');
      slots.forEach((slot, index) => {
        if (rows[index]) {
          rows[index].querySelector('[name="startsAt"]').value = slot.startsAt;
          rows[index].querySelector('[name="endsAt"]').value = slot.endsAt;
        }
      });
    };
    setValues(app.querySelector('[data-calendar-form]'), drafts.calendar);
    restoreSlots(app.querySelector('[data-bell-form]'), drafts.bell);
    const exception = app.querySelector('[data-exception-form]');
    if (exception && drafts.exception) {
      setValues(exception, drafts.exception);
      restoreSlots(exception, drafts.exception.slots);
      if (editingException) exception.elements.day.value = editingException.day;
    }
    const preview = app.querySelector('[data-preview-term]');
    if (preview && previewTermId) preview.value = previewTermId;
  };
  const setBusyControls = (value) => {
    app.querySelectorAll('button, input, select').forEach((control) => { control.disabled = value; });
  };
  const focusField = (formSelector, name) => () => {
    const candidate = app.querySelector(formSelector)?.elements[name];
    const control = candidate?.focus ? candidate : candidate?.[0] ?? candidate?.item?.(0);
    control?.focus?.();
  };
  const loadBellScheduleForYear = async (requestedYear, focusSelector = '[data-settings-year]') => {
    captureDrafts({ skipBell: true });
    const requestId = ++bellScheduleRequest;
    year = Number(requestedYear);
    drafts.bell = null;
    loadingBellSchedule = true;
    message = 'Завантажую розклад дзвінків…';
    messageRole = 'status';
    draw(focusSelector);
    try {
      const result = await repo.getBellScheduleForYear(year);
      if (requestId !== bellScheduleRequest) return false;
      schedule = (result?.slots ?? []).map((slot) => ({ ...slot }));
      committedYear = year;
      committedSchedule = schedule.map((slot) => ({ ...slot }));
      loadedForms.delete('bell');
      loadingBellSchedule = false;
      message = '';
      messageRole = 'status';
    } catch (error) {
      if (requestId !== bellScheduleRequest) return false;
      year = committedYear;
      schedule = committedSchedule.map((slot) => ({ ...slot }));
      loadingBellSchedule = false;
      message = error.message || 'Не вдалося завантажити розклад дзвінків.';
      messageRole = 'alert';
    }
    draw(focusSelector);
    return !loadingBellSchedule && year === Number(requestedYear);
  };
  const bind = () => {
    app.oninput = captureDrafts;
    app.onchange = (event) => captureDrafts({ skipBell: Boolean(event.target?.matches?.('[data-settings-year]')) });
    app.querySelectorAll('[data-term-form]').forEach((form) => form.addEventListener('submit', async (event) => {
      event.preventDefault(); if (busy) return;
      const values = Object.fromEntries(formDataFactory(form));
      captureDrafts(); busy = true; setBusyControls(true);
      try {
        const savedYear = Number(values.schoolYear);
        await repo.saveTerm({ ...values, schoolYear: savedYear, number: Number(values.number) });
        terms = await repo.getTerms();
        delete drafts.terms[form.dataset.termKey];
        loadedForms.delete('term:' + form.dataset.termKey);
        previewRows = null;
        if (savedYear !== year) await loadBellScheduleForYear(savedYear);
        message = 'Семестр збережено.';
        messageRole = 'status';
      }
      catch (error) { message = error.message; messageRole = 'alert'; }
      busy = false;
      const termKey = form.dataset.termKey;
      draw(() => [...app.querySelectorAll('[data-term-form]')].find((item) => item.dataset.termKey === termKey)?.elements.name.focus());
    }));
    app.querySelector('[data-calendar-form]')?.addEventListener('submit', async (event) => {
      event.preventDefault(); if (busy) return; const values = Object.fromEntries(formDataFactory(event.currentTarget)); captureDrafts(); busy = true; setBusyControls(true);
      try { await repo.saveCalendarDaysRange(values); calendarDays = await repo.getCalendarDays(); drafts.calendar = null; loadedForms.delete('calendar'); message = 'Неробочі дні збережено.'; messageRole = 'status'; previewRows = null; }
      catch (error) { message = error.message; messageRole = 'alert'; }
      busy = false; draw(focusField('[data-calendar-form]', 'from'));
    });
    app.querySelector('[data-bell-form]')?.addEventListener('submit', async (event) => {
      event.preventDefault(); if (busy || loadingBellSchedule) return; captureDrafts(); busy = true; setBusyControls(true);
      try { schedule = validateBellSlots(slotsFrom(event.currentTarget)); await repo.saveBellScheduleForYear(year, schedule); drafts.bell = null; loadedForms.delete('bell'); message = 'Розклад дзвінків збережено для обох семестрів.'; messageRole = 'status'; previewRows = null; }
      catch (error) { message = error.message; messageRole = 'alert'; }
      busy = false; draw(focusField('[data-bell-form]', 'startsAt'));
    });
    app.querySelector('[data-exception-form]')?.addEventListener('submit', async (event) => {
      event.preventDefault(); if (busy) return; captureDrafts(); const form = event.currentTarget; busy = true; setBusyControls(true);
      try { await repo.saveBellException({ day: editingException?.day ?? form.elements.day.value, name: form.elements.name.value, slots: slotsFrom(form) }); exceptions = await repo.getBellExceptions(); editingException = null; drafts.exception = null; loadedForms.delete('exception'); message = 'Скорочений день збережено.'; messageRole = 'status'; previewRows = null; }
      catch (error) { message = error.message; messageRole = 'alert'; }
      busy = false; draw(focusField('[data-exception-form]', 'day'));
    });
    app.querySelectorAll('[data-settings-action]').forEach((button) => button.addEventListener('click', async () => {
      if (busy || loadingBellSchedule) return;
      captureDrafts();
      const action = button.dataset.settingsAction, day = button.dataset.day;
      if (action === 'back') { onBack(); return; }
      if (action === 'add-school-year') {
        if (formDirty('bell') && !confirmDiscard('Відкинути незбережений розклад дзвінків?')) return;
        const nextYear = Math.max(year, ...terms.map((term) => Number(term.schoolYear))) + 1;
        const loaded = await loadBellScheduleForYear(nextYear);
        if (loaded) {
          message = '';
          messageRole = 'status';
          draw('[data-settings-year]');
        }
      }
      if (action === 'delete-day') {
        if (!confirmDelete('Видалити цей неробочий день?')) return;
        busy = true; setBusyControls(true);
        try { await repo.deleteCalendarDay(day); calendarDays = await repo.getCalendarDays(); message = 'День видалено.'; messageRole = 'status'; previewRows = null; } catch (error) { message = error.message; messageRole = 'alert'; } busy = false; draw(() => ([...app.querySelectorAll('[data-settings-action]')].find((item) => item.dataset.settingsAction === 'delete-day') ?? app.querySelector('[data-calendar-form]')?.elements.from)?.focus());
      }
      if (action === 'delete-exception') {
        if (!confirmDelete('Видалити скорочений день ' + day + '?')) return;
        busy = true; setBusyControls(true);
        try { await repo.deleteBellException(day); exceptions = await repo.getBellExceptions(); message = 'Виняток видалено.'; messageRole = 'status'; previewRows = null; } catch (error) { message = error.message; messageRole = 'alert'; } busy = false; draw(() => ([...app.querySelectorAll('[data-settings-action]')].find((item) => item.dataset.settingsAction === 'edit-exception') ?? app.querySelector('[data-exception-form]')?.elements.day)?.focus());
      }
      if (action === 'edit-exception') {
        if (formDirty('exception') && !confirmDiscard('Відкинути незбережені зміни винятку?')) return;
        drafts.exception = null;
        loadedForms.delete('exception');
        editingException = exceptions.find((item) => item.day === day) ?? null; message = ''; previewRows = null; draw(focusField('[data-exception-form]', 'day'));
      }
      if (action === 'cancel-exception-edit') { editingException = null; drafts.exception = null; loadedForms.delete('exception'); draw(() => [...app.querySelectorAll('[data-settings-action]')].find((item) => item.dataset.settingsAction === 'edit-exception')?.focus()); }
      if (action === 'add-slot') {
        const group = button.dataset.slotGroup;
        const form = button.closest('form');
        const values = slotsFrom(form);
        if (values.length < 10) values.push({ number: values.length + 1, startsAt: '', endsAt: '' });
        if (group === 'bell') { schedule = values; drafts.bell = values; }
        else { drafts.exception = { day: form.elements.day.value, name: form.elements.name.value, slots: values }; }
        draw(() => { const targetForm = app.querySelector(group === 'bell' ? '[data-bell-form]' : '[data-exception-form]'); const rows = targetForm?.querySelectorAll('.academic-slot-row') ?? []; rows.at(-1)?.querySelector('[name="startsAt"]')?.focus(); });
      }
      if (action === 'remove-slot') {
        const group = button.dataset.slotGroup, form = button.closest('form'), values = slotsFrom(form);
        if (values.length > 1) values.splice(Number(button.dataset.slotIndex), 1);
        if (group === 'bell') { schedule = values; drafts.bell = values; }
        else { drafts.exception = { day: form.elements.day.value, name: form.elements.name.value, slots: values }; }
        draw(() => { const targetForm = app.querySelector(group === 'bell' ? '[data-bell-form]' : '[data-exception-form]'); const rows = targetForm?.querySelectorAll('.academic-slot-row') ?? []; rows[Math.min(Number(button.dataset.slotIndex), rows.length - 1)]?.querySelector('[name="startsAt"]')?.focus(); });
      }
      if (action === 'preview') {
        const selectedTermId = app.querySelector('[data-preview-term]')?.value || previewTermId;
        previewTermId = selectedTermId;
        busy = true; setBusyControls(true); message = 'Завантажую прев’ю…'; messageRole = 'status'; draw('[data-settings-action="preview"]');
        try { previewRows = await repo.generateLessonsPreview(selectedTermId); message = ''; }
        catch (error) { message = error.message; messageRole = 'alert'; }
        busy = false; draw('[data-preview-heading]');
      }
    }));
    app.querySelector('[data-settings-year]')?.addEventListener('change', (event) => {
      if (busy) return;
      if (formDirty('bell') && !confirmDiscard('Відкинути незбережений розклад дзвінків?')) { event.currentTarget.value = String(year); return; }
      void loadBellScheduleForYear(Number(event.currentTarget.value));
    });
  };
  initializing = false;
  draw();
}
