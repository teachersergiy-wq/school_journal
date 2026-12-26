import { countLessonsPerJournal, validateScheduleRange, validateWeeklyScheduleEntries } from './data/weekly-schedule.js';

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const WEEKDAYS = [{ value: 1, label: 'Понеділок', short: 'Пн' }, { value: 2, label: 'Вівторок', short: 'Вт' }, { value: 3, label: 'Середа', short: 'Ср' }, { value: 4, label: 'Четвер', short: 'Чт' }, { value: 5, label: "П’ятниця", short: 'Пт' }];
const schoolYear = (year) => String(year) + '-' + String(Number(year) + 1).slice(-2);

export async function renderWeeklyScheduleSettings({ app, repo, onBack, confirmGenerate = (message) => globalThis.confirm(message) }) {
  let terms = [], journals = [], term = null, from = '', bells = [], entries = [], weekendEntries = [], weekendRangeEntries = [], overflowEntries = [];
  let mobileDay = 1, busy = false, message = '', messageRole = 'status', previewRows = null, readiness = null, loadingToken = 0;
  const setCell = (weekday, slotNumber, value) => {
    const key = weekday + ':' + slotNumber;
    if (value.journalId) entries = [...entries.filter((entry) => entry.weekday + ':' + entry.slotNumber !== key), { weekday, slotNumber, journalId: value.journalId, room: value.room || '' }];
    else entries = entries.filter((entry) => entry.weekday + ':' + entry.slotNumber !== key);
  };
  const getCell = (weekday, slotNumber) => entries.find((entry) => entry.weekday === weekday && entry.slotNumber === slotNumber) ?? { journalId: '', room: '' };
  const startForToday = (rows) => {
    const today = new Date();
    const day = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
    return rows.find((item) => item.startsOn <= day && item.endsOn >= day)
      ?? rows.find((item) => item.startsOn > day)
      ?? rows.at(-1)
      ?? null;
  };

  try {
    [terms, journals] = await Promise.all([repo.getTerms(), repo.getJournals()]);
    terms = [...terms].sort((a, b) => a.startsOn.localeCompare(b.startsOn));
    term = startForToday(terms);
    if (term) await loadDate(term.startsOn);
  } catch (error) {
    message = error.message || 'Не вдалося завантажити початкові дані.';
    messageRole = 'alert';
  }
  draw();

  async function loadDate(day) {
    if (!term) return;
    validateScheduleRange(day, term.endsOn);
    const token = ++loadingToken;
    from = day;
    entries = []; weekendEntries = []; weekendRangeEntries = []; overflowEntries = [];
    busy = true;
    message = 'Завантажуємо розклад…';
    messageRole = 'status';
    draw('[data-effective-from]');
    try {
      const [loadedEntries, rangeEntries, bellData] = await Promise.all([
        repo.getWeeklyScheduleForDate(day),
        repo.getWeeklyScheduleInRange(day, term.endsOn),
        repo.getBellScheduleForYear(term.schoolYear)
      ]);
      if (token !== loadingToken) return;
      entries = loadedEntries.filter((item) => item.weekday <= 5 && item.slotNumber <= Math.max(7, bellData.slots.length)).map((item) => ({ ...item, room: item.room ?? '' }));
      weekendEntries = loadedEntries.filter((item) => item.weekday > 5).map((item) => ({ ...item }));
      weekendRangeEntries = rangeEntries.filter((item) => item.weekday > 5).map((item) => ({ ...item }));
      overflowEntries = loadedEntries.filter((item) => item.weekday <= 5 && item.slotNumber > Math.max(7, bellData.slots.length)).map((item) => ({ ...item }));
      bells = bellData.slots ?? [];
      readiness = null;
      previewRows = null;
      busy = false;
      message = '';
      draw('[data-effective-from]');
    } catch (error) {
      if (token !== loadingToken) return;
      busy = false;
      message = error.message || 'Не вдалося завантажити тижневий розклад.';
      messageRole = 'alert';
      draw('[data-effective-from]');
    }
  }

  function draw(focusSelector = null) {
    const rowCount = Math.max(7, Math.min(10, bells.length));
    const counts = countLessonsPerJournal(entries, journals);
    const sourceTerms = terms.filter((item) => item.id !== term?.id);
    const cells = Array.from({ length: rowCount }, (_, index) => {
      const slot = index + 1;
      return `<tr><th scope="row">${slot}</th>${WEEKDAYS.map((day) => {
        const value = getCell(day.value, slot);
        const hidden = day.value === mobileDay ? '' : ' is-mobile-hidden';
        return `<td class="weekly-day-cell${hidden}" data-weekday="${day.value}" data-slot="${slot}">
          <label class="weekly-journal-cell"><span class="sr-only">${day.label}, урок ${slot}: журнал</span><select data-cell-journal data-weekday="${day.value}" data-slot="${slot}" aria-label="${day.label}, урок ${slot}, журнал"><option value="">— вікно —</option>${journals.map((journal) => `<option value="${esc(journal.id)}" ${journal.id === value.journalId ? 'selected' : ''}>${esc(journal.className)} · ${esc(journal.subject)}</option>`).join('')}</select></label>
          <label class="weekly-room-cell"><span class="sr-only">${day.label}, урок ${slot}: кабінет</span><input data-cell-room data-weekday="${day.value}" data-slot="${slot}" maxlength="80" aria-label="${day.label}, урок ${slot}, кабінет" placeholder="Кабінет" value="${esc(value.room ?? '')}"></label>
        </td>`;
      }).join('')}</tr>`;
    }).join('');
    app.innerHTML = `
      <header class="topbar"><button type="button" class="icon-button" data-weekly-action="back" aria-label="Назад">←</button><div class="topbar-title"><span class="eyebrow">НАЛАШТУВАННЯ</span><strong>Тижневий розклад</strong></div></header>
      <main class="page-content weekly-settings">
        <div class="crumb">НАЛАШТУВАННЯ <span>/</span> ТИЖНЕВИЙ РОЗКЛАД</div>
        <div class="section-heading"><div><h1>Тижневий розклад</h1><p class="muted">П’ять навчальних днів, до десяти уроків на день.</p></div></div>
        ${message ? `<p class="weekly-notice" role="${messageRole}">${esc(message)}</p>` : ''}
        ${terms.length ? `<section class="weekly-settings-card">
          <div class="weekly-controls">
            <label>Семестр<select data-weekly-term>${terms.map((item) => `<option value="${esc(item.id)}" ${item.id === term?.id ? 'selected' : ''}>${esc(item.name)} · ${schoolYear(item.schoolYear)}</option>`).join('')}</select></label>
            <label>Діє з<input type="date" data-effective-from value="${esc(from)}" min="${esc(term?.startsOn)}" max="${esc(term?.endsOn)}" required></label>
          </div>
          <div class="weekly-copy-tools">
            <label>Скопіювати день<select data-copy-from>${WEEKDAYS.map((day) => `<option value="${day.value}">${day.label}</option>`).join('')}</select></label>
            <label>У день<select data-copy-to>${WEEKDAYS.map((day) => `<option value="${day.value}" ${day.value === 2 ? 'selected' : ''}>${day.label}</option>`).join('')}</select></label>
            <button type="button" class="secondary-button" data-weekly-action="copy-day" ${busy ? 'disabled' : ''}>Копіювати день</button>
            <label>Із семестру<select data-copy-term>${sourceTerms.map((item) => `<option value="${esc(item.id)}">${esc(item.name)} · ${schoolYear(item.schoolYear)}</option>`).join('')}</select></label>
            <button type="button" class="secondary-button" data-weekly-action="copy-term" ${busy || !sourceTerms.length ? 'disabled' : ''}>Скопіювати розклад семестру</button>
          </div>
          <div class="weekly-day-tabs" role="group" aria-label="День тижня">${WEEKDAYS.map((day) => `<button type="button" class="secondary-button ${day.value === mobileDay ? 'is-active' : ''}" data-weekly-day="${day.value}" aria-pressed="${day.value === mobileDay}" ${busy ? 'disabled' : ''}>${day.short}</button>`).join('')}</div>
          <form data-weekly-form>
            <div class="weekly-grid-wrap" role="region" aria-label="Сітка тижневого розкладу" tabindex="0">
              <table class="weekly-grid"><thead><tr><th scope="col">Урок</th>${WEEKDAYS.map((day) => `<th scope="col" class="${day.value === mobileDay ? '' : 'is-mobile-hidden'}" data-weekday-heading="${day.value}">${day.label}</th>`).join('')}</tr></thead><tbody>${cells}</tbody></table>
            </div>
            ${weekendEntries.length ? `<p class="weekly-preserved-note" role="status">Записи суботи й неділі (${weekendEntries.length}) буде збережено без змін.</p>` : ''}
            ${weekendRangeEntries.some((item) => item.validFrom > from || (item.validTo && item.validTo < term?.endsOn)) ? '<p class="weekly-notice" role="alert">Записи вихідних мають різні дати дії. Збереження заблоковано, щоб не змінити їх непомітно.</p>' : ''}
            ${overflowEntries.length ? `<p class="weekly-preserved-note" role="status">Записи за слотами понад ${rowCount} (${overflowEntries.length}) буде збережено без змін.</p>` : ''}
            <section class="weekly-counts" aria-labelledby="weekly-counts-heading"><h2 id="weekly-counts-heading">Уроків на тиждень</h2><ul>${counts.map((row) => `<li>${esc(row.className)} · ${esc(row.subject)}: <strong>${row.lessonsPerWeek}</strong></li>`).join('')}</ul></section>
            <button type="submit" class="primary-button" data-weekly-save ${busy ? 'disabled' : ''}>Зберегти й перевірити готовність</button>
          </form>
          ${readiness ? renderReadiness(readiness, previewRows) : ''}
        </section>` : '<p class="weekly-notice" role="alert">Спочатку створіть семестри в налаштуваннях.</p>'}
      </main>`;
    const termSelect = app.querySelector('[data-weekly-term]');
    termSelect?.addEventListener('change', async (event) => {
      if (busy) return;
      const next = terms.find((item) => item.id === event.currentTarget.value);
      if (!next) return;
      term = next;
      readiness = null; previewRows = null;
      await loadDate(term.startsOn);
    });
    app.querySelector('[data-effective-from]')?.addEventListener('change', (event) => {
      if (!busy && term) void loadDate(event.currentTarget.value);
    });
    app.querySelector('[data-weekly-form]')?.addEventListener('change', (event) => {
      const target = event.target;
      if (target?.matches?.('[data-cell-journal]')) setCell(Number(target.dataset.weekday), Number(target.dataset.slot), { ...getCell(Number(target.dataset.weekday), Number(target.dataset.slot)), journalId: target.value });
      if (target?.matches?.('[data-cell-room]')) setCell(Number(target.dataset.weekday), Number(target.dataset.slot), { ...getCell(Number(target.dataset.weekday), Number(target.dataset.slot)), room: target.value });
      readiness = null; previewRows = null;
      const focus = target?.matches?.('[data-cell-room]')
        ? `[data-cell-room][data-weekday="${target.dataset.weekday}"][data-slot="${target.dataset.slot}"]`
        : target?.matches?.('[data-cell-journal]')
          ? `[data-cell-journal][data-weekday="${target.dataset.weekday}"][data-slot="${target.dataset.slot}"]`
          : null;
      draw(focus);
    });
    app.querySelector('[data-weekly-form]')?.addEventListener('input', (event) => {
      const target = event.target;
      if (target?.matches?.('[data-cell-room]')) {
        setCell(Number(target.dataset.weekday), Number(target.dataset.slot), { ...getCell(Number(target.dataset.weekday), Number(target.dataset.slot)), room: target.value });
        readiness = null; previewRows = null;
      }
    });
    app.querySelectorAll('[data-weekly-day]').forEach((button) => button.addEventListener('click', () => {
      mobileDay = Number(button.dataset.weeklyDay);
      draw(`[data-weekly-day="${mobileDay}"]`);
    }));
    app.querySelectorAll('[data-weekly-action]').forEach((button) => button.addEventListener('click', async () => {
      if (busy) return;
      const action = button.dataset.weeklyAction;
      if (action === 'back') { onBack(); return; }
      if (action === 'copy-day') {
        const source = Number(app.querySelector('[data-copy-from]')?.value);
        const target = Number(app.querySelector('[data-copy-to]')?.value);
        if (source === target) { message = 'Оберіть інший день для копіювання.'; messageRole = 'alert'; draw('[data-copy-from]'); return; }
        const copied = entries.filter((item) => item.weekday === source).map((item) => ({ ...item, weekday: target }));
        const copiedOverflow = overflowEntries.filter((item) => item.weekday === source).map((item) => ({ ...item, weekday: target }));
        entries = [...entries.filter((item) => item.weekday !== target), ...copied];
        overflowEntries = [...overflowEntries.filter((item) => item.weekday !== target), ...copiedOverflow];
        readiness = null; previewRows = null; message = 'День скопійовано. Збережіть зміни.'; messageRole = 'status';
        draw('[data-copy-from]');
      }
      if (action === 'copy-term') {
        const sourceTerm = terms.find((item) => item.id === app.querySelector('[data-copy-term]')?.value);
        if (!sourceTerm) return;
        busy = true; draw('[data-copy-term]');
        try {
          const copiedRows = await repo.getWeeklyScheduleForDate(sourceTerm.startsOn);
          const gridSize = Math.max(7, bells.length);
          entries = copiedRows.filter((item) => item.weekday <= 5 && item.slotNumber <= gridSize).map((item) => ({ ...item, room: item.room ?? '' }));
          overflowEntries = copiedRows.filter((item) => item.weekday <= 5 && item.slotNumber > gridSize).map((item) => ({ ...item, room: item.room ?? '' }));
          readiness = null; previewRows = null; message = 'Розклад семестру скопійовано. Збережіть зміни.'; messageRole = 'status';
        } catch (error) { message = error.message || 'Не вдалося скопіювати розклад семестру.'; messageRole = 'alert'; }
        busy = false; draw('[data-copy-term]');
      }
    }));
    app.querySelector('[data-weekly-form]')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (busy || !term) return;
      const selectedEntries = [...entries, ...weekendEntries, ...overflowEntries];
      if (weekendRangeEntries.some((item) => item.validFrom > from || (item.validTo && item.validTo < term.endsOn))) {
        message = 'Збереження заблоковано: спершу потрібно узгодити записи суботи й неділі з різними датами дії.';
        messageRole = 'alert'; draw('[data-weekly-save]'); return;
      }
      try {
        validateScheduleRange(from, term.endsOn);
        validateWeeklyScheduleEntries(selectedEntries, journals);
      } catch (error) { message = error.message; messageRole = 'alert'; draw('[data-weekly-save]'); return; }
      busy = true; message = 'Зберігаємо розклад…'; messageRole = 'status'; draw('[data-weekly-save]');
      try {
        await repo.setWeeklySchedule(from, term.endsOn, selectedEntries);
        const [savedEntries, rangeEntries, preview, planCounts, calendarDays, bellData] = await Promise.all([
          repo.getWeeklyScheduleForDate(from),
          repo.getWeeklyScheduleInRange(from, term.endsOn),
          repo.generateLessonsPreview(term.id),
          repo.getLessonPlanCounts(term.id),
          repo.getCalendarDays(term.startsOn, term.endsOn),
          repo.getBellScheduleForYear(term.schoolYear)
        ]);
        entries = savedEntries.filter((item) => item.weekday <= 5 && item.slotNumber <= Math.max(7, bellData.slots.length)).map((item) => ({ ...item, room: item.room ?? '' }));
        weekendEntries = savedEntries.filter((item) => item.weekday > 5).map((item) => ({ ...item }));
        weekendRangeEntries = rangeEntries.filter((item) => item.weekday > 5).map((item) => ({ ...item }));
        overflowEntries = savedEntries.filter((item) => item.weekday <= 5 && item.slotNumber > Math.max(7, bellData.slots.length)).map((item) => ({ ...item }));
        previewRows = preview;
        readiness = buildReadiness({ entries, preview, planCounts, calendarDays, bells: bellData.slots ?? [] });
        message = 'Розклад збережено. Перевірте готовність перед генерацією уроків.';
        messageRole = 'status';
      } catch (error) {
        message = error.message || 'Не вдалося зберегти або перевірити розклад.';
        messageRole = 'alert';
      }
      busy = false; draw('[data-weekly-save]');
    });
    app.querySelector('[data-generate-lessons]')?.addEventListener('click', async () => {
      if (busy || !term || !confirmGenerate('Згенерувати заплановані уроки цього семестру?')) return;
      busy = true; message = 'Створюємо заплановані уроки…'; messageRole = 'status'; draw('[data-generate-lessons]');
      try {
        await repo.generateLessons(term.id);
        previewRows = await repo.generateLessonsPreview(term.id);
        message = 'Уроки сформовано.';
        messageRole = 'status';
      } catch (error) { message = error.message || 'Не вдалося сформувати уроки.'; messageRole = 'alert'; }
      busy = false; draw('[data-generate-lessons]');
    });
    if (focusSelector) app.querySelector(focusSelector)?.focus();
    if (busy) app.querySelectorAll('button, input, select').forEach((control) => { control.disabled = true; });
  }

  function buildReadiness({ entries: configured, preview, planCounts, calendarDays, bells: bellSlots }) {
    const warnings = [];
    if (!configured.some((entry) => entry.weekday <= 5)) warnings.push('Для семестру ще не задано тижневий розклад.');
    if (!bellSlots.length) warnings.push('Для цього навчального року не задано дзвінки.');
    if (!calendarDays.length) warnings.push('Для семестру не внесено неробочі дні.');
    for (const row of preview) {
      const topicCount = Number(planCounts[row.journalId] ?? 0);
      const lessonCount = Number(row.toCreate ?? 0) + Number(row.alreadyExist ?? 0);
      if (topicCount < lessonCount) warnings.push(`${row.classGrade}-${row.classLetter} · ${row.subjectName}: тем (${topicCount}) менше, ніж уроків (${lessonCount}).`);
      if (topicCount > lessonCount) warnings.push(`${row.classGrade}-${row.classLetter} · ${row.subjectName}: тем (${topicCount}) більше, ніж уроків (${lessonCount}).`);
    }
    return { warnings, lessonCount: preview.reduce((total, row) => total + Number(row.toCreate ?? 0), 0) };
  }

  function renderReadiness(result, preview) {
    const warnings = result.warnings.length
      ? `<ul class="weekly-readiness-warnings">${result.warnings.map((warning) => `<li>${esc(warning)}</li>`).join('')}</ul>`
      : '<p>За перевірками зауважень немає.</p>';
    return `<section class="weekly-readiness" aria-live="polite"><h2>Готовність до генерації</h2>${warnings}${preview?.length ? `<div class="table-wrap"><table><thead><tr><th>Клас</th><th>Предмет</th><th>Нові</th><th>Є</th><th>Неробочі</th><th>Прибрати</th><th>Залишити з даними</th></tr></thead><tbody>${preview.map((row) => `<tr><td>${esc(row.classGrade)}-${esc(row.classLetter)}</td><td>${esc(row.subjectName)}</td><td>${esc(row.toCreate)}</td><td>${esc(row.alreadyExist)}</td><td>${esc(row.skippedCalendar)}</td><td>${esc(row.toRemove)}</td><td>${esc(row.keptWithData)}</td></tr>`).join('')}</tbody></table></div>` : '<p>Немає журналів для прев’ю.</p>'}<button type="button" class="primary-button" data-generate-lessons>Підтвердити й сформувати уроки</button></section>`;
  }
}
