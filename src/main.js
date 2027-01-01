import { settingsGearButton, renderSettingsContent, renderTopicJournalPicker, hasUnsavedSettingsWork, bindSettingsLinks, setupReturnTarget, settingsScreenFor, runSettingsSignOut, activateSettingsGear } from './settings-ui.js';
import { applyLessonHomeworkTemplate, applySavedLessonHomework, setLessonHomeworkError, renderPreservingLessonDrafts } from './data/lesson-homework.js';
import { topicRanges } from './data/topic-columns.js';
import { calculateSummaryAverages } from './data/term-columns.js';
import { bindTopicColumns } from './topic-columns-ui.js';
import { bindTermColumns } from './term-columns-ui.js';
import { captureQuickGridView, createQuickSummaryRefresh, restoreQuickGridFocus } from './data/quick-summary-refresh.js';
import { createRepository } from './data.js';
import { decodeStudentCsv, getSchoolYearOptions, parseStudentImport, validateSubjectName } from './data/setup.js';
import { buildJournalCsv, journalCsvFilename } from './data/journal-export.js';
import { buildReplacementsCsv, getReplacementRange, localIsoDate, replacementsCsvFilename } from './data/replacements.js';
import { shouldCloseLessonMenu } from './data/lesson-menu.js';
import { getLessonImpact } from './data/lesson-impact.js';
import { resolveLessonMutationState } from './data/lesson-marks.js';
import { createJournalContext, selectJournalContext, rememberJournalTab, navigateJournalTab, journalWeekRows, journalGridTerm, createRequestTracker, canSwitchJournalTab, waitForQuickJournalBeforeTermSwitch, applySequenceTermSelection, JOURNAL_TABS } from './data/journal-context.js';
import { selectJournalTerm, getDesktopJournalEmptyState, renderDesktopJournalTable } from './data/journal-grid-desktop.js';
import { sortJournals } from './data/journals.js';
import { createQuickJournalQueue } from './data/quick-journal.js';
import { bindQuickJournal, renderTouchQuickPanel } from './quick-journal-ui.js';
import { positionJournalAtPlannedLesson } from './data/journal-grid-position.js';
import { loadJournalGridInputs } from './data/journal-grid-load.js';
import { getLessonStatusActions, getLessonWorkTypePresentation, requiresLessonStatusConfirmation } from './data/lesson-status-model.js';
import { lessonsForTerm, initialLessonListTarget, nextLessonId, canMarkLessonHeld, lessonStatusEditAction } from './data/lesson-list.js';
import { runJournalMarkChange as performJournalMarkChange, saveOnceWithRefresh as performSaveOnceWithRefresh } from './data/save-state.js';
import { sequenceNeighbors, orderedLessonIds, createSequenceRequests, createLessonWrites, canMoveInSequence } from './data/sequence-nav.js';
import { captureLessonDrafts, captureLessonFocus, resetLessonManagementState, restoreLessonDrafts, restoreLessonFocus, shouldRestoreLessonFocus } from './data/lesson-ui-state.js';
import { confirmPlanEditorNavigation, createNavigationState, journalsForClass, journalsForPair, navigateBack, navigateTo } from './navigation.js';
import { isLessonPlanDirty, parseLessonPlanPaste } from './data/lesson-plan.js';
import { renderAcademicSettings } from './academic-settings-ui.js';
import { renderWeeklyScheduleSettings } from './weekly-schedule-ui.js';
import { renderSetupWizard } from './setup-wizard-ui.js';
import { loadSetupReadiness } from './data/setup-readiness.js';
import { invalidateScheduleCache, renderScheduleCardHtml, renderDayScheduleSlotsHtml, getVisibleWeekDays, renderWeekGridMarkup, renderWeekMobileNavHtml, resolveWeekMobileDay, shiftIsoDate, shiftIsoWeek, weekStartIso, weekDayIndex } from './data/schedule.js';

const app = document.querySelector('#app');
const repo = createRepository(window.SCHOOL_JOURNAL_CONFIG);
const quickQueue = createQuickJournalQueue();
const journalWeekRequests = createRequestTracker();
const sequenceRequests = createSequenceRequests();
const lessonWrites = createLessonWrites();
let lessonDraftBaseline = '[]';
const saveOnceWithRefresh = (...args) => lessonWrites.track(performSaveOnceWithRefresh(...args));
const runJournalMarkChange = (...args) => lessonWrites.track(performJournalMarkChange(...args));
const quickFailures = new Map();
let quickBinding = null;
function initialState() { return { journalContext: createJournalContext(), setupClasses: [], setupStudents: [], setupYears: [], setupClassId: '', setupCreatingClass: false, setupSubjects: [], setupImportRows: [], setupImportText: '', setupBusy: false, setupNotice: '', user: null, screen: 'signin', nav: createNavigationState(), journals: [], journal: null, selectedClassId: null, lessons: [], lesson: null, windowData: null, focusDate: null, gridMonth: null, gridData: null, gridFocusLessonId: null, gridDesktop: false, gridTerms: [], journalTerms: [], gridTermId: null, gridRange: null, gridRequest: 0, focusStudentId: null, dialogMode: false, dialogStudentId: null, gridScrollLeft: 0, gridScrollTop: 0, lessonMenu: null, showFutureLessons: false, lessonStatusConfirm: null, lessonStatusNote: '', lessonManagementError: '', lessonRestoreAllowed: false, homeworkDrafts: {}, homeworkErrors: {}, homeworkSaving: {}, lessonHomeworkErrors: {}, lessonListInitialId: null, lessonListNextId: null, lessonListError: '', replacementTab: 'made', replacementPeriod: 'month', replacementFrom: '', replacementTo: '', replacementPeriods: null, replacementRows: [], replacementFilter: '', replacementError: '', replacementNotice: '', sequenceRows: [], sequenceTerms: [], sequencePlanItems: [], sequenceTermId: 'all', sequencePage: 0, showInactiveSequence: false, sequenceError: '', sequencePreview: null, sequenceGenerating: false, sequenceResult: null, planEditorTerms: [], planEditorAllItems: [], planEditorTermId: '', planEditorItems: [], planEditorOriginal: '[]', planEditorPasteText: '', planEditorPastePreview: null, planEditorError: '', planEditorNotice: '', planEditorLoading: false, planEditorSaving: false, homeDate: localIsoDate(), homeScheduleRows: [], homeScheduleDate: null, homeScheduleLoadingDate: null, homeScheduleError: '', weekStart: weekStartIso(), weekRows: [], weekLoadedStart: null, weekLoadingStart: null, weekError: '', weekMobileDay: 0 }; }
const s = initialState();
const refreshQuickSummaries = createQuickSummaryRefresh({
  queue: quickQueue,
  hasDraft: () => Boolean(quickBinding?.hasDraft),
  isCurrent: () => s.screen === 'grid' && Boolean(s.gridSummary || s.gridTopics),
  load: async () => {
    const journalId = s.journal.id, term = s.gridSummary?.term, request = s.gridRequest;
    const topicLessons = s.gridTopics?.lessons ?? s.lessons;
    const [topics, summaryData] = await Promise.all([
      s.gridTopics ? repo.getTopicJournalData(journalId, topicLessons) : null,
      term ? repo.getSummaryJournalData(journalId, term, s.journal.schoolYear, s.gridTerms) : null
    ]);
    const summary = summaryData
      ? { ...s.gridSummary, data: { ...summaryData, averages: s.gridTopics && topics
          ? calculateSummaryAverages((s.gridData?.students ?? []).map((student) => student.id),
              s.gridTerms, term, s.journal.schoolYear, s.gridTopics.ranges, topics, summaryData.marks)
          : s.gridSummary?.data?.averages ?? {} } }
      : null;
    return { journalId, request, topics, summary };
  },
  apply: ({ journalId, request, topics, summary }) => {
    if (s.journal?.id !== journalId || s.gridRequest !== request) return;
    const view = captureQuickGridView(app, document.activeElement);
    s.gridScrollLeft = view.left; s.gridScrollTop = view.top;
    if (topics && s.gridTopics) s.gridTopics.data = topics;
    if (summary && s.gridSummary) s.gridSummary.data = summary;
    s.gridRestoreScroll = true; s.gridRestoreFocus = null;
    render();
    restoreQuickGridFocus(app, view.focus);
  },
  onError: (error) => {
    const status = app.querySelector('[data-quick-status]');
    if (status) status.textContent = 'Не вдалося оновити підсумки. ' + (error.message || 'Повторіть спробу.');
    else alert('Не вдалося оновити підсумки.');
  }
});
const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const date = (v) =>
  new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(v + 'T12:00:00'));
const assessmentKindLabels = {
  current: 'поточна',
  independent: 'самостійна',
  control: 'контрольна',
  thematic: 'тематична',
  board: 'біля дошки'
};

function desktopNav() {
  const active = s.screen === 'home' ? 'home'
    : s.screen === 'week' ? 'week'
    : ['settings', 'topic-picker'].includes(s.screen) ? null : 'journals';
  const item = (screen, action, icon, label) =>
    `<button type="button" class="nav-item ${active === screen ? 'active' : ''}" data-action="${action}" ${active === screen ? 'aria-current="page"' : ''}><span aria-hidden="true">${icon}</span><small>${label}</small></button>`;
  return '<nav class="desktop-nav" aria-label="Головна навігація">'
    + item('home', 'home', '⌂', 'Сьогодні')
    + item('week', 'week', '▦', 'Тиждень')
    + item('journals', 'journals', '▤', 'Журнали')
    + '</nav>';
}

function journalTabName() { return s.screen === 'planned-lessons' ? 'lessons' : s.screen; }
function journalTabs() {
  if (!s.journal || !JOURNAL_TABS.includes(journalTabName())) return '';
  return '<nav class="journal-tabs" aria-label="Розділи журналу">' + [['grid','Таблиця'],['lessons','Уроки'],['plan-editor','План тем'],['journal-week','Розклад']].map(([id,label]) =>
    '<button type="button" data-action="journal-tab" data-tab="' + id + '" ' + (journalTabName() === id ? 'aria-current="page"' : '') + '>' + label + '</button>').join('') + '</nav>';
}
function journalContextHeader() {
  const planned = s.screen === 'planned-lessons';
  const terms = planned ? (s.sequenceTerms ?? []) : (s.journalTerms ?? []);
  const selected = planned ? (s.sequenceTermId || 'all')
    : terms.some((term) => term.id === s.journalContext.termId) ? s.journalContext.termId : terms[0]?.id ?? '';
  return '<section class="journal-context-bar" aria-label="Контекст журналу"><div class="journal-context-title"><span>' +
    esc(s.journal.className) + ' · ' + esc(s.journal.subject) + '</span></div>' +
    ((terms.length || planned) ? '<label>Семестр<select data-journal-term aria-label="Семестр">' +
      (planned ? '<option value="all" ' + (selected === 'all' ? 'selected' : '') + '>Увесь навчальний рік</option>' : '') +
      terms.map((term) => '<option value="' + esc(term.id) + '" ' + (term.id === selected ? 'selected' : '') + '>' + esc(term.name) + '</option>').join('') +
      '</select></label>' : '') + '</section>';
}
function header(title, back = true) {
  const journalMode = Boolean(s.journal && JOURNAL_TABS.includes(journalTabName()) && s.screen !== 'lesson');
  return `<header class="topbar">${s.user && back ? '<button class="icon-button" data-action="back" aria-label="Назад">←</button>' : '<span class="brand-mark">Ш</span>'}<div class="topbar-title"><span class="eyebrow">ШКІЛЬНИЙ ЖУРНАЛ</span>${journalMode ? '<strong>Класний журнал</strong>' : '<strong>' + esc(title) + '</strong>'}</div>${s.user ? desktopNav() : ''}${s.user && s.screen === 'home' ? '<button type="button" class="icon-button theme-trigger" data-action="theme-cycle" aria-label="Змінити тему" title="Змінити тему">◐ <span>Тема</span></button>' : ''}${s.user && s.screen !== 'home' ? '<button type="button" class="icon-button home-button" data-action="home" aria-label="Головна">⌂</button>' : ''}${s.user ? settingsGearButton(setupMissingCount()) : ''}</header>` +
    (journalMode ? journalContextHeader() : '') + journalTabs();
}

function nav() {
  return '<nav class="bottom-nav" aria-label="Нижня навігація">'
    + '<button class="nav-item ' + (s.screen === 'journals' ? 'active' : '') + '" data-action="journals"><span>▤</span><small>Журнали</small></button>'
    + '<button class="nav-item ' + (s.screen === 'week' ? 'active' : '') + '" data-action="week"><span>▦</span><small>Тиждень</small></button>'
    + '<button class="nav-item ' + (s.screen === 'settings' ? 'active' : '') + '" data-action="settings"><span aria-hidden="true">⚙</span><small>Налаштування</small></button>'
    + '</nav>';
}

function signIn(message = '') {
  app.innerHTML = `<section class="signin-page"><div class="signin-brand"><div class="brand-mark brand-mark-large">Ш</div><p class="eyebrow">ВАШ РОБОЧИЙ ПРОСТІР</p><h1>Шкільний<br>журнал</h1><p class="muted">Уроки, оцінки та щоденна робота класу — в одному місці.</p></div><form id="login" class="signin-card"><div><span class="eyebrow">ВХІД ДО СИСТЕМИ</span><h2>Вітаємо!</h2><p class="muted">Увійдіть, щоб відкрити свої журнали.</p></div><label class="field-label" for="email">Електронна пошта</label><input id="email" name="email" type="email" autocomplete="username" placeholder="teacher@example.com" required><label class="field-label" for="password">Пароль</label><input id="password" name="password" type="password" autocomplete="current-password" placeholder="Введіть пароль" required>${message ? `<p class="form-error" role="alert">${esc(message)}</p>` : ''}<button class="primary-button full-button">Увійти <span>›</span></button><p class="demo-note"><span class="status-dot"></span> ${repo.mode === 'mock' ? 'Демонстраційний режим · дані вигадані' : 'Захищений режим · лише перегляд'}</p></form><p class="signin-foot">Немає реєстрації та відновлення пароля в цій версії.</p></section>`;
  document.querySelector('#login').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    try {
      s.user = await repo.signIn(f.get('email'), f.get('password'));
      s.journals = await repo.getJournals();
      s.nav = createNavigationState('home');
      s.screen = 'home';
      render();
    } catch (err) {
      signIn(err.message);
    }
  });
}

let homeSetupStatus = null;
let homeSetupLoading = false;
let wizardTermId = null;
let wizardJournalId = null;
let wizardReturnStep = null;

function openSettingsLink(action) {
  if (action === 'setup-wizard') return openSetupWizard();
  if (action === 'replacements') return void openReplacements();
  if (action === 'sign-out') return void signOutFromSettings();
  const screen = settingsScreenFor(action);
  if (!screen) return;
  s.nav = navigateTo(s.nav, screen);
  s.screen = screen;
  if (screen === 'classes-setup') {
    s.setupCreatingClass = false; s.setupNotice = ''; s.setupImportRows = []; s.setupImportText = '';
    void loadSetupClasses().then(() => { if (s.screen === screen) classSetup(); })
      .catch((error) => { s.setupNotice = error.message; if (s.screen === screen) classSetup(); });
  } else if (screen === 'journals-setup') {
    s.setupNotice = ''; render();
  } else render();
}

async function signOutFromSettings() {
  const dirty = hasUnsavedSettingsWork({ planDirty: s.screen === 'plan-editor' && planEditorDirty(),
    quickPending: quickQueue.pending, quickDraft: quickBinding?.hasDraft,
    controls: app.querySelectorAll('form input, form textarea, form select') });
  return runSettingsSignOut({
    dirty,
    confirm: () => window.confirm('Є незбережені зміни або незавершене збереження. Вийти з облікового запису?'),
    finishDraft: quickBinding?.hasDraft ? () => quickBinding.finish() : null,
    whenIdle: () => quickQueue.whenIdle(),
    signOut: () => repo.signOut(),
    clear: () => {
      for (const key of Object.keys(s)) delete s[key];
      Object.assign(s, initialState());
      quickBinding = null; homeSetupStatus = null; homeSetupLoading = false;
      wizardTermId = null; wizardJournalId = null; wizardReturnStep = null;
      signIn();
    },
    showError: (error) => window.alert(error.message || 'Не вдалося вийти з облікового запису.')
  });
}

function openSetupWizard() {
  wizardReturnStep = null;
  s.nav = navigateTo(s.nav, 'setup-wizard');
  s.screen = 'setup-wizard';
  render();
}

function returnFromSetupScreen() {
  if (!canLeaveSettingsDraft()) return;
  if (setupReturnTarget(s.nav) !== 'journals') {
    s.nav = navigateBack(s.nav);
    s.screen = s.nav.current.screen;
  } else {
    s.nav = navigateTo(s.nav, 'journals');
    s.screen = 'journals';
  }
  homeSetupStatus = null;
  render();
}

function activeSettingsDraft() {
  return ['academic-settings', 'weekly-settings'].includes(s.screen)
    ? app.settingsDraftState?.() ?? { busy: false, dirty: false }
    : { busy: false, dirty: false };
}

function canLeaveSettingsDraft() {
  const state = activeSettingsDraft();
  if (state.busy) { window.alert('Дочекайтеся завершення операції.'); return false; }
  return !state.dirty || window.confirm('Є незбережені зміни. Вийти без збереження?');
}

function openWizardStep(step, termId, journalId) {
  wizardReturnStep = step;
  wizardTermId = termId;
  wizardJournalId = journalId;
  if (['terms', 'calendar', 'bells'].includes(step)) {
    s.setupSection = { terms: 'terms-heading', calendar: 'calendar-heading', bells: 'bells-heading' }[step];
    s.nav = navigateTo(s.nav, 'academic-settings'); s.screen = 'academic-settings'; render();
  } else if (step === 'classes') {
    s.nav = navigateTo(s.nav, 'classes-setup'); s.screen = 'classes-setup';
    s.setupCreatingClass = false; s.setupNotice = ''; s.setupImportRows = []; s.setupImportText = '';
    render();
    loadSetupClasses().then(classSetup).catch((error) => { s.setupNotice = error.message; classSetup(); });
  } else if (step === 'journals') {
    s.nav = navigateTo(s.nav, 'journals-setup'); s.screen = 'journals-setup'; s.setupNotice = ''; render();
  } else if (step === 'weekly') {
    s.nav = navigateTo(s.nav, 'weekly-settings'); s.screen = 'weekly-settings'; render();
  } else if (['topics', 'generation'].includes(step)) {
    s.journal = s.journals.find((item) => item.id === journalId) ?? s.journal;
    if (!s.journal) return;
    if (step === 'topics') void openLessonPlanEditor(termId);
    else void openPlannedLessons(termId);
  }
}

function setupMissingCount() {
  return homeSetupStatus && !homeSetupStatus.error ? Math.max(0, Number(homeSetupStatus.missing) || 0) : 0;
}

function updateSetupBadges() {
  const count = setupMissingCount();
  const label = count ? `Налаштування, невиконаних кроків: ${count}` : 'Налаштування';
  const gear = app.querySelector('.settings-gear');
  if (gear) {
    gear.setAttribute('aria-label', label);
    gear.title = count ? `Невиконаних кроків: ${count}` : 'Налаштування';
    gear.innerHTML = '⚙' + (count ? `<span class="setup-count-badge" aria-hidden="true">${count}</span>` : '');
  }
  const wizard = app.querySelector('[data-settings-link="setup-wizard"]');
  if (wizard) {
    wizard.setAttribute('aria-label', count ? `Майстер налаштування, невиконаних кроків: ${count}` : 'Майстер налаштування');
    wizard.innerHTML = 'Майстер налаштування'
      + (count ? `<span class="setup-count-badge" aria-hidden="true">${count}</span>` : '')
      + '<span aria-hidden="true">›</span>';
  }
}

function ensureSetupStatus() {
  if (!s.user || homeSetupStatus || homeSetupLoading) return;
  homeSetupLoading = true;
  loadSetupReadiness(repo, null, localIsoDate())
    .then((result) => { homeSetupStatus = { missing: result.steps.filter((step) => !step.complete).length }; })
    .catch((error) => { homeSetupStatus = { error: error.message || 'Не вдалося перевірити готовність.' }; })
    .finally(() => {
      homeSetupLoading = false;
      updateSetupBadges();
      if (s.screen === 'home') render();
    });
}

function homeSetupReminder() {
  if (!homeSetupStatus?.error) return '';
  return `<section class="info-banner" role="status"><p>${esc(homeSetupStatus.error)}</p><button type="button" class="secondary-button" data-action="setup-retry">Повторити</button></section>`;
}

function home() {
  const day = s.homeDate || localIsoDate();
  const loaded = s.homeScheduleDate === day, loading = s.homeScheduleLoadingDate === day;
  const rows = loaded ? s.homeScheduleRows : [];
  const dateLabel = new Intl.DateTimeFormat('uk-UA', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(day + 'T12:00:00'));
  const cards = renderDayScheduleSlotsHtml(rows, 'home');
  app.innerHTML = `${header('Сьогодні', false)}<main class="page-content home-schedule-page">
    <section class="welcome-row"><div><p class="eyebrow">РОБОЧИЙ ДЕНЬ</p><h1>Мій розклад</h1><p class="muted">Уроки, класи та теми на обраний день.</p></div><div class="welcome-icon" aria-hidden="true">✦</div></section>
    ${homeSetupReminder()}
    <section class="home-date-toolbar" aria-label="Навігація датами">
      <button type="button" class="secondary-button" data-action="home-day-shift" data-offset="-1" aria-label="Попередній день">←</button>
      <div class="home-date-label"><strong>${esc(dateLabel)}</strong><button type="button" class="text-button" data-action="home-today">Сьогодні</button></div>
      <button type="button" class="secondary-button" data-action="home-day-shift" data-offset="1" aria-label="Наступний день">→</button>
    </section>
    <div class="home-schedule-heading"><h2>Розклад уроків</h2><span class="count-pill">${loaded ? rows.length + (rows.length === 1 ? ' урок' : rows.length >= 2 && rows.length <= 4 ? ' уроки' : ' уроків') : '…'}</span></div>
    ${s.homeScheduleError && loaded ? `<div class="info-banner home-schedule-error" role="alert"><p>${esc(s.homeScheduleError)}</p><button type="button" class="secondary-button" data-action="home-reload">Повторити</button></div>` : ''}
    ${loading || (!loaded && !s.homeScheduleError) ? '<div class="home-schedule-state" role="status">Завантажуємо розклад…</div>' : ''}
    ${loaded && rows.length ? `<section class="day-schedule-list" aria-label="Уроки за слотами">${cards}</section>` : ''}
    ${loaded && !rows.length && !s.homeScheduleError ? `<div class="home-schedule-empty"><span aria-hidden="true">☀</span><strong>${day === localIsoDate() ? 'Сьогодні уроків немає' : 'На цей день уроків немає'}</strong><p>Вихідний, канікули або на цей день не заплановано занять.</p></div>` : ''}
  </main>${nav()}`;
  app.querySelectorAll('[data-home-lesson]').forEach((button) => button.addEventListener('click', () => openScheduleLesson(button.dataset.homeLesson, button.dataset.homeJournal)));
  if (!loaded && !loading && !s.homeScheduleError) {
    s.homeScheduleLoadingDate = day;
    repo.getDaySchedule(day, null).then((items) => {
      if (s.homeDate !== day) return;
      s.homeScheduleRows = items; s.homeScheduleDate = day; s.homeScheduleError = '';
    }).catch((error) => {
      if (s.homeDate !== day) return;
      s.homeScheduleRows = []; s.homeScheduleDate = day;
      s.homeScheduleError = error.message || 'Не вдалося завантажити розклад.';
    }).finally(() => {
      if (s.homeScheduleLoadingDate === day) s.homeScheduleLoadingDate = null;
      if (s.homeDate === day && s.screen === 'home') render();
    });
  }
}



function weekSchedule() {
  const start = weekStartIso(s.weekStart || localIsoDate());
  const loaded = s.weekLoadedStart === start;
  const loading = s.weekLoadingStart === start;
  const rows = loaded ? s.weekRows : [];
  const calendarDays = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(start + 'T12:00:00'); day.setDate(day.getDate() + index);
    const iso = localIsoDate(day);
    return { iso, date: day, rows: rows.filter((row) => row.day === iso), weekday: new Intl.DateTimeFormat('uk-UA', { weekday: 'short' }).format(day), dayNumber: day.getDate(), emptyLabel: day.getDay() === 0 || day.getDay() === 6 ? 'Вихідний' : 'Канікули або уроків немає' };
  });
  const days = getVisibleWeekDays(calendarDays);
  s.weekMobileDay = resolveWeekMobileDay(s.weekMobileDay, days, loaded);
  const range = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long' });
  const gridMarkup = renderWeekGridMarkup(days, s.weekMobileDay);
  app.innerHTML = `${header('Тижневий розклад')}<main class="page-content week-page">
    <section class="home-date-toolbar" aria-label="Навігація тижнями">
      <button type="button" class="secondary-button" data-action="week-shift" data-offset="-1" aria-label="Попередній тиждень">←</button>
      <div class="home-date-label"><strong>${range.format(calendarDays[0].date)} – ${range.format(calendarDays[6].date)}</strong><button type="button" class="text-button" data-action="week-current">Поточний тиждень</button></div>
      <button type="button" class="secondary-button" data-action="week-shift" data-offset="1" aria-label="Наступний тиждень">→</button>
    </section>
    ${s.weekError ? `<div class="info-banner" role="alert">${esc(s.weekError)} <button class="secondary-button" data-action="week-reload">Повторити</button></div>` : ''}
    ${loading || (!loaded && !s.weekError) ? '<div class="home-schedule-state" role="status">Завантажуємо тижневий розклад…</div>' : ''}
    ${loaded ? `${renderWeekMobileNavHtml(days.map((day) => ({ weekday: new Intl.DateTimeFormat('uk-UA', { weekday: 'short' }).format(day.date) })), s.weekMobileDay)}<div class="week-grid" data-visible-days="${days.length}">${gridMarkup}</div>` : ''}
  </main>`;
  app.querySelectorAll('.week-grid [data-grid-column]').forEach((element) => { element.style.gridColumn = element.dataset.gridColumn; element.style.gridRow = element.dataset.gridRow + (element.dataset.gridRowSpan ? ' / span ' + element.dataset.gridRowSpan : ''); });
  app.querySelectorAll('[data-week-lesson]').forEach((button) => button.addEventListener('click', () => openScheduleLesson(button.dataset.weekLesson, button.dataset.weekJournal)));
  if (!loaded && !loading && !s.weekError) {
    s.weekLoadingStart = start;
    repo.getWeekSchedule(start, null).then((items) => {
      if (s.weekStart !== start) return;
      s.weekRows = items; s.weekLoadedStart = start; s.weekError = '';
    }).catch((error) => {
      if (s.weekStart !== start) return;
      s.weekRows = []; s.weekLoadedStart = start; s.weekError = error.message || 'Не вдалося завантажити тиждень.';
    }).finally(() => {
      if (s.weekLoadingStart === start) s.weekLoadingStart = null;
      if (s.weekStart === start && s.screen === 'week') render();
    });
  }
}

async function openScheduleLesson(lessonId, journalId) {
  if (s.screen === 'journal-week') {
    rememberCurrentJournalTab();
    s.journalContext = rememberJournalTab(s.journalContext, 'journal-week', { lessonId });
  }
  let journal = s.journals.find((item) => item.id === journalId);
  if (!journal) {
    try {
      s.journals = await repo.getJournals();
      journal = s.journals.find((item) => item.id === journalId);
    } catch (error) {
      alert(error.message || 'Не вдалося оновити список журналів.');
      return;
    }
  }
  if (!journal) {
    alert('Журнал для цього уроку недоступний. Оновіть список журналів і повторіть спробу.');
    return;
  }
  try {
    s.journal = journal;
    s.lessons = await repo.getLessons(journal.id, true);
    s.windowData = await repo.getLessonWindow(lessonId, journal.id);
    s.lesson = { ...s.windowData.lesson };
    const deleteGuard = await repo.getLessonDeleteGuard(lessonId);
    s.lessonRestoreAllowed = ['cancelled', 'replaced'].includes(s.lesson.status)
      || (s.lesson.status === 'held' && !deleteGuard.hasMarks);
    const lessonSlots = await repo.getBellSlots(s.lesson.date);
    s.lesson.slot = lessonSlots.find((slot) => slot.number === Number(s.lesson.number)) ?? null;
    resetLessonManagementState(s, s.lesson);
    s.sequenceLessonIndex = Math.max(0, orderedLessonIds(s.lessons).indexOf(s.lesson.id));
    s.focusStudentId = null;
    s.nav = navigateTo(s.nav, 'lesson', { lessonId: s.lesson.id, journalId: s.journal.id });
    s.screen = 'lesson';
    render();
  } catch (error) {
    alert(error.message || 'Не вдалося відкрити урок.');
  }
}

async function loadSetupClasses() {
  s.setupClasses = await repo.getClasses();
  s.setupYears = await repo.getSchoolYears();
  if (!s.setupCreatingClass && (!s.setupClassId || !s.setupClasses.some((item) => item.id === s.setupClassId))) s.setupClassId = s.setupClasses[0]?.id ?? ''; 
  s.setupStudents = s.setupClassId ? await repo.getStudents(s.setupClassId) : [];
}
function classSetup() {
  const selected = s.setupCreatingClass ? null : s.setupClasses.find((row) => row.id === s.setupClassId);
  const years = getSchoolYearOptions(s.setupYears, selected?.schoolYear).map((row) => `<option value="${row.year}" ${row.selected ? 'selected' : ''}>${esc(row.label)}</option>`).join('');
  app.innerHTML = `${header('Класи')}<main class="page-content"><div class="crumb">НАЛАШТУВАННЯ <span>/</span> КЛАСИ</div><div class="section-heading"><div><h1>Класи й учні</h1><p class="muted">Додавайте класи та підтримуйте актуальний список учнів.</p></div></div>${s.setupNotice ? `<p class="form-error" role="status">${esc(s.setupNotice)}</p>` : ''}<section class="setup-panel"><h2>${selected ? 'Додати або змінити клас' : 'Створити клас'}</h2><form id="class-form" class="setup-form"><label>Клас<input name="grade" type="number" min="1" max="11" required value="${selected?.grade ?? ''}"></label><label>Літера<input name="letter" maxlength="1" value="${esc(selected?.letter ?? '')}"></label><label>Навчальний рік<select name="schoolYear" required>${years}</select></label><button class="primary-button">${selected ? 'Зберегти клас' : 'Створити клас'}</button>${selected ? '<button type="button" class="secondary-button" data-action="class-new">Новий клас</button>' : ''}</form></section><section class="setup-panel"><h2>Список класів</h2><div class="setup-class-list">${s.setupClasses.map((row) => `<button class="secondary-button ${row.id === s.setupClassId ? 'is-selected' : ''}" data-setup-class="${esc(row.id)}">${row.grade}-${esc(row.letter || '—')} · ${esc(row.schoolYear)}–${esc(row.schoolYear + 1)}</button>`).join('') || '<p class="muted">Класів поки немає.</p>'}</div></section>${selected ? `<section class="setup-panel"><h2>Учні класу ${selected.grade}-${esc(selected.letter || '')}</h2><form id="student-add-form" class="setup-form"><label>ПІП учня<input name="fullName" maxlength="160" required></label><button class="primary-button">Додати учня</button></form><h3>Імпорт списку</h3><label class="field-label" for="student-import">Вставте ПІП по одному на рядок або завантажте CSV</label><textarea id="student-import" rows="5" placeholder="Наприклад: Олена Прикладова">${esc(s.setupImportText)}</textarea><input id="student-csv" type="file" accept=".csv,text/csv"><button class="secondary-button" data-action="student-import-preview">Перевірити список</button>${s.setupImportRows.length ? `<div class="setup-preview" aria-live="polite">${s.setupImportRows.map((row) => `<p><span>${esc(row.name || '—')}</span><small class="import-${esc(row.status)}">${esc(row.message)}</small></p>`).join('')}</div><button class="primary-button" data-action="student-import-save">Додати ${s.setupImportRows.filter((row) => row.status === 'valid').length} учнів</button>` : ''}<ul class="setup-student-list">${s.setupStudents.map((row) => `<li class="${row.isActive ? '' : 'is-inactive'}"><span>${esc(row.fullName)}${row.isActive ? '' : ' · неактивний'}</span><span><button class="secondary-button" data-student-rename="${esc(row.id)}">Змінити ПІП</button>${row.isActive ? `<button class="secondary-button" data-student-deactivate="${esc(row.id)}">Деактивувати</button>` : ''}</span></li>`).join('') || '<li class="muted">Учнів ще не додано.</li>'}</ul></section>` : ''}<button class="secondary-button" data-action="journals-setup">Перейти до журналів</button></main>${nav()}`;
  app.querySelectorAll('[data-setup-class]').forEach((button) => button.addEventListener('click', async () => { s.setupClassId = button.dataset.setupClass; await loadSetupClasses(); s.setupImportRows = []; classSetup(); }));
  app.querySelector('#student-import')?.addEventListener('input', (event) => { s.setupImportText = event.currentTarget.value; s.setupImportRows = []; });
  app.querySelector('#class-form')?.addEventListener('submit', async (event) => {
    event.preventDefault(); if (s.setupBusy) return; s.setupBusy = true; const submit = event.currentTarget.querySelector('button:not([type]),button[type=submit]'); if (submit) submit.disabled = true; const form = new FormData(event.currentTarget);
    try { const value = { grade: form.get('grade'), letter: form.get('letter'), schoolYear: form.get('schoolYear') }; const row = selected ? await repo.updateClass(selected.id, value) : await repo.createClass(value); s.setupClassId = row.id; s.setupCreatingClass = false; s.setupNotice = 'Клас збережено.'; await loadSetupClasses(); s.setupBusy = false; classSetup(); } catch (error) { s.setupBusy = false; s.setupNotice = error.message; classSetup(); }
  });
  app.querySelector('#student-add-form')?.addEventListener('submit', async (event) => { event.preventDefault(); if (s.setupBusy) return; s.setupBusy = true; const submit = event.currentTarget.querySelector('button:not([type]),button[type=submit]'); if (submit) submit.disabled = true; const name = new FormData(event.currentTarget).get('fullName'); try { await repo.createStudents(s.setupClassId, [name]); s.setupNotice = 'Учня додано.'; await loadSetupClasses(); s.setupBusy = false; classSetup(); } catch (error) { s.setupBusy = false; s.setupNotice = error.message; classSetup(); } });
  app.querySelector('#student-csv')?.addEventListener('change', async (event) => { const file = event.target.files?.[0]; if (!file) return; try { s.setupImportText = decodeStudentCsv(await file.arrayBuffer()); s.setupImportRows = []; const textarea = app.querySelector('#student-import'); if (textarea) textarea.value = s.setupImportText; } catch (error) { s.setupNotice = error.message; classSetup(); } });
  app.querySelectorAll('[data-student-rename]').forEach((button) => button.addEventListener('click', async () => { const student = s.setupStudents.find((row) => row.id === button.dataset.studentRename); const name = window.prompt('Введіть новий ПІП:', student?.fullName ?? ''); if (name === null) return; try { await repo.updateStudent(student.id, name); s.setupNotice = 'ПІП змінено.'; await loadSetupClasses(); classSetup(); } catch (error) { s.setupNotice = error.message; classSetup(); } }));
  app.querySelectorAll('[data-student-deactivate]').forEach((button) => button.addEventListener('click', async () => { if (!window.confirm('Деактивувати учня? Його записи збережуться.')) return; try { await repo.deactivateStudent(button.dataset.studentDeactivate); s.setupNotice = 'Учня деактивовано.'; await loadSetupClasses(); classSetup(); } catch (error) { s.setupNotice = error.message; classSetup(); } }));
}
async function journalsSetup() {
  try { [s.setupClasses, s.setupSubjects] = await Promise.all([repo.getClasses(), repo.getSubjects()]); }
  catch (error) { s.setupNotice = error.message || 'Не вдалося завантажити журнали й предмети.'; app.innerHTML = `${header('Створення журналу')}<main class="page-content"><div class="crumb">НАЛАШТУВАННЯ <span>/</span> ЖУРНАЛИ</div><p class="form-error" role="alert">${esc(s.setupNotice)}</p><button class="secondary-button" data-action="journals-setup">Повторити</button></main>${nav()}`; return; }
  app.innerHTML = `${header('Створення журналу')}<main class="page-content"><div class="crumb">НАЛАШТУВАННЯ <span>/</span> ЖУРНАЛИ</div><div class="section-heading"><h1>Журнали й предмети</h1></div>${s.setupNotice ? `<p class="form-error" role="status">${esc(s.setupNotice)}</p>` : ''}<section class="setup-panel"><h2>Новий журнал</h2><form id="journal-create-form" class="setup-form"><label>Клас<select name="classId" required>${s.setupClasses.map((row) => `<option value="${esc(row.id)}">${row.grade}-${esc(row.letter || '')} · ${row.schoolYear}–${row.schoolYear + 1}</option>`).join('')}</select></label><label>Предмет<select name="subjectId" required>${s.setupSubjects.map((row) => `<option value="${esc(row.id)}">${esc(row.name)}</option>`).join('')}</select></label><button class="primary-button">Створити журнал</button></form></section><section class="setup-panel"><h2>Додати предмет</h2><form id="subject-create-form" class="setup-form"><label>Назва предмета<input name="name" maxlength="100" required></label><button class="secondary-button">Додати предмет</button></form></section><button class="secondary-button" data-action="classes-setup">Керувати класами</button></main>${nav()}`;
  app.querySelector('#subject-create-form')?.addEventListener('submit', async (event) => { event.preventDefault(); if (s.setupBusy) return; s.setupBusy = true; const submit = event.currentTarget.querySelector('button'); if (submit) submit.disabled = true; try { await repo.createSubject(new FormData(event.currentTarget).get('name')); s.setupNotice = 'Предмет додано.'; s.setupBusy = false; await journalsSetup(); } catch (error) { s.setupBusy = false; s.setupNotice = error.message; await journalsSetup(); } });
  app.querySelector('#journal-create-form')?.addEventListener('submit', async (event) => { event.preventDefault(); if (s.setupBusy) return; s.setupBusy = true; const submit = event.currentTarget.querySelector('button'); if (submit) submit.disabled = true; const form = new FormData(event.currentTarget); try { await repo.createJournal(form.get('classId'), form.get('subjectId')); s.journals = await repo.getJournals(); s.setupBusy = false; if (['setup-wizard', 'settings'].includes(s.nav.history.at(-1)?.screen)) { returnFromSetupScreen(); return; } s.nav = navigateTo(s.nav, 'journals'); s.screen = 'journals'; render(); } catch (error) { s.setupBusy = false; alert(error.message); } });
}
function journals() {
  const items = sortJournals(s.journals);
  app.innerHTML = `${header('Журнали')}<main class="page-content"><div class="crumb">НАВЧАЛЬНИЙ ПРОЦЕС <span>/</span> ЖУРНАЛИ</div><div class="section-heading"><h1>Журнали</h1></div><section class="journal-list journal-list-grid" aria-label="Список журналів">${items.map((journal) => `<button type="button" class="journal-card journal-pair-card" data-journal="${esc(journal.id)}"><span class="journal-pair-class">${esc(journal.className)} клас</span><span class="journal-pair-subject">${esc(journal.subject)}</span><span class="card-chevron" aria-hidden="true">›</span></button>`).join('')}</section>${items.length ? '' : '<p class="muted">Журналів поки немає.</p>'}<div class="info-banner"><span class="info-icon">i</span><p>${repo.mode === 'mock' ? 'Демонстраційний журнал. Усі учні та записи — вигадані.' : 'Дані доступні лише в межах прав поточного користувача.'}</p></div></main>${nav()}`;
  app.querySelectorAll('[data-journal]').forEach((button) => button.addEventListener('click', async () => {
    s.journal = s.journals.find((journal) => String(journal.id) === button.dataset.journal) ?? null;
    if (!s.journal) return;
    try { await openJournalGrid(); }
    catch (error) { alert(error.message || 'Не вдалося відкрити журнал.'); }
  }));
}

function subjects() {
  const journals = journalsForClass(s.journals, s.selectedClassId);
  const className = journals[0]?.className ?? '';
  const subjects = [...new Map(journals.map((j) => [j.subjectId, j])).values()];
  app.innerHTML = `${header(className + ' · Предмети')}<main class="page-content"><div class="crumb">ЖУРНАЛИ <span>/</span> ${esc(className.toUpperCase())}</div><div class="section-heading"><div><h1>Оберіть предмет</h1><p class="muted">${esc(className)} клас</p></div></div><section class="journal-list">${subjects.map((j, i) => `<button class="journal-card" data-subject="${esc(j.subjectId)}"><span class="subject-icon ${i ? 'violet' : ''}">${i ? '△' : '∑'}</span><span class="journal-main"><strong>${esc(j.subject)}</strong><span>${esc(className)} клас · ${j.studentsCount} учнів</span></span><span class="card-chevron">›</span></button>`).join('')}</section></main>${nav()}`;
  app.querySelectorAll('[data-subject]').forEach((button) => button.addEventListener('click', async () => {
    s.journal = journalsForPair(s.journals, s.selectedClassId, button.dataset.subject)[0] ?? null;
    s.journalContext = selectJournalContext(s.journalContext, s.journal?.id);
    if (!s.journal) return;
    s.lessons = await repo.getLessons(s.journal.id);
    await openJournalGrid();
  }));
}

function closeLessonMenu(restoreFocus = false) {
  const target = s.lessonMenu?.focusTarget;
  app.querySelector('.lesson-context-menu')?.remove();
  s.lessonMenu = null;
  if (restoreFocus) target?.focus({ preventScroll: true });
}
async function showLessonMenu(lessonId, x, y) {
  closeLessonMenu();
  const lesson = s.lessons.find((item) => item.id === lessonId);
  if (!lesson) return;
  let guard;
  try { guard = await repo.getLessonDeleteGuard(lessonId); }
  catch {
    const menu = document.createElement('div');
    menu.className = 'lesson-context-menu';
    menu.setAttribute('role', 'menu');
    menu.style.left = Math.max(8, Math.min(x, window.innerWidth - 176)) + 'px';
    menu.style.top = Math.max(8, Math.min(y, window.innerHeight - 156)) + 'px';
    menu.innerHTML = '<button type="button" role="menuitem" data-menu-action="open">Відкрити</button><span class="menu-note">Не вдалося перевірити, чи можна видаляти урок.</span>';
    app.append(menu);
    const focusTarget = [...app.querySelectorAll('[data-grid-lesson]')].find((item) => item.dataset.gridLesson === lessonId) ?? document.activeElement;
    s.lessonMenu = { lessonId, focusTarget };
    menu.querySelector('[data-menu-action="open"]').focus();
    menu.querySelector('[data-menu-action="open"]').addEventListener('click', () => { closeLessonMenu(); void openLessonById(lessonId); });
    return;
  }
  const protectedLesson = guard.status === 'held' || guard.hasMarks;
  const menu = document.createElement('div');
  menu.className = 'lesson-context-menu';
  menu.setAttribute('role', 'menu');
  menu.style.left = Math.max(8, Math.min(x, window.innerWidth - 176)) + 'px';
  menu.style.top = Math.max(8, Math.min(y, window.innerHeight - 156)) + 'px';
  menu.innerHTML = '<button type="button" role="menuitem" data-menu-action="open">Відкрити</button>'
    + (['planned', 'held'].includes(lesson.status) ? '<button type="button" role="menuitem" data-menu-action="edit">Редагувати</button>' : '')
    + (protectedLesson
      ? '<span class="menu-note">Видалення заборонене: урок проведено або є позначки.</span><button type="button" role="menuitem" data-menu-action="cancel">Скасувати урок</button>'
      : '<button type="button" role="menuitem" data-menu-action="delete">Видалити</button>');
  app.append(menu);
  const focusTarget = [...app.querySelectorAll('[data-grid-lesson]')].find((item) => item.dataset.gridLesson === lessonId)
    ?? document.activeElement;
  s.lessonMenu = { lessonId, focusTarget };
  menu.querySelector('[data-menu-action="open"]').focus();
  menu.addEventListener('click', async (event) => {
    const action = event.target.closest('[data-menu-action]')?.dataset.menuAction;
    if (!action) return;
    closeLessonMenu();
    if (action === 'open') await openLessonById(lessonId);
    if (action === 'edit') await openLessonEditor(lessonId);
    if (action === 'delete') await openLessonDeleteConfirmation(lessonId);
    if (action === 'cancel') {
      if (!window.confirm('Проведений урок або урок із позначками не можна видалити. Скасувати урок?')) return;
      try {
        await repo.setLessonStatus(lessonId, 'cancelled', '');
        await refreshLessonViews();
        render();
      } catch (error) { window.alert(error.message || 'Не вдалося скасувати урок.'); }
    }
  });
}
function bindLessonContextTargets() {
  app.querySelectorAll('[data-lesson-menu-target]').forEach((target) => {
    let pressTimer = null;
    let longPressed = false;
    const clearPress = () => { if (pressTimer) clearTimeout(pressTimer); pressTimer = null; };
    target.addEventListener('click', (event) => {
      if (!longPressed) return;
      event.preventDefault();
      event.stopPropagation();
      longPressed = false;
    }, true);
    target.addEventListener('keydown', (event) => {
      if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
      event.preventDefault();
      const rect = target.getBoundingClientRect();
      showLessonMenu(target.dataset.lessonMenuTarget, rect.left, rect.bottom);
    });
    target.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      showLessonMenu(target.dataset.lessonMenuTarget, event.clientX, event.clientY);
    });
    target.addEventListener('pointerdown', (event) => {
      if (event.pointerType !== 'touch') return;
      clearPress();
      pressTimer = setTimeout(() => {
        longPressed = true;
        const rect = target.getBoundingClientRect();
        showLessonMenu(target.dataset.lessonMenuTarget, rect.left + Math.min(rect.width / 2, 100), rect.bottom);
      }, 550);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((name) => target.addEventListener(name, clearPress));
  });
  app.querySelectorAll('[data-lesson-menu]').forEach((button) => button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    const rect = button.getBoundingClientRect();
    showLessonMenu(button.dataset.lessonMenu, rect.left, rect.bottom);
  }));
}
async function openLessonById(lessonId) {
  rememberCurrentJournalTab();
  const tab = journalTabName();
  if (JOURNAL_TABS.includes(tab)) s.journalContext = rememberJournalTab(s.journalContext, tab, { lessonId });
  await quickQueue.whenIdle();
  if (s.screen === 'grid') {
    const scroll = app.querySelector('.journal-grid-scroll');
    s.gridScrollLeft = scroll?.scrollLeft ?? 0;
    s.gridScrollTop = scroll?.scrollTop ?? 0;
    s.gridRestoreScroll = true;
    s.gridRestoreFocus = lessonId;
  }
  s.lesson = s.lessons.find((item) => item.id === lessonId);
  if (!s.lesson) return;
  s.windowData = await repo.getLessonWindow(s.lesson.id, s.journal.id);
  s.lesson = { ...s.lesson, ...s.windowData.lesson };
  const deleteGuard = await repo.getLessonDeleteGuard(s.lesson.id);
  s.lessonRestoreAllowed = ['cancelled', 'replaced'].includes(s.lesson.status)
    || (s.lesson.status === 'held' && !deleteGuard.hasMarks);
  const lessonSlots = await repo.getBellSlots(s.lesson.date);
  s.lesson.slot = lessonSlots.find((slot) => slot.number === Number(s.lesson.number)) ?? null;
  resetLessonManagementState(s, s.lesson);
  s.sequenceLessonIndex = Math.max(0, orderedLessonIds(s.lessons).indexOf(s.lesson.id));
  s.focusStudentId = null;
  s.nav = navigateTo(s.nav, 'lesson', { lessonId: s.lesson.id, journalId: s.journal.id });
  s.screen = 'lesson';
  render();
}
async function refreshLessonViews() {
  const all = await repo.getLessons(s.journal.id);
  const terms = (await repo.getTerms()).filter((term) => s.journal?.schoolYear == null || Number(term.schoolYear) === Number(s.journal.schoolYear));
  const term = terms.find((item) => item.id === s.journalContext.termId) ?? null;
  s.lessons = term ? lessonsForTerm(all, term) : all;
  if (s.journalContext.termId && s.gridRange) {
    s.gridData = await repo.getJournalGrid({ journalId: s.journal.id, ...s.gridRange });
  }
}

async function saveLessonMutation(save) {
  const focus = captureLessonFocus(document.activeElement);
  const result = await saveOnceWithRefresh({ pending: false, saved: false }, {
    save,
    refresh: refreshLessonViews,
    setBusy: (busy) => app.querySelectorAll('[data-lesson-management] button, [data-lesson-management] select').forEach((control) => {
      control.disabled = busy;
    })
  });
  if (result.status === 'save-failed') {
    s.lessonManagementError = result.error?.message || 'Не вдалося зберегти зміни уроку.';
  } else {
    try {
      s.windowData = await repo.getLessonWindow(s.lesson.id, s.journal.id);
      const guard = await repo.getLessonDeleteGuard(s.lesson.id);
      const refreshed = resolveLessonMutationState(s.lesson, s.windowData, guard);
      s.lesson = refreshed.lesson;
      s.lessonRestoreAllowed = refreshed.restoreAllowed;
      const listIndex = s.lessons.findIndex((lesson) => lesson.id === s.lesson.id);
      if (listIndex >= 0 && ['planned', 'held'].includes(s.lesson.status)) s.lessons[listIndex] = s.lesson;
    } catch { s.lessonRestoreAllowed = false; }
    s.lessonStatusConfirm = null;
    s.lessonStatusNote = s.lesson.note ?? '';
    s.lessonManagementError = result.status === 'saved-refresh-failed'
      ? 'Збережено, але не вдалося оновити екран.'
      : '';
  }
  renderLessonWindowPreservingDrafts();
  if (shouldRestoreLessonFocus(document.activeElement, document.body)) restoreLessonFocus(app, focus);
}

async function saveLessonStatus(status, confirmed = false) {
  const note = app.querySelector('[name="lesson-note"]')?.value ?? s.lessonStatusNote;
  const impact = getLessonImpact(s.windowData, repo.mode);
  if (status === 'replaced') {
    if (requiresLessonStatusConfirmation(impact) && !confirmed) {
      s.lessonStatusConfirm = status;
      s.lessonStatusNote = note;
      renderLessonWindowPreservingDrafts();
      return;
    }
    await openSetReplacedModal();
    return;
  }
  if (status !== 'held' && requiresLessonStatusConfirmation(impact) && !confirmed) {
    s.lessonStatusConfirm = status;
    s.lessonStatusNote = note;
    renderLessonWindowPreservingDrafts();
    return;
  }
  await saveLessonMutation(() => status === 'held'
    ? repo.markLessonHeld(s.lesson.id)
    : repo.setLessonStatus(s.lesson.id, status, note));
}
async function openLessonEditor(lessonId) {
  const lesson = s.lessons.find((item) => item.id === lessonId);
  if (!lesson || !['planned', 'held'].includes(lesson.status)) return;
  const windowData = await repo.getLessonWindow(lessonId, s.journal.id);
  const { recordCount, assessmentCount } = getLessonImpact(windowData, repo.mode);
  const guard = await repo.getLessonDeleteGuard(lessonId);
  const statusAction = lessonStatusEditAction(lesson, guard.hasMarks, localIsoDate());
  const names = await repo.getKnownTeacherNames();
  const substitution = lesson.kind === 'substitution';
  app.insertAdjacentHTML('beforeend', `<div class="lesson-modal-backdrop" data-lesson-modal><section class="lesson-modal" role="dialog" aria-modal="true" aria-labelledby="lesson-edit-title"><h2 id="lesson-edit-title">Редагувати урок</h2><form id="lesson-edit-form">
    <label>Дата<input name="date" type="date" required value="${esc(lesson.date)}"></label>
    <label>За розкладом<select name="number" required></select><small class="muted" data-edit-bell-hint></small></label>
    <label>Вид уроку<select name="kind" data-edit-kind ${substitution ? 'disabled' : ''}><option value="regular" ${lesson.kind === 'regular' ? 'selected' : ''}>Звичайний (плановий)</option><option value="extra" ${lesson.kind === 'extra' ? 'selected' : ''}>Додатковий (позаплановий)</option><option value="substitution" disabled>Заміна за іншого вчителя</option></select></label>
    ${substitution ? '<p class="muted">Вид заміни не можна змінити після створення.</p>' : ''}
    <label data-other-teacher-wrap ${substitution ? '' : 'hidden'}>За якого вчителя (ПІП)<input name="otherTeacherName" maxlength="120" list="known-teachers" value="${esc(lesson.otherTeacherName ?? '')}" ${substitution ? 'required' : 'disabled'}></label>
    <datalist id="known-teachers">${names.map((name) => `<option value="${esc(name)}"></option>`).join('')}</datalist>
    <label>Тема<input name="topic" maxlength="300" value="${esc(lesson.topic)}" placeholder="${esc(lesson.effectiveTopic ?? '')}"></label>
    <p class="muted" data-topic-hint>${lesson.kind === 'regular' ? 'Тема з плану (за замовчуванням)' : 'Введіть тему уроку.'}</p>
    <label>Примітка<input name="note" maxlength="300" value="${esc(lesson.note ?? '')}"></label>
    <section class="lesson-edit-status" aria-label="Зміна статусу"><h3>Статус</h3><p class="muted">Поточний: ${lesson.status === 'held' ? 'Проведений' : 'Запланований'}</p>
      <button type="button" class="secondary-button" data-edit-lesson-status="${statusAction?.action ?? ''}" ${statusAction?.disabled ? 'disabled' : ''}>${statusAction?.label ?? 'Статус недоступний'}</button>
      ${statusAction?.hint ? '<p class="form-error" role="note">' + esc(statusAction.hint) + '</p>' : ''}
      <p class="form-error" id="lesson-edit-status-error" role="alert" hidden></p>
    </section>
    <p class="form-error" id="lesson-edit-error" role="alert" hidden></p><p class="lesson-confirm-note" id="lesson-edit-confirm" hidden></p>
    <div class="lesson-modal-actions"><button type="button" class="secondary-button" data-modal-close>Скасувати</button><button class="primary-button">Зберегти</button></div>
  </form></section></div>`);
  const layer = app.querySelector('[data-lesson-modal]');
  const form = layer.querySelector('#lesson-edit-form');
  const topic = form.elements.topic, kind = form.elements.kind, teacher = form.elements.otherTeacherName;
  topic.required = lesson.kind !== 'regular';
  const fillSlots = (items, selected) => { form.elements.number.innerHTML = items.map((slot) => `<option value="${slot.number}" ${Number(selected) === slot.number ? 'selected' : ''}>${slot.number} урок${slot.startsAt && slot.endsAt ? ' · ' + slot.startsAt.slice(0,5) + '–' + slot.endsAt.slice(0,5) : ''}</option>`).join(''); form.querySelector('[data-edit-bell-hint]').textContent = items.some((slot) => slot.startsAt && slot.endsAt) ? '' : 'Для цієї дати розклад дзвінків не налаштований; доступні слоти 1–10.'; };
  fillSlots(await repo.getBellSlots(lesson.date), lesson.number);
  kind.addEventListener('change', () => {
    form.dataset.confirmed = '';
    if (kind.value !== 'regular' && !topic.value.trim()) topic.value = topic.placeholder;
    topic.required = kind.value !== 'regular';
    topic.placeholder = kind.value === 'regular' ? (lesson.effectiveTopic ?? '') : '';
    form.querySelector('[data-topic-hint]').textContent = kind.value === 'regular' ? 'Тема з плану (за замовчуванням)' : 'Введіть тему уроку.';
    form.querySelector('[data-other-teacher-wrap]').hidden = true;
    teacher.disabled = true;
    teacher.required = false;
  });
  form.elements.date.addEventListener('change', async () => fillSlots(await repo.getBellSlots(form.elements.date.value), form.elements.number.value));
  layer.querySelector('[data-modal-close]').addEventListener('click', () => layer.remove());
  layer.addEventListener('click', (event) => { if (event.target === layer) layer.remove(); });
  layer.querySelector('[data-edit-lesson-status]')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    const statusError = layer.querySelector('#lesson-edit-status-error');
    const action = button.dataset.editLessonStatus;
    if (!action || button.disabled) return;
    if (action === 'mark-held' && !canMarkLessonHeld(lesson.date, localIsoDate())) {
      statusError.textContent = 'Майбутній урок не можна позначити проведеним.';
      statusError.hidden = false;
      return;
    }
    if (action === 'restore-planned') {
      try {
        const latestGuard = await repo.getLessonDeleteGuard(lessonId);
        if (latestGuard.hasMarks) {
          statusError.textContent = 'Є учнівські позначки або оцінки. Видаліть їх, перш ніж повертати урок у заплановані.';
          statusError.hidden = false;
          return;
        }
      } catch (error) {
        statusError.textContent = error.message || 'Не вдалося перевірити позначки уроку.';
        statusError.hidden = false;
        return;
      }
    }
    const prompt = action === 'mark-held' ? 'Позначити цей урок проведеним?' : 'Повернути цей урок у заплановані?';
    if (!window.confirm(prompt)) return;
    button.disabled = true;
    statusError.hidden = true;
    try {
      if (action === 'mark-held') await repo.markLessonHeld(lessonId);
      else await repo.restoreLesson(lessonId);
      layer.remove();
      try { await refreshLessonViews(); render(); }
      catch { render(); window.alert('Статус змінено, але не вдалося оновити список уроків.'); }
    } catch (error) {
      statusError.textContent = String(error?.message ?? '').includes('lesson_hold_future')
        ? 'Майбутній урок не можна позначити проведеним.'
        : String(error?.message ?? '').includes('lesson_restore_forbidden')
          ? 'Урок із позначками не можна повернути в заплановані.'
          : (error.message || 'Не вдалося змінити статус уроку.');
      statusError.hidden = false;
      button.disabled = false;
    }
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    if (substitution) values.kind = 'substitution';
    if (values.kind === 'extra' && !String(values.topic ?? '').trim()) values.topic = lesson.effectiveTopic || '';
    const kindChanged = !substitution && values.kind !== lesson.kind;
    const changedKey = values.date !== lesson.date || Number(values.number) !== Number(lesson.number);
    const confirmBox = form.querySelector('#lesson-edit-confirm');
    if ((kindChanged || (changedKey && (recordCount || assessmentCount))) && form.dataset.confirmed !== 'yes') {
      confirmBox.textContent = kindChanged ? 'Номери наступних уроків зміняться.' : 'Підтвердіть зміну дати або слота.';
      confirmBox.hidden = false; form.dataset.confirmed = 'yes';
      form.querySelector('button.primary-button').textContent = 'Підтвердити й зберегти'; return;
    }
    const error = form.querySelector('#lesson-edit-error'); error.hidden = true;
    form.querySelectorAll('button,input,select').forEach((control) => { control.disabled = true; });
    try {
      await repo.updateLesson(lessonId, values); layer.remove();
      try { await refreshLessonViews(); render(); } catch { render(); alert('Урок збережено, але не вдалося оновити екран.'); }
    } catch (err) {
      const message = String(err?.message ?? '');
      error.textContent = message.includes('kind_not_switchable') ? 'Цей вид уроку змінити не можна.' : message.includes('extra_topic_required') ? 'Для додаткового уроку введіть тему.' : err.message || 'Не вдалося змінити урок.';
      error.hidden = false; form.querySelectorAll('button,input,select').forEach((control) => { control.disabled = false; });
    }
  });
}
async function openLessonDeleteConfirmation(lessonId) {
  const lesson = s.lessons.find((item) => item.id === lessonId);
  if (!lesson) return;
  let guard;
  try { guard = await repo.getLessonDeleteGuard(lessonId); }
  catch (error) {
    alert(error.message || 'Не вдалося перевірити, чи можна видаляти урок.');
    return;
  }
  if (guard.status === 'held' || guard.hasMarks) {
    alert('Проведений урок або урок із позначками не можна видалити. Скасуйте урок замість видалення.');
    return;
  }
  const recordCount = guard.recordCount, assessmentCount = guard.assessmentCount;
  app.insertAdjacentHTML('beforeend', `<div class="lesson-modal-backdrop" data-lesson-modal><section class="lesson-modal" role="dialog" aria-modal="true" aria-labelledby="lesson-delete-title"><h2 id="lesson-delete-title">Видалити урок?</h2><p><strong>${date(lesson.date)} · урок ${lesson.number}</strong><br>${esc(lesson.topic)}</p><p>Буде безповоротно видалено ${recordCount} учнівських записів і ${assessmentCount} оцінок цього уроку. Відновити їх після видалення не можна.</p><p class="form-error" id="lesson-delete-error" role="alert" hidden></p><div class="lesson-modal-actions"><button type="button" class="secondary-button" data-modal-close>Скасувати</button><button type="button" class="danger-button" data-confirm-delete>Видалити урок</button></div></section></div>`);
  const layer = app.querySelector('[data-lesson-modal]');
  layer.querySelector('[data-modal-close]').addEventListener('click', () => layer.remove());
  layer.addEventListener('click', (event) => { if (event.target === layer) layer.remove(); });
  layer.querySelector('[data-confirm-delete]').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    const error = layer.querySelector('#lesson-delete-error');
    button.disabled = true;
    try {
      await repo.deleteLesson(lessonId);
      s.focusDate = null;
      s.screen = 'lessons';
      s.nav = navigateTo(s.nav, 'lessons', { classId: s.journal.classId, subjectId: s.journal.subjectId, journalId: s.journal.id });
      layer.remove();
      try { await refreshLessonViews(); }
      catch { alert('Урок видалено, але не вдалося оновити екран журналу.'); }
      render();
    } catch (err) {
      error.textContent = String(err?.message ?? '').includes('lesson_delete_forbidden')
        ? 'Проведений урок або урок із позначками не можна видалити. Скасуйте урок замість видалення.'
        : (err.message || 'Не вдалося видалити урок.');
      error.hidden = false;
      button.disabled = false;
    }
  });
}
async function restoreLessonFromWindow() {
  const lessonId = s.lesson?.id;
  if (!lessonId || !window.confirm('Повернути урок у заплановані?')) return;
  const button = app.querySelector('[data-restore-lesson]');
  if (button) button.disabled = true;
  try {
    await repo.restoreLesson(lessonId);
    await refreshLessonViews();
    s.windowData = await repo.getLessonWindow(lessonId, s.journal.id);
    s.lesson = { ...s.lesson, ...s.windowData.lesson };
    s.lessonRestoreAllowed = false;
    s.lessonStatusNote = s.lesson.note ?? '';
    s.lessonManagementError = '';
    render();
  } catch (error) {
    s.lessonManagementError = error.message || 'Не вдалося повернути урок.';
    renderLessonWindowPreservingDrafts();
  }
}

async function openAddLessonModal() {
  const today = localIsoDate();
  const [names, slots] = await Promise.all([repo.getKnownTeacherNames(), repo.getBellSlots(today)]);
  const slotOptions = (items, selected) => items.map((slot) => `<option value="${slot.number}" ${Number(selected) === slot.number ? 'selected' : ''}>${slot.number} урок${slot.startsAt && slot.endsAt ? ' · ' + slot.startsAt.slice(0,5) + '–' + slot.endsAt.slice(0,5) : ''}</option>`).join('');
  const markup = `<div class="lesson-modal-backdrop" data-add-lesson-modal><section class="lesson-modal" role="dialog" aria-modal="true" aria-labelledby="add-lesson-title"><h2 id="add-lesson-title">Додати урок</h2>
    <form id="add-lesson" data-form-key="add-lesson">
      <label>Дата<input name="date" type="date" required value="${today}"></label>
      <label>За розкладом<select name="number" required>${slotOptions(slots, 1)}</select><small class="muted" data-add-bell-hint>${slots.some((slot) => slot.startsAt && slot.endsAt) ? '' : 'Для цієї дати розклад дзвінків не налаштований; доступні слоти 1–10.'}</small></label>
      <label>Вид уроку<select name="kind"><option value="regular">Звичайний (плановий)</option><option value="extra">Додатковий (позаплановий)</option><option value="substitution">Заміна за іншого вчителя</option></select></label>
      <label data-add-teacher-wrap hidden>За якого вчителя (ПІП)<input name="otherTeacherName" maxlength="120" list="add-known-teachers" disabled></label>
      <datalist id="add-known-teachers">${names.map((name) => `<option value="${esc(name)}"></option>`).join('')}</datalist>
      <label class="add-topic-field">Тема<input name="topic" maxlength="300" placeholder="Тема з плану (за замовчуванням)"></label>
      <label>Примітка<input name="note" maxlength="300"></label>
      <p class="form-error" id="lesson-error" role="alert" hidden></p>
      <div class="lesson-modal-actions"><button type="button" class="secondary-button" data-cancel-add-lesson>Скасувати</button><button class="primary-button">Додати урок</button></div>
    </form></section></div>`;
  app.insertAdjacentHTML('beforeend', markup);
  const modal = app.querySelector('[data-add-lesson-modal]');
  const form = modal?.querySelector('#add-lesson');
  if (!form) return;
  const kind = form.elements.kind, topic = form.elements.topic, teacher = form.elements.otherTeacherName;
  const close = () => modal.remove();
  modal.querySelector('[data-cancel-add-lesson]')?.addEventListener('click', close);
  modal.addEventListener('click', (event) => { if (event.target === modal) close(); });
  const syncFields = () => {
    const regular = kind.value === 'regular', substitution = kind.value === 'substitution';
    topic.required = !regular;
    topic.placeholder = regular ? 'Тема з плану (за замовчуванням)' : 'Введіть тему уроку';
    form.querySelector('[data-add-teacher-wrap]').hidden = !substitution;
    teacher.disabled = !substitution; teacher.required = substitution;
  };
  kind.addEventListener('change', syncFields);
  form.elements.date.addEventListener('change', async () => {
    const nextSlots = await repo.getBellSlots(form.elements.date.value);
    form.elements.number.innerHTML = slotOptions(nextSlots, form.elements.number.value);
    form.querySelector('[data-add-bell-hint]').textContent = nextSlots.some((slot) => slot.startsAt && slot.endsAt)
      ? '' : 'Для цієї дати розклад дзвінків не налаштований; доступні слоти 1–10.';
  });
  syncFields();
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (form.dataset.busy === 'true') return;
    form.dataset.busy = 'true';
    const values = Object.fromEntries(new FormData(form));
    const error = form.querySelector('#lesson-error');
    error.hidden = true;
    const submit = form.querySelector('button[type="submit"], button:not([type])');
    if (submit) submit.disabled = true;
    try {
      await repo.createLesson(s.journal.id, values);
      close();
      try { await refreshLessonViews(); render(); }
      catch { render(); alert('Урок додано, але не вдалося оновити екран журналу.'); }
    } catch (err) {
      form.dataset.busy = 'false';
      if (submit) submit.disabled = false;
      error.textContent = err.message;
      error.hidden = false;
    }
  });
  form.elements.date.focus();
}

async function loadLessonListData(termId = null) {
  const terms = (await repo.getTerms()).filter((term) => s.journal?.schoolYear == null || Number(term.schoolYear) === Number(s.journal.schoolYear))
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  s.journalTerms = terms;
  const today = localIsoDate();
  const selected = terms.find((term) => term.id === (termId || s.journalContext.termId))
    ?? terms.find((term) => today >= term.startsOn && today <= term.endsOn)
    ?? terms[0] ?? null;
  s.journalContext.termId = selected?.id ?? null;
  const all = await repo.getLessons(s.journal.id);
  s.lessons = lessonsForTerm(all, selected);
  s.homeworkDrafts = {};
  s.homeworkErrors = {};
  s.homeworkSaving = {};
  s.lessonListInitialId = initialLessonListTarget(s.lessons);
  return selected;
}
async function openLessonList(termId = null, navigate = true) {
  if (!s.journal) return;
  await loadLessonListData(termId);
  s.lessonListError = '';
  if (navigate) s.nav = navigateJournalTab(s.nav, 'lessons', { journalId: s.journal.id });
  s.screen = 'lessons';
  render();
}
async function saveLessonHomework(lessonId, input) {
  if (s.homeworkSaving[lessonId]) return;
  const value = input.value;
  s.homeworkDrafts[lessonId] = value;
  s.homeworkErrors[lessonId] = '';
  s.homeworkSaving[lessonId] = true;
  input.disabled = true;
  try {
    const saved = await repo.saveLessonHomework(lessonId, value);
    const lesson = s.lessons.find((item) => item.id === lessonId);
    if (lesson) lesson.homeworkText = saved.homeworkText;
    delete s.homeworkDrafts[lessonId];
    delete s.homeworkErrors[lessonId];
  } catch (error) {
    s.homeworkErrors[lessonId] = error.message || 'Не вдалося зберегти домашнє завдання.';
  } finally {
    delete s.homeworkSaving[lessonId];
    render();
  }
}
async function lessonDates() {
  const previousList = app.querySelector('[data-lesson-list]');
  if (!s.lessonListInitialId && previousList && s.lessonListRenderedTermId === s.journalContext.termId) {
    s.lessonListScrollTop = previousList.scrollTop;
  }
  const bellSlotsByDate = await repo.getBellSlotsForDates(s.lessons.map((lesson) => lesson.date));
  s.lessonListNextId = nextLessonId(s.lessons, bellSlotsByDate);
  const rows = s.lessons.map((lesson) => {
    const kindLabel = lesson.kind === 'extra' ? 'дод.' : lesson.kind === 'substitution' ? 'зам.' : '';
    const numberLabel = lesson.continuousNumber == null ? '—' : '№' + lesson.continuousNumber;
    const topic = lesson.effectiveTopic || lesson.topic || 'Тема не вказана';
    const day = new Date(lesson.date + 'T12:00:00');
    const dateLabel = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short' }).format(day).replace('.', '');
    const homework = Object.hasOwn(s.homeworkDrafts, lesson.id) ? s.homeworkDrafts[lesson.id] : (lesson.homeworkText ?? '');
    const error = s.homeworkErrors[lesson.id] ?? '';
    const saving = Boolean(s.homeworkSaving[lesson.id]);
    return `<article class="lesson-row ${lesson.id === s.lessonListNextId ? 'is-next-lesson' : ''}" data-lesson-menu-target="${esc(lesson.id)}" data-lesson-row="${esc(lesson.id)}">
      <button type="button" class="lesson-row-open" data-lesson="${esc(lesson.id)}" aria-label="Відкрити урок ${esc(numberLabel)}, ${esc(dateLabel)}">
        <strong class="lesson-row-number">${esc(numberLabel)}</strong><span class="lesson-row-date">${esc(dateLabel)}</span>
        <span class="lesson-row-topic" title="${esc(topic)}">${esc(topic)}${kindLabel ? ' <small class="lesson-kind-badge">' + kindLabel + '</small>' : ''}</span>
      </button>
      <form class="lesson-homework-form" data-homework-form data-lesson-id="${esc(lesson.id)}">
        <label class="sr-only" for="homework-${esc(lesson.id)}">Домашнє завдання до уроку ${esc(dateLabel)}</label>
        <input id="homework-${esc(lesson.id)}" name="homeworkText" type="text" maxlength="500" placeholder="Домашнє завдання" value="${esc(homework)}" ${saving ? 'disabled' : ''}>
        <button type="submit" class="secondary-button" ${saving ? 'disabled' : ''}>${saving ? 'Збереження…' : 'Зберегти'}</button>
        <p class="form-error" data-homework-error role="alert" ${error ? '' : 'hidden'}>${esc(error)}</p>
      </form>
      <button type="button" class="lesson-card-menu" data-lesson-menu="${esc(lesson.id)}" aria-label="Дії з уроком ${esc(dateLabel)}" aria-haspopup="menu">⋯</button>
    </article>`;
  }).join('');
  app.innerHTML = `${header('Класний журнал')}<main class="page-content lesson-list-page">${s.replacementNotice ? '<p class="info-banner replacement-notice" role="status">' + esc(s.replacementNotice) + '</p>' : ''}
    <div class="lesson-toolbar"><button class="secondary-button" data-action="planned-lessons">Плановий список</button><button class="primary-button" data-action="add-lesson-modal">Додати урок</button><button class="secondary-button" data-action="replacements">Заміни</button></div>
    <div class="section-heading"><div><h2>Уроки</h2><p class="muted">${esc(s.journalTerms.find((term) => term.id === s.journalContext.termId)?.name ?? 'Семестр')}</p></div><span class="count-pill">${s.lessons.length} уроків</span></div>
    <section class="lesson-list lesson-list-scroll" data-lesson-list>${rows || '<p class="muted lesson-list-empty">У цьому семестрі уроків немає.</p>'}</section></main>${nav()}`;
  const list = app.querySelector('[data-lesson-list]');
  if (s.lessonListInitialId) {
    const target = app.querySelector('[data-lesson-row="' + s.lessonListInitialId + '"]');
    if (list && target) list.scrollTop = Math.max(0, target.offsetTop);
    s.lessonListScrollTop = list?.scrollTop ?? 0;
    s.lessonListInitialId = null;
  } else if (list) {
    list.scrollTop = Math.max(0, Number(s.lessonListScrollTop) || 0);
  }
  s.lessonListRenderedTermId = s.journalContext.termId;
  app.querySelectorAll('[data-lesson]').forEach((button) => button.addEventListener('click', () => openLessonById(button.dataset.lesson)));
  app.querySelectorAll('[data-homework-form]').forEach((form) => {
    const input = form.elements?.homeworkText;
    if (!input) return;
    input.addEventListener('input', () => { s.homeworkDrafts[form.dataset.lessonId] = input.value; });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      void saveLessonHomework(form.dataset.lessonId, input);
    });
  });
  bindLessonContextTargets();
}

async function openPlannedLessons(termId = null) {
  s.sequenceError = '';
  s.sequencePage = 0;
  s.sequenceTermId = termId || s.journalContext.termId || 'all';
  s.showInactiveSequence = false;
  s.sequencePreview = null;
  s.sequenceResult = null;
  s.screen = 'planned-lessons';
  s.nav = navigateTo(s.nav, 'planned-lessons', { journalId: s.journal.id });
  render();
  try {
    const result = await repo.getJournalSequence(s.journal.id, null, { configured: true });
    s.sequenceRows = result.lessons ?? [];
    s.sequenceTerms = result.terms ?? [];
    s.journalTerms = s.sequenceTerms;
    s.sequencePlanItems = result.planItems ?? [];
  } catch (error) {
    s.sequenceError = error.message || 'Не вдалося завантажити плановий список уроків.';
  }
  render();
}

function planEditorDirty() {
  return isLessonPlanDirty(s.planEditorItems, JSON.parse(s.planEditorOriginal || '[]'));
}

async function openLessonPlanEditor(termId = null) {
  s.journalContext = selectJournalContext(s.journalContext, s.journal?.id);
  s.planEditorError = '';
  s.planEditorNotice = '';
  s.planEditorLoading = true;
  s.planEditorSaving = false;
  s.planEditorPasteText = '';
  s.planEditorPastePreview = null;
  s.planEditorTerms = [];
  s.planEditorAllItems = [];
  s.planEditorItems = [];
  s.planEditorOriginal = '[]';
  s.screen = 'plan-editor';
  s.nav = navigateJournalTab(s.nav, 'plan-editor', { journalId: s.journal.id });
  render();
  try {
    const result = await repo.getJournalSequence(s.journal.id, null, { configured: true });
    s.planEditorTerms = result.terms ?? [];
    s.journalTerms = s.planEditorTerms;
    s.planEditorAllItems = result.planItems ?? [];
    s.journalContext.termId = s.planEditorTerms.find((term) => term.id === (termId || s.journalContext.termId))?.id ?? s.planEditorTerms[0]?.id ?? null;
    s.planEditorItems = s.planEditorAllItems.filter((item) => item.termId === s.journalContext.termId).map((item) => ({ ...item }));
    s.planEditorOriginal = JSON.stringify(s.planEditorItems);
    if (!s.journalContext.termId) s.planEditorError = 'Для цього журналу поки немає семестрів.';
  } catch (error) {
    s.planEditorError = error.message || 'Не вдалося завантажити план уроків.';
  } finally {
    s.planEditorLoading = false;
    render();
  }
}

function planEditor() {
  const dirty = planEditorDirty();
  const rows = s.planEditorItems.map((item, index) => {
    const workType = item.workType ?? '';
    return '<article class="plan-item-card" data-plan-row="' + index + '">' +
      '<div class="plan-item-position" aria-label="Позиція ' + (index + 1) + '">' + (index + 1) + '</div>' +
      '<div class="plan-item-fields"><label>Тема<input type="text" maxlength="300" required data-plan-topic="' + index + '" value="' + esc(item.topic) + '" aria-label="Тема, пункт ' + (index + 1) + '"></label>' +
      '<label>Тип роботи<select data-plan-work-type="' + index + '" aria-label="Тип роботи, пункт ' + (index + 1) + '"><option value="" ' + (!workType ? 'selected' : '') + '>Звичайний урок</option><option value="independent" ' + (workType === 'independent' ? 'selected' : '') + '>Самостійна робота</option><option value="control" ' + (workType === 'control' ? 'selected' : '') + '>Контрольна робота</option></select></label>' +
      (item.inUse ? '<p class="plan-item-fixed">Використовується уроком — видалення недоступне.</p>' : '') + '</div>' +
      '<div class="plan-item-actions"><button type="button" class="secondary-button" data-action="plan-move" data-index="' + index + '" data-offset="-1" aria-label="Перемістити пункт ' + (index + 1) + ' вище" ' + (index === 0 ? 'disabled' : '') + '>↑</button><button type="button" class="secondary-button" data-action="plan-move" data-index="' + index + '" data-offset="1" aria-label="Перемістити пункт ' + (index + 1) + ' нижче" ' + (index === s.planEditorItems.length - 1 ? 'disabled' : '') + '>↓</button>' +
      (!item.inUse ? '<button type="button" class="danger-button" data-action="plan-delete" data-index="' + index + '" aria-label="Видалити пункт ' + (index + 1) + '">Видалити</button>' : '') + '</div></article>';
  }).join('');
  const preview = s.planEditorPastePreview;
  app.innerHTML = header('Класний журнал', 'lessons') + '<main class="page-content plan-editor-page">' +
    (s.planEditorLoading ? '<p class="muted" role="status">Завантажуємо план…</p>' : '') +
    '<div class="plan-editor-toolbar"><h2>Теми за порядком</h2><span class="plan-editor-dirty" role="status">' + (dirty ? 'Є незбережені зміни' : 'Усі зміни збережено') + '</span></div>' +
    (rows ? '<section class="plan-item-list" aria-label="Теми плану">' + rows + '</section>' : '<p class="plan-empty">У цьому семестрі тем ще немає. Додайте тему або вставте список.</p>') +
    '<button type="button" class="secondary-button plan-add-button" data-action="plan-add">＋ Додати тему</button>' +
    '<section class="plan-paste-panel"><h2>Вставити список</h2><p class="muted">Одна тема в кожному рядку. Порожні рядки пропускаються, початкову нумерацію «1.» або «1)» буде прибрано.</p>' +
    '<label for="plan-paste-text">Список тем</label><textarea id="plan-paste-text" rows="6" placeholder="1. Вступ до теми&#10;2) Основні поняття&#10;Практичні вправи">' + esc(s.planEditorPasteText) + '</textarea>' +
    '<button type="button" class="secondary-button" data-action="plan-paste-preview">Переглянути список</button>' +
    (preview ? '<div class="plan-paste-preview" role="region" aria-label="Попередній перегляд"><strong>Буде додано: ' + preview.length + ' тем</strong><ol>' + preview.map((topic) => '<li>' + esc(topic) + '</li>').join('') + '</ol><button type="button" class="primary-button" data-action="plan-paste-append" ' + (!preview.length ? 'disabled' : '') + '>Додати в кінець плану</button></div>' : '') + '</section>' +
    (s.planEditorError ? '<p class="form-error" role="alert">' + esc(s.planEditorError) + '</p>' : '') +
    (s.planEditorNotice ? '<p class="plan-editor-notice" role="status">' + esc(s.planEditorNotice) + '</p>' : '') +
    '<div class="plan-editor-footer"><span class="muted">' + (dirty ? 'Не забудьте зберегти зміни.' : 'План зберігається одним запитом.') + '</span><button type="button" class="primary-button" data-action="plan-save" ' + (!dirty || s.planEditorSaving || s.planEditorLoading ? 'disabled' : '') + '>' + (s.planEditorSaving ? 'Зберігаємо…' : 'Зберегти') + '</button></div></main>' + nav();
  app.querySelector('#plan-paste-text')?.addEventListener('input', (event) => {
    s.planEditorPasteText = event.target.value;
    s.planEditorPastePreview = null;
    app.querySelector('.plan-paste-preview')?.remove();
  });
  app.querySelectorAll('[data-plan-topic]').forEach((input) => input.addEventListener('input', () => {
    s.planEditorItems[Number(input.dataset.planTopic)].topic = input.value;
    updatePlanEditorDirtyState();
  }));
  app.querySelectorAll('[data-plan-work-type]').forEach((select) => select.addEventListener('change', () => {
    s.planEditorItems[Number(select.dataset.planWorkType)].workType = select.value || null;
    updatePlanEditorDirtyState();
  }));
}

function updatePlanEditorDirtyState() {
  const dirty = planEditorDirty();
  const label = app.querySelector('.plan-editor-dirty');
  if (label) label.textContent = dirty ? 'Є незбережені зміни' : 'Усі зміни збережено';
  const save = app.querySelector('[data-action="plan-save"]');
  if (save) save.disabled = !dirty || s.planEditorSaving;
}

async function savePlanEditor() {
  if (s.planEditorSaving || !s.journalContext.termId) return;
  if (s.planEditorItems.some((item) => !String(item.topic ?? '').trim())) {
    s.planEditorError = 'Заповніть тему кожного пункту перед збереженням.';
    render();
    app.querySelector('[data-plan-topic="' + s.planEditorItems.findIndex((item) => !String(item.topic ?? '').trim()) + '"]')?.focus();
    return;
  }
  s.planEditorSaving = true; s.planEditorError = ''; s.planEditorNotice = ''; render();
  try {
    await repo.saveLessonPlan(s.journal.id, s.journalContext.termId, s.planEditorItems);
    const refreshed = await repo.getJournalSequence(s.journal.id, null, { configured: true });
    s.planEditorAllItems = refreshed.planItems ?? [];
    s.planEditorItems = s.planEditorAllItems.filter((item) => item.termId === s.journalContext.termId).map((item) => ({ ...item }));
    s.planEditorOriginal = JSON.stringify(s.planEditorItems);
    s.planEditorNotice = 'План уроків збережено.';
  } catch (error) {
    s.planEditorError = String(error?.message ?? '').includes('plan_item_in_use')
      ? 'Тему вже використано в уроці. Залиште цей пункт у плані; його можна редагувати, але не видаляти.'
      : error.message || 'Не вдалося зберегти план уроків.';
  } finally {
    s.planEditorSaving = false;
    render();
  }
}

async function previewSemesterGeneration() {
  if (!s.sequenceTermId || s.sequenceTermId === 'all' || s.sequenceGenerating) return;
  s.sequenceError = '';
  s.sequenceResult = null;
  s.sequencePreview = null;
  render();
  try {
    s.sequencePreview = await repo.previewGenerateLessons(s.sequenceTermId);
  } catch (error) {
    s.sequenceError = error.message || 'Не вдалося сформувати попередній перегляд.';
  }
  render();
}

async function applySemesterGeneration() {
  if (!s.sequencePreview || !s.sequenceTermId || s.sequenceTermId === 'all' || s.sequenceGenerating) return;
  const termId = s.sequenceTermId;
  s.sequenceGenerating = true;
  s.sequenceError = '';
  render();
  try {
    s.sequenceResult = await repo.generateLessons(termId);
    s.sequencePreview = null;
    try {
      const refreshed = await repo.getJournalSequence(s.journal.id, null, { configured: true });
      s.sequenceRows = refreshed.lessons ?? [];
      s.sequenceTerms = refreshed.terms ?? [];
      s.sequencePlanItems = refreshed.planItems ?? [];
    } catch (error) {
      s.sequenceError = 'Уроки сформовано, але список не вдалося оновити: ' + (error.message || 'помилка оновлення.');
    }
  } catch (error) {
    s.sequenceError = error.message || 'Не вдалося сформувати уроки семестру.';
  } finally {
    s.sequenceGenerating = false;
    render();
  }
}

function plannedLessons() {
  const selectedTerm = s.sequenceTerms.find((term) => term.id === s.sequenceTermId);
  const inTerm = (lesson) => !selectedTerm || (lesson.date >= selectedTerm.startsOn && lesson.date <= selectedTerm.endsOn);
  const allRows = s.sequenceRows.filter(inTerm).sort((a, b) => a.date.localeCompare(b.date) || a.number - b.number);
  const visible = allRows.filter((lesson) => s.showInactiveSequence || !['cancelled', 'replaced'].includes(lesson.status));
  const numbered = visible.filter((lesson) => lesson.continuousNumber != null).length;
  const planCount = s.sequencePlanItems.filter((item) => !selectedTerm || item.termId === selectedTerm.id).length;
  const difference = planCount - numbered;
  const pageRows = visible.slice(0, (s.sequencePage + 1) * 200);
  const statusLabel = { planned: 'Запланований', held: 'Проведений', cancelled: 'Скасований', replaced: 'Замінений' };
  const dateLabel = (value) => new Intl.DateTimeFormat('uk-UA', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(value + 'T12:00:00'));
  const rows = pageRows.map((lesson) => {
    const inactive = ['cancelled', 'replaced'].includes(lesson.status);
    const unnumbered = lesson.continuousNumber == null;
    const kindLabel = lesson.kind === 'extra' ? '<span class="sequence-kind">дод.</span>' : lesson.kind === 'substitution' ? '<span class="sequence-kind">зам.</span>' : '';
    const topic = lesson.kind === 'regular' && lesson.status === 'planned' && !lesson.topic
      ? (lesson.effectiveTopic ? '<span class="sequence-topic-computed">' + esc(lesson.effectiveTopic) + '</span>' : '')
      : esc(lesson.topic || '');
    const time = String(lesson.number) + ' урок' + (lesson.startsAt && lesson.endsAt ? ' · ' + lesson.startsAt.slice(0, 5) + '–' + lesson.endsAt.slice(0, 5) : '');
    const colleague = lesson.kind === 'substitution' && lesson.otherTeacherName ? ' (заміна за ' + esc(lesson.otherTeacherName) + ')' : '';
    const inactiveColleague = inactive && lesson.otherTeacherName ? '<small class="sequence-colleague">' + esc(lesson.otherTeacherName) + '</small>' : '';
    return '<tr class="' + (inactive ? 'sequence-inactive ' : '') + (unnumbered ? 'sequence-unnumbered' : '') + '"><td>' + (unnumbered ? '—' : lesson.continuousNumber) + '</td><td>' + dateLabel(lesson.date) + '</td><td>' + esc(time) + '</td><td>' + kindLabel + topic + colleague + '</td><td>' + esc(statusLabel[lesson.status] || lesson.status) + inactiveColleague + '</td><td><button type="button" class="secondary-button sequence-open" data-sequence-open="' + esc(lesson.id) + '">Відкрити</button></td></tr>';
  }).join('');
  app.innerHTML = header('Класний журнал') +
    '<main class="page-content sequence-page">' +
    '<label class="sequence-toggle"><input id="sequence-inactive" type="checkbox" ' + (s.showInactiveSequence ? 'checked' : '') + '> Показати скасовані й замінені</label>' +
    '<p class="sequence-balance">Уроків у списку: <strong>' + numbered + '</strong> · Тем у плані: <strong>' + planCount + '</strong>' +
    (difference > 0 ? ' · <span class="sequence-difference">' + difference + ' тем без уроків</span>' : difference < 0 ? ' · <span class="sequence-difference">' + Math.abs(difference) + ' уроків без теми</span>' : '') + '</p>' +
    '<section class="sequence-generation" aria-labelledby="sequence-generation-title"><div><h2 id="sequence-generation-title">Формування уроків</h2><p class="muted">Оберіть семестр і перегляньте зміни перед застосуванням.</p></div>' +
    '<button class="primary-button" data-action="sequence-preview" ' + (s.sequenceTermId === 'all' || s.sequenceGenerating ? 'disabled' : '') + '>' + (s.sequenceGenerating ? 'Формуємо…' : 'Сформувати уроки семестру') + '</button>' +
    (s.sequenceTermId === 'all' ? '<p class="muted">Щоб сформувати уроки, оберіть конкретний семестр.</p>' : '') +
    (s.sequencePreview ? '<div class="sequence-preview" role="region" aria-label="Попередній перегляд формування"><h3>Попередній перегляд</h3><div class="sequence-preview-scroll"><table><thead><tr><th>Клас</th><th>Предмет</th><th>До створення</th><th>Вже є</th><th>Неробочі дні</th><th>Буде видалено</th><th>Збережеться з даними</th></tr></thead><tbody>' +
      s.sequencePreview.map((row) => '<tr><td>' + esc((row.classGrade ?? '') + (row.classLetter ? '-' + row.classLetter : '')) + '</td><td>' + esc(row.subjectName) + '</td><td>' + row.toCreate + '</td><td>' + row.alreadyExist + '</td><td>' + row.skippedCalendar + '</td><td>' + row.toRemove + '</td><td>' + row.keptWithData + '</td></tr>').join('') +
      '</tbody></table></div><p class="sequence-safety-note">Уроки з даними (позначками, оцінками, проведені або зі збереженою темою чи прив’язкою до плану) не видаляються.</p><div class="sequence-generation-actions"><button class="secondary-button" data-action="sequence-preview-cancel" ' + (s.sequenceGenerating ? 'disabled' : '') + '>Скасувати</button><button class="primary-button" data-action="sequence-generate" ' + (s.sequenceGenerating ? 'disabled' : '') + '>Підтвердити й сформувати</button></div></div>' : '') +
    (s.sequenceResult ? '<p class="sequence-result" role="status">' + (s.sequenceResult.created === 0 ? 'Нових уроків не створено — повторний запуск не створює дублікатів. ' : 'Створено уроків: ' + s.sequenceResult.created + '. ') +
      'Вже існувало: ' + s.sequenceResult.skippedExists + '; неробочих днів пропущено: ' + s.sequenceResult.skippedCalendar + '; видалено: ' + s.sequenceResult.removed + '; збережено з даними: ' + s.sequenceResult.keptWithData + '.</p>' : '') +
    '</section>' +
    (s.sequenceError ? '<p class="form-error" role="alert">' + esc(s.sequenceError) + '</p>' : '') +
    '<div class="sequence-table-wrap"><table class="sequence-table"><thead><tr><th scope="col">№</th><th scope="col">Дата</th><th scope="col">Час</th><th scope="col">Тема</th><th scope="col">Статус</th><th scope="col">Дія</th></tr></thead><tbody>' +
    (rows || '<tr><td colspan="6" class="sequence-empty">Уроків за цей період немає.</td></tr>') +
    '</tbody></table></div>' +
    (visible.length > pageRows.length ? '<button class="secondary-button sequence-more" data-action="sequence-more">Показати ще 200</button>' : '') +
    '</main>' + nav();
  app.querySelectorAll('[data-sequence-open]').forEach((button) => button.addEventListener('click', () => {
    void openScheduleLesson(button.dataset.sequenceOpen, s.journal.id);
  }));
  app.querySelector('#sequence-inactive')?.addEventListener('change', (event) => { s.showInactiveSequence = event.target.checked; s.sequencePage = 0; render(); });
}

function syncGridCellFromWindowData(lessonId, studentId) {
  const student = s.windowData?.students?.find((item) => item.id === studentId);
  const record = student?.record ?? {};
  const assessments = record.assessments ?? [];
  const selectedId = record.journalAssessmentId ?? assessments.find((item) => item.inJournal)?.id ?? null;
  const selected = assessments.find((item) => item.id === selectedId);
  const hasExplicitSelection = Object.prototype.hasOwnProperty.call(record, 'journalAssessmentId') || assessments.some((item) => Object.prototype.hasOwnProperty.call(item, 'inJournal'));
  if (s.gridData?.cells) {
    s.gridData.cells[`${lessonId}:${studentId}`] = {
      isAbsent: Boolean(record.isAbsent),
      mark: record.isAbsent ? 'н' : selected?.value ?? (hasExplicitSelection ? null : record.journalValue ?? null)
    };
  }
}
function updateWindowStudentRecord(studentId, update) {
  const student = s.windowData?.students?.find((item) => item.id === studentId);
  if (!student) return;
  student.record ??= { isAbsent: false, assessments: [], behavior: [], exits: [] };
  update(student.record);
  syncGridCellFromWindowData(s.lesson.id, studentId);
}

async function openStudentLesson(lessonId, studentId) {
  s.lesson = s.lessons.find((item) => item.id === lessonId);
  if (!s.lesson) return;
  const gridScroll = app.querySelector('.journal-grid-scroll');
  s.gridScrollLeft = gridScroll?.scrollLeft ?? 0;
  s.gridScrollTop = gridScroll?.scrollTop ?? 0;
  try {
    s.windowData = await repo.getLessonWindow(lessonId, s.journal.id);
    s.lesson = { ...s.lesson, ...s.windowData.lesson };
    const deleteGuard = await repo.getLessonDeleteGuard(lessonId);
    s.lessonRestoreAllowed = ['cancelled', 'replaced'].includes(s.lesson.status)
      || (s.lesson.status === 'held' && !deleteGuard.hasMarks);
    const lessonSlots = await repo.getBellSlots(s.lesson.date);
    s.lesson.slot = lessonSlots.find((slot) => slot.number === Number(s.lesson.number)) ?? null;
    resetLessonManagementState(s, s.lesson);
    s.sequenceStudentIndex = (s.windowData.students ?? []).findIndex(student => student.id === studentId);
    s.dialogStudentId = studentId;
    s.dialogMode = true;
    s.screen = 'lesson';
    render();
    app.querySelector('[role="dialog"] [data-dialog-close]')?.focus({ preventScroll: true });
  } catch (error) {
    alert(error.message || 'Не вдалося відкрити дані учня за урок.');
  }
}
function closeStudentDialog() {
  if (!s.dialogMode) return;
  sequenceRequests.invalidate();
  const studentId = s.dialogStudentId;
  s.dialogMode = false;
  s.dialogStudentId = null;
  s.screen = 'grid';
  render();
  const gridScroll = app.querySelector('.journal-grid-scroll');
  if (gridScroll) { gridScroll.scrollLeft = s.gridScrollLeft; gridScroll.scrollTop = s.gridScrollTop; }
  const cell = [...app.querySelectorAll('[data-grid-cell]')].find((item) => item.dataset.gridCell === s.lesson?.id && item.dataset.gridStudent === studentId);
  cell?.focus({ preventScroll: true });
}
const desktopGridMedia = window.matchMedia('(min-width: 1024px)');
function rememberCurrentJournalTab() {
  const tab = journalTabName();
  if (!JOURNAL_TABS.includes(tab)) return;
  const grid = app.querySelector('.journal-grid-scroll');
  s.journalContext = rememberJournalTab(s.journalContext, tab, {
    x: window.scrollX, y: window.scrollY, gridX: grid?.scrollLeft ?? 0, gridY: grid?.scrollTop ?? 0,
    lessonId: s.lesson?.id ?? s.gridFocusLessonId
  });
}
function restoreJournalTab(tab) {
  const saved = s.journalContext.tabs[tab];
  if (!saved) { window.scrollTo(0, 0); return; }
  requestAnimationFrame(() => {
    window.scrollTo(saved.x ?? 0, saved.y ?? 0);
    const grid = app.querySelector('.journal-grid-scroll');
    if (grid) { grid.scrollLeft = saved.gridX ?? 0; grid.scrollTop = saved.gridY ?? 0; }
    if (tab === 'lessons' && saved.lessonId) [...app.querySelectorAll('[data-lesson]')].find(el => el.dataset.lesson === saved.lessonId)?.focus({ preventScroll: true });
  });
}
async function switchJournalTab(tab) {
  if (!JOURNAL_TABS.includes(tab) || tab === journalTabName()) return;
  const allowed = await canSwitchJournalTab({
    dirty: s.screen === 'plan-editor' && planEditorDirty(),
    confirm: () => window.confirm('Є незбережені зміни в плані. Відкинути їх і перейти?'),
    finishDraft: quickBinding?.hasDraft ? () => quickBinding.finish() : null,
    whenIdle: () => quickQueue.whenIdle(), hasError: () => Boolean(quickBinding?.hasError)
  });
  if (!allowed) return;
  rememberCurrentJournalTab();
  try {
    if (tab === 'grid') await openJournalGrid(null, s.journalContext.tabs.grid?.lessonId ?? null);
    if (tab === 'plan-editor') await openLessonPlanEditor(s.journalContext.termId);
    if (tab === 'lessons') {
      s.nav = navigateJournalTab(s.nav, 'lessons', { journalId: s.journal.id });
      await openLessonList(s.journalContext.termId, false);
    }
    if (tab === 'journal-week') {
      s.nav = navigateJournalTab(s.nav, tab, { journalId: s.journal.id });
      s.screen = tab; s.journalContext.weekStart ||= weekStartIso(localIsoDate());
      await loadJournalWeek();
    }
    restoreJournalTab(tab);
  } catch (error) { window.alert(error.message || 'Не вдалося відкрити вкладку.'); }
}
async function loadJournalWeek() {
  const request = journalWeekRequests.begin();
  const start = s.journalContext.weekStart, id = s.journal.id;
  const current = () => journalWeekRequests.isCurrent(request) && s.journal?.id === id && s.journalContext.weekStart === start;
  s.journalWeekRows = []; s.journalWeekError = ''; s.journalWeekLoading = true;
  if (s.screen === 'journal-week') render();
  try {
    const rows = await repo.getWeekSchedule(start, null);
    if (current()) s.journalWeekRows = journalWeekRows(rows, id);
  } catch (error) {
    if (current()) s.journalWeekError = error.message || 'Не вдалося завантажити розклад.';
  } finally {
    if (current()) {
      s.journalWeekLoading = false;
      if (s.screen === 'journal-week') render();
    }
  }
}
function journalWeek() {
  const start = s.journalContext.weekStart;
  const days = Array.from({ length: 7 }, (_, i) => shiftIsoDate(start, i));
  const format = new Intl.DateTimeFormat('uk-UA', { weekday: 'long', day: 'numeric', month: 'long' });
  app.innerHTML = header('Класний журнал') + '<main class="page-content">' +
    '<div class="journal-week-controls"><button type="button" class="secondary-button" data-action="journal-week-shift" data-offset="-1" aria-label="Попередній тиждень">←</button><span>' + esc(date(start)) + ' — ' + esc(date(days[6])) + '</span><button type="button" class="secondary-button" data-action="journal-week-shift" data-offset="1" aria-label="Наступний тиждень">→</button></div>' +
    (s.journalWeekLoading ? '<p role="status">Завантажуємо…</p>' : s.journalWeekError ? '<p role="alert">' + esc(s.journalWeekError) + '</p>' :
      days.map(day => {
        const rows = (s.journalWeekRows || []).filter(r => r.day === day);
        return '<section class="journal-week-day"><h2>' + esc(format.format(new Date(day + 'T12:00:00'))) + '</h2>' +
          (rows.map(row => renderScheduleCardHtml(row, 'journal-week')).join('') || '<p class="muted">Уроків немає</p>') + '</section>';
      }).join('')) + '</main>' + nav();
  app.querySelectorAll('[data-journal-week-lesson]').forEach(button => button.addEventListener('click', () =>
    openScheduleLesson(button.dataset.journalWeekLesson, button.dataset.journalWeekJournal)));
}
async function loadJournalGrid(anchorDate, focusLessonId = null, selectedTermId = null, explicitLessonFocus = false) {
  const request = ++s.gridRequest;
  const journalId = s.journal.id;
  await quickQueue.whenIdle();
  if (request !== s.gridRequest || s.journal?.id !== journalId) return false;
  const terms = (await repo.getTerms()).filter((item) => s.journal.schoolYear == null || Number(item.schoolYear) === Number(s.journal.schoolYear));
  const term = journalGridTerm(terms, s.journal.schoolYear, anchorDate, s.journalContext.termId, explicitLessonFocus, selectedTermId);
  if (!term) {
    if (request !== s.gridRequest || s.journal?.id !== journalId) return false;
    Object.assign(s, { gridMonth: anchorDate.slice(0, 7), gridFocusLessonId: focusLessonId,
      gridTerms: terms, journalTerms: terms, journalContext: { ...s.journalContext, termId: null }, gridRange: null, gridData: null, gridTopics: null,
      gridSummary: null, gridTopicError: '', gridSummaryError: '', gridLoading: false, gridError: '' });
    return true;
  }
  const range = { from: term.startsOn, to: term.endsOn };
  const [data, lessons] = await loadJournalGridInputs(repo, { journalId, ...range });
  let topics = null, topicError = '', summary = null, summaryError = '';
  const yearStart = terms[0]?.startsOn ?? term.startsOn;
  const yearEnd = terms.at(-1)?.endsOn ?? term.endsOn;
  try {
    const yearLessons = (await repo.getLessons(journalId)).filter((lesson) =>
      lesson.date >= yearStart && lesson.date <= yearEnd);
    const ranges = topicRanges(yearLessons);
    const topicData = await repo.getTopicJournalData(journalId, yearLessons);
    topics = { ranges, data: topicData, lessons: yearLessons };
  } catch (error) {
    topicError = error.message
      ? 'Не вдалося завантажити підсумки: ' + error.message
      : 'Не вдалося завантажити підсумки тем.';
  }
  try {
    const summaryData = await repo.getSummaryJournalData(journalId, term, s.journal.schoolYear, terms);
    summary = { term, year: s.journal.schoolYear, data: { ...summaryData, averages: topics
      ? calculateSummaryAverages(data.students.map((student) => student.id), terms, term,
          s.journal.schoolYear, topics.ranges, topics.data, summaryData.marks)
      : {} } };
  } catch (error) { summaryError = error.message || 'Не вдалося завантажити підсумки семестру.'; }
  if (request !== s.gridRequest || s.journal?.id !== journalId) return false;
  const validFocus = lessons.some(lesson => lesson.id === focusLessonId) ? focusLessonId : null;
  Object.assign(s, { gridMonth: term.startsOn.slice(0, 7), gridFocusLessonId: validFocus,
    gridTerms: terms, journalTerms: terms, journalContext: { ...s.journalContext, termId: term.id }, gridRange: range, gridData: data,
    lessons, gridLoading: false, gridError: '', gridTopics: topics, gridTopicError: topicError,
    gridSummary: summary, gridSummaryError: summaryError });
  return true;
}
async function openJournalGrid(month = null, focusLessonId = null, explicitLessonFocus = false) {
  s.journalContext = selectJournalContext(s.journalContext, s.journal?.id);
  if (!s.journal) return;
  s.gridLoading = false;
  s.gridError = '';
  const lessons = await repo.getLessons(s.journal.id);
  const focused = lessons.find((lesson) => lesson.id === focusLessonId);
  const anchor = focused?.date ?? (focusLessonId && s.lesson?.id === focusLessonId ? s.lesson.date : null) ?? (month ? month + '-01' : localIsoDate());
  if (!await loadJournalGrid(anchor, focusLessonId, null, explicitLessonFocus)) return;
  s.nav = navigateJournalTab(s.nav, 'grid', { journalId: s.journal.id, month: s.gridMonth, focusLessonId });
  s.screen = 'grid';
  s.gridAutoPosition = true;
  render();
}

async function refreshJournalGridOnReturn() {
  if (!s.journal || !s.gridMonth || s.gridLoading) return;
  const journalId = s.journal.id;
  const request = s.gridRequest + 1;
  s.gridLoading = true;
  s.gridError = '';
  render();
  try {
    await loadJournalGrid(s.gridRange?.from ?? localIsoDate(), s.gridFocusLessonId, s.journalContext.termId);
  } catch (error) {
    if (s.gridRequest === request && s.journal?.id === journalId) {
      s.gridError = error.message || 'Не вдалося оновити журнал.';
    }
  } finally {
    if (s.gridRequest === request && s.journal?.id === journalId) {
      s.gridLoading = false;
      if (s.gridReturnLessonId) {
        s.gridRestoreScroll = true;
        s.gridRestoreFocus = s.gridReturnLessonId;
      }
      if (s.screen === 'grid') render();
    }
  }
}
desktopGridMedia.addEventListener('change', async () => {
  if (s.screen !== 'grid') return;
  if (!desktopGridMedia.matches && s.gridQuickMode) {
    if (quickBinding?.hasDraft && !quickBinding.finish()) return;
    await quickQueue.whenIdle();
    if (quickBinding?.hasError) return;
  }
  const scroll = app.querySelector('.journal-grid-scroll');
  s.gridScrollLeft = scroll?.scrollLeft ?? 0;
  s.gridScrollTop = scroll?.scrollTop ?? 0;
  s.gridRestoreScroll = true;
  s.gridRestoreFocus = null;
  render();
});
function journalGrid() {
  if (s.gridLoading || s.gridError) {
    app.innerHTML = header('Класний журнал') + '<main class="page-content">' +
      (s.gridLoading ? '<p role="status">Завантажуємо журнал…</p>' :
        '<p role="alert">' + esc(s.gridError) + '</p><button data-action="grid-reload">Повторити</button>') + '</main>' + nav();
    return;
  }
  if (!s.gridTerms.length) {
    app.innerHTML = header('Класний журнал') + '<main class="page-content"><div class="journal-grid-empty">' +
      '<strong>Для цього навчального року немає семестрів</strong><p>Перейдіть до уроків і плану або додайте семестри в налаштуваннях.</p>' +
      '<button type="button" class="secondary-button" data-action="lessons">Уроки і план</button></div></main>' + nav();
    return;
  }
  const g = s.gridData ?? { lessons: [], students: [], cells: {} };
  const today = localIsoDate();
  const quickMode = Boolean(s.journalContext.termId && s.gridQuickMode);
  const emptyState = getDesktopJournalEmptyState(g);
  const exportFrom = s.gridRange?.from ?? today;
  const exportTo = s.gridRange?.to ?? today;
  const body = g.lessons.length && g.students.length
    ? renderDesktopJournalTable(g, { today, focusLessonId: s.gridFocusLessonId, escape: esc, quickMode,
      topics: s.gridTopics, expanded: s.topicExpanded ??= new Set(), summary: s.gridSummary })
    : `<div class="journal-grid-empty"><strong>${esc(emptyState.title)}</strong><p>${esc(emptyState.description)}</p></div>`;
  app.innerHTML = `${header('Класний журнал')}<main class="page-content journal-grid-page ${quickMode ? 'has-touch-quick' : ''}">
    <div class="journal-grid-heading">
    <label class="journal-quick-icon" title="Швидке введення"><input type="checkbox" data-quick-toggle aria-label="Швидке введення" ${quickMode ? 'checked' : ''}><span aria-hidden="true">✎</span></label>
    <details class="journal-export"><summary aria-label="Експорт CSV" title="Експорт CSV">⇩</summary><form id="journal-export-form"><label>Від<input type="date" name="from" required value="${exportFrom}"></label><label>До<input type="date" name="to" required value="${exportTo}"></label><button class="secondary-button">Завантажити CSV</button><p class="form-error" id="journal-export-error" role="alert" hidden></p></form></details></div>
    
    ${quickMode ? `<section class="quick-journal-controls"><p class="quick-desktop-help">Оберіть клітинку. Введіть 1–12 або «н» / Y. Enter, стрілки й Tab зберігають та переміщують, Delete очищає, Escape скасовує введення.</p>${renderTouchQuickPanel()}<p data-quick-status role="status" aria-live="polite"></p></section>` : ''}${body}</main>${nav()}`;
  if (s.gridAutoPosition) {
    positionJournalAtPlannedLesson(app.querySelector('.journal-grid-scroll'), g.lessons);
    s.gridAutoPosition = false;
  }
  if (s.gridRestoreScroll) {
    const scroll = app.querySelector('.journal-grid-scroll');
    if (scroll) { scroll.scrollLeft = s.gridScrollLeft; scroll.scrollTop = s.gridScrollTop; }
    const target = [...app.querySelectorAll('[data-grid-lesson]')].find((item) => item.dataset.gridLesson === s.gridRestoreFocus);
    if (s.gridReturnLessonId) target?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    target?.focus({ preventScroll: true });
    s.gridReturnLessonId = null;
    s.gridRestoreScroll = false;
    s.gridRestoreFocus = null;
  }
  app.querySelectorAll('[data-grid-lesson]').forEach((button) => button.addEventListener('click', () => openLessonById(button.dataset.gridLesson)));
  if (s.gridTopics) {
    bindTopicColumns({ root: app, expanded: s.topicExpanded ??= new Set(), data: s.gridTopics.data,
      ranges: s.gridTopics.ranges, repo, students: s.gridData?.students ?? [], redraw: (focus) => {
        if (s.gridSummary && s.gridTopics) s.gridSummary.data.averages = calculateSummaryAverages(
          (s.gridData?.students ?? []).map((student) => student.id), s.gridTerms, s.gridSummary.term,
          s.gridSummary.year, s.gridTopics.ranges, s.gridTopics.data, s.gridSummary.data.marks);
        const scroll = app.querySelector('.journal-grid-scroll');
        s.gridScrollLeft = scroll?.scrollLeft ?? 0; s.gridScrollTop = scroll?.scrollTop ?? 0;
        s.gridRestoreScroll = true; s.gridRestoreFocus = null; render();
        const target = focus.toggle
          ? [...app.querySelectorAll('[data-topic-toggle]')].find((el) => el.dataset.topicToggle === focus.toggle)
          : [...app.querySelectorAll('[data-topic-edit]')].find((el) => el.dataset.topicLesson === focus.lessonId &&
            el.dataset.topicStudent === focus.studentId && el.dataset.topicEdit === focus.field);
        target?.focus({ preventScroll: true });
      } });
  }
  if (s.gridTopicError) {
    const notice = document.createElement('p');
    notice.setAttribute('role', 'alert'); notice.textContent = s.gridTopicError;
    app.querySelector('main')?.prepend(notice);
    const retry = document.createElement('button');
    retry.type = 'button'; retry.textContent = 'Повторити завантаження підсумків';
    retry.addEventListener('click', () => void refreshJournalGridOnReturn());
    notice.append(retry);
  }
  if (s.gridSummary) {
    bindTermColumns({ root: app, ...s.gridSummary, repo, journalId: s.journal.id, students: s.gridData?.students ?? [], redraw: ({ field, studentId }) => {
      if (s.gridSummary && s.gridTopics) s.gridSummary.data.averages = calculateSummaryAverages(
        (s.gridData?.students ?? []).map((student) => student.id), s.gridTerms, s.gridSummary.term,
        s.gridSummary.year, s.gridTopics.ranges, s.gridTopics.data, s.gridSummary.data.marks);
      const scroll = app.querySelector('.journal-grid-scroll');
      s.gridScrollLeft = scroll?.scrollLeft ?? 0; s.gridScrollTop = scroll?.scrollTop ?? 0;
      s.gridRestoreScroll = true; s.gridRestoreFocus = null; render();
      [...app.querySelectorAll('[data-summary-edit]')].find((el) =>
        el.dataset.summaryEdit === field && el.dataset.summaryStudent === studentId)?.focus({ preventScroll: true });
    } });
  }
  if (s.gridSummaryError) {
    const notice = document.createElement('p');
    notice.setAttribute('role', 'alert'); notice.textContent = s.gridSummaryError;
    const retry = document.createElement('button');
    retry.type = 'button'; retry.textContent = 'Повторити завантаження підсумків';
    retry.addEventListener('click', () => void refreshJournalGridOnReturn());
    notice.append(retry); app.querySelector('main')?.prepend(notice);
  }
  quickBinding = null;
  if (quickMode) {
    if (!quickFailures.has(s.journal.id)) quickFailures.set(s.journal.id, new Map());
    quickBinding = bindQuickJournal({ root: app, grid: g, repo, queue: quickQueue, journalId: s.journal.id,
      failures: quickFailures.get(s.journal.id),
      getToday: localIsoDate, touchMode: () => !desktopGridMedia.matches, onDetachedError: (message) => alert(message),
      onIdle: () => void refreshQuickSummaries() });
  } else {
    app.querySelectorAll('[data-grid-cell]').forEach((button) => button.addEventListener('click', () =>
      openStudentLesson(button.dataset.gridCell, button.dataset.gridStudent)
    ));
  }
  const changeQuickMode = async (nextMode, toggle) => {
    if (quickBinding && !quickBinding.finish()) { if (toggle) toggle.checked = true; return; }
    const scroll = app.querySelector('.journal-grid-scroll');
    const left = scroll?.scrollLeft ?? 0, top = scroll?.scrollTop ?? 0;
    if (quickQueue.pending) {
      if (toggle) toggle.disabled = true;
      if (scroll) scroll.inert = true;
      await quickQueue.whenIdle();
      if (scroll) scroll.inert = false;
      if (toggle) toggle.disabled = false;
      if (quickBinding?.hasError) { if (toggle) { toggle.checked = s.gridQuickMode; toggle.focus(); } return; }
    }
    s.gridQuickMode = nextMode;
    render();
    const next = app.querySelector('.journal-grid-scroll');
    if (next) { next.scrollLeft = left; next.scrollTop = top; }
    app.querySelector('[data-quick-toggle]')?.focus({ preventScroll: true });
  };
  app.querySelector('[data-quick-toggle]')?.addEventListener('change', (event) =>
    void changeQuickMode(event.currentTarget.checked, event.currentTarget));
  app.querySelector('[data-quick-close]')?.addEventListener('click', () =>
    void changeQuickMode(false, app.querySelector('[data-quick-toggle]')));
  bindLessonContextTargets();
  app.querySelector('#journal-export-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    const error = form.querySelector('#journal-export-error');
    error.hidden = true;
    if (values.from > values.to) {
      error.textContent = 'Початок періоду не може бути пізніше його завершення.';
      error.hidden = false;
      return;
    }
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      const exportGrid = await repo.getJournalGrid({ journalId: s.journal.id, from: values.from, to: values.to });
      const csv = buildJournalCsv(exportGrid);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = journalCsvFilename(s.journal.className, s.journal.subject, values.from, values.to);
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      error.textContent = err.message || 'Не вдалося сформувати CSV.';
      error.hidden = false;
    } finally {
      button.disabled = false;
    }
  });
}


async function loadReplacementRows() {
  const range = getReplacementRange(s.replacementPeriod, {
    today: localIsoDate(), periods: s.replacementPeriods || {},
    from: s.replacementFrom, to: s.replacementTo
  });
  if (!range.from || !range.to || range.from > range.to) {
    s.replacementRows = [];
    s.replacementError = 'Перевірте межі власного періоду.';
    return;
  }
  s.replacementFrom = range.from;
  s.replacementTo = range.to;
  try {
    s.replacementRows = await repo.getReplacementReport(s.replacementTab, range.from, range.to);
    s.replacementError = '';
  } catch (error) {
    s.replacementRows = [];
    s.replacementError = error.message || 'Не вдалося завантажити звіт замін.';
  }
}

async function openReplacements(tab = s.replacementTab) {
  s.replacementTab = tab;
  const today = localIsoDate();
  s.replacementPeriods = await repo.getReplacementPeriods(today);
  const range = getReplacementRange(s.replacementPeriod, {
    today, periods: s.replacementPeriods,
    from: s.replacementFrom, to: s.replacementTo
  });
  s.replacementFrom = range.from;
  s.replacementTo = range.to;
  await loadReplacementRows();
  s.nav = navigateTo(s.nav, 'replacements', { tab });
  s.screen = 'replacements';
  render();
}

function renderReplacements() {
  const filter = s.replacementFilter.trim().toLocaleLowerCase('uk');
  const rows = s.replacementRows.filter((row) => !filter || String(row.otherTeacherName || '').toLocaleLowerCase('uk').includes(filter));
  const totals = new Map();
  for (const row of rows) {
    const name = row.otherTeacherName || 'Ім’я не вказано';
    totals.set(name, (totals.get(name) || 0) + 1);
  }
  const timeFor = (row) => row.startsAt && row.endsAt
    ? row.slotNumber + ' урок · ' + row.startsAt.slice(0, 5) + '–' + row.endsAt.slice(0, 5)
    : row.slotNumber + ' урок';
  const classFor = (row) => String(row.classGrade ?? '') + (row.classLetter ? '-' + row.classLetter : '');
  const editButton = (row) => s.replacementTab === 'replaced'
    ? '<button type="button" class="secondary-button replacement-edit-name" data-edit-replacement="' + esc(row.lessonId) + '">Змінити ім’я</button>'
    : '';
  const tableRows = rows.map((row) => '<tr><td>' + esc(date(row.date)) + '</td><td>' + esc(timeFor(row)) + '</td><td>' + esc(classFor(row)) + '</td><td>' + esc(row.subjectName) + '</td><td><button type="button" class="replacement-topic-link" data-open-replacement="' + esc(row.lessonId) + '">' + esc(row.topic || 'Тема не вказана') + '</button></td><td>' + esc(row.otherTeacherName || 'Ім’я не вказано') + '</td><td>' + editButton(row) + '</td></tr>').join('');
  const cards = rows.map((row) => '<article class="replacement-report-card"><button type="button" class="replacement-row-open" data-open-replacement="' + esc(row.lessonId) + '"><strong>' + esc(date(row.date)) + ' · ' + esc(timeFor(row)) + '</strong><span>' + esc(classFor(row)) + ' клас · ' + esc(row.subjectName) + '</span><span>' + esc(row.topic || 'Тема не вказана') + '</span><small>' + esc(row.otherTeacherName || 'Ім’я не вказано') + '</small></button>' + editButton(row) + '</article>').join('');
  const totalRows = [...totals.entries()].sort((a, b) => a[0].localeCompare(b[0], 'uk'))
    .map(([name, count]) => '<li><span>' + esc(name) + '</span><strong>' + count + '</strong></li>').join('');
  const activeMade = s.replacementTab === 'made';
  app.innerHTML = header('Заміни') +
    '<main class="page-content"><div class="crumb">НАВЧАЛЬНИЙ ПРОЦЕС <span>/</span> ЗАМІНИ</div>' +
    '<div class="section-heading"><div><h1>Заміни</h1><p class="muted">' + (activeMade ? 'Я замінював(ла)' : 'Мене замінювали') + '</p></div><button type="button" class="primary-button" data-action="add-substitution">Додати заміну</button></div>' +
    '<div class="replacement-tabs" role="tablist" aria-label="Тип звіту"><button type="button" role="tab" aria-selected="' + activeMade + '" data-replacement-tab="made">Я замінював(ла)</button><button type="button" role="tab" aria-selected="' + !activeMade + '" data-replacement-tab="replaced">Мене замінювали</button></div>' +
    '<section class="replacement-filters"><label>Період<select name="replacement-period"><option value="month" ' + (s.replacementPeriod === 'month' ? 'selected' : '') + '>Поточний місяць</option><option value="semester" ' + (s.replacementPeriod === 'semester' ? 'selected' : '') + '>Семестр</option><option value="school_year" ' + (s.replacementPeriod === 'school_year' ? 'selected' : '') + '>Навчальний рік</option><option value="custom" ' + (s.replacementPeriod === 'custom' ? 'selected' : '') + '>Власний період</option></select></label>' +
    '<div class="replacement-custom-dates" ' + (s.replacementPeriod === 'custom' ? '' : 'hidden') + '><label>Від<input type="date" name="replacement-from" value="' + esc(s.replacementFrom) + '"></label><label>До<input type="date" name="replacement-to" value="' + esc(s.replacementTo) + '"></label></div>' +
    '<label>Фільтр за ПІП<input type="search" name="replacement-filter" value="' + esc(s.replacementFilter) + '" placeholder="Введіть прізвище"></label><button type="button" class="secondary-button" data-export-replacements>Експорт CSV</button></section>' +
    '<p class="muted replacement-total">Усього: <strong>' + rows.length + '</strong></p>' +
    (s.replacementError ? '<p class="form-error" role="alert">' + esc(s.replacementError) + '</p>' : '') +
    '<div class="replacement-table-wrap"><table class="replacement-report-table"><thead><tr><th>Дата</th><th>Час</th><th>Клас</th><th>Предмет</th><th>Тема</th><th>ПІП</th><th></th></tr></thead><tbody>' + (tableRows || '<tr><td colspan="7">За цей період записів немає.</td></tr>') + '</tbody></table></div>' +
    '<section class="replacement-report-list">' + (cards || '<p class="muted">За цей період записів немає.</p>') + '</section>' +
    '<section class="replacement-totals"><h2>Підсумки за вчителями</h2><ul>' + (totalRows || '<li><span>Немає записів</span><strong>0</strong></li>') + '</ul></section></main>' + nav();

  app.querySelectorAll('[data-replacement-tab]').forEach((button) => button.addEventListener('click', () => openReplacements(button.dataset.replacementTab)));
  app.querySelector('[name="replacement-period"]')?.addEventListener('change', async (event) => {
    s.replacementPeriod = event.currentTarget.value;
    const range = getReplacementRange(s.replacementPeriod, { today: localIsoDate(), periods: s.replacementPeriods || {} });
    s.replacementFrom = range.from; s.replacementTo = range.to;
    await loadReplacementRows(); render();
  });
  for (const name of ['replacement-from', 'replacement-to']) {
    app.querySelector('[name="' + name + '"]')?.addEventListener('change', async (event) => {
      if (name === 'replacement-from') s.replacementFrom = event.currentTarget.value;
      else s.replacementTo = event.currentTarget.value;
      await loadReplacementRows(); render();
    });
  }
  app.querySelector('[name="replacement-filter"]')?.addEventListener('input', (event) => {
    s.replacementFilter = event.currentTarget.value;
    const cursor = event.currentTarget.selectionStart;
    renderReplacements();
    const next = app.querySelector('[name="replacement-filter"]');
    next?.focus(); next?.setSelectionRange?.(cursor, cursor);
  });
  app.querySelector('[data-export-replacements]')?.addEventListener('click', () => {
    if (s.replacementFrom > s.replacementTo) {
      s.replacementError = 'Початок періоду не може бути пізніше його завершення.';
      render(); return;
    }
    const csv = buildReplacementsCsv(rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = replacementsCsvFilename(s.replacementTab, s.replacementFrom, s.replacementTo);
    document.body.append(link); link.click(); link.remove(); URL.revokeObjectURL(url);
  });
  app.querySelectorAll('[data-open-replacement]').forEach((button) => button.addEventListener('click', () => {
    const row = s.replacementRows.find((item) => item.lessonId === button.dataset.openReplacement);
    if (row) openReplacementLesson(row);
  }));
  app.querySelectorAll('[data-edit-replacement]').forEach((button) => button.addEventListener('click', () => {
    const row = s.replacementRows.find((item) => item.lessonId === button.dataset.editReplacement);
    if (row) openReplacedNameEditor(row);
  }));
}

async function openReplacementLesson(row) {
  if (!s.journals.some((journal) => journal.id === row.journalId)) s.journals = await repo.getJournals();
  s.journal = s.journals.find((journal) => journal.id === row.journalId);
  if (!s.journal) { s.replacementError = 'Журнал цього уроку недоступний.'; renderReplacements(); return; }
  s.lessons = await repo.getLessons(s.journal.id);
  s.windowData = await repo.getLessonWindow(row.lessonId, s.journal.id);
  s.lesson = { ...s.windowData.lesson, date: row.date, number: row.slotNumber, topic: row.topic, status: row.status, otherTeacherName: row.otherTeacherName, note: row.note };
  const slots = await repo.getBellSlots(row.date);
  s.lesson.slot = slots.find((slot) => slot.number === Number(row.slotNumber)) ?? null;
  resetLessonManagementState(s, s.lesson);
  s.nav = navigateTo(s.nav, 'lesson', { lessonId: row.lessonId, journalId: s.journal.id });
  s.screen = 'lesson'; render();
}

async function openSetReplacedModal(row = null) {
  const lesson = row || s.lesson;
  const names = await repo.getKnownTeacherNames();
  const noteValue = row ? (row.note ?? '') : (s.lessonStatusNote ?? lesson.note ?? '');
  app.insertAdjacentHTML('beforeend', '<div class="lesson-modal-backdrop" data-replaced-modal><section class="lesson-modal" role="dialog" aria-modal="true" aria-labelledby="replaced-title"><h2 id="replaced-title">' + (row ? 'Змінити ім’я' : 'Мене замінили') + '</h2><form id="replaced-form"><label>Хто замінив (ПІП), необов’язково<input name="otherTeacherName" maxlength="120" list="replaced-known-teachers" value="' + esc(lesson.otherTeacherName || '') + '"></label><datalist id="replaced-known-teachers">' + names.map((name) => '<option value="' + esc(name) + '"></option>').join('') + '</datalist><label>Примітка<textarea name="note" maxlength="300" rows="2">' + esc(noteValue) + '</textarea></label><p class="form-error" data-replaced-error hidden role="alert"></p><div class="lesson-modal-actions"><button type="button" class="secondary-button" data-modal-close>Скасувати</button><button class="primary-button">Зберегти</button></div></form></section></div>');
  const layer = app.querySelector('[data-replaced-modal]');
  layer.querySelector('[data-modal-close]').addEventListener('click', () => layer.remove());
  layer.addEventListener('click', (event) => { if (event.target === layer) layer.remove(); });
  layer.querySelector('#replaced-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const button = event.currentTarget.querySelector('button.primary-button');
    const error = layer.querySelector('[data-replaced-error]');
    button.disabled = true; error.hidden = true;
    try {
      await repo.setLessonReplaced(lesson.id || lesson.lessonId, values.otherTeacherName, values.note);
      layer.remove();
      if (row) { await loadReplacementRows(); render(); return; }
      s.replacementNotice = 'Урок позначено як замінений. Запис можна знайти у «Заміни» → «Мене замінювали».';
      try { await refreshLessonViews(); } catch { /* saved state remains */ }
      s.screen = 'lessons';
      s.nav = navigateTo(s.nav, 'lessons', { classId: s.journal.classId, subjectId: s.journal.subjectId, journalId: s.journal.id });
      render();
    } catch (err) {
      error.textContent = err.message || 'Не вдалося зберегти заміну.';
      error.hidden = false; button.disabled = false;
    }
  });
}

async function openReplacedNameEditor(row) {
  await openSetReplacedModal(row);
}

async function openAddSubstitution() {
  s.addSubstitutionReturnScreen = s.screen === 'journals' ? 'journals' : 'replacements';
  s.nav = navigateTo(s.nav, 'add-substitution');
  const today = localIsoDate();
  const names = await repo.getKnownTeacherNames();
  const classes = [...new Map(s.journals.map((journal) => [journal.classId, journal])).values()];
  const subjects = [...new Map(s.journals.map((journal) => [journal.subjectId, journal])).values()];
  const slots = await repo.getBellSlots(today);
  const slotOptions = (items, selected) => items.map((slot) => '<option value="' + slot.number + '" ' + (Number(selected) === Number(slot.number) ? 'selected' : '') + '>' + slot.number + ' урок' + (slot.startsAt && slot.endsAt ? ' · ' + slot.startsAt.slice(0, 5) + '–' + slot.endsAt.slice(0, 5) : '') + '</option>').join('');
  s.screen = 'add-substitution';
  app.innerHTML = header('Додати заміну') + '<main class="page-content"><div class="crumb">ЗАМІНИ <span>/</span> ДОДАТИ</div><div class="section-heading"><div><h1>Додати заміну</h1><p class="muted">Урок для класу та предмета колеги</p></div></div><form class="add-substitution-form" id="add-substitution-form"><label>Клас<select name="classId" required>' +
    classes.map((item) => '<option value="' + esc(item.classId) + '">' + esc(item.className) + '</option>').join('') +
    '</select></label><label>Предмет<select name="subjectId" required>' +
    subjects.map((item) => '<option value="' + esc(item.subjectId) + '">' + esc(item.subject) + '</option>').join('') +
    '</select></label><label>Дата<input type="date" name="date" required value="' + esc(today) + '"></label><label>За розкладом<select name="number" required>' + slotOptions(slots, 1) + '</select><small class="muted" data-substitution-bell-hint>' +
    (slots.some((slot) => slot.startsAt && slot.endsAt) ? '' : 'Для цієї дати розклад дзвінків не налаштований; доступні слоти 1–10.') +
    '</small></label><label>Тема<input name="topic" maxlength="300" required></label><label>За якого вчителя (ПІП)<input name="otherTeacherName" maxlength="120" list="substitution-known-teachers" required></label><datalist id="substitution-known-teachers">' +
    names.map((name) => '<option value="' + esc(name) + '"></option>').join('') +
    '</datalist><label>Примітка<textarea name="note" maxlength="300" rows="2"></textarea></label><p class="form-error" data-substitution-error hidden role="alert"></p><div class="lesson-modal-actions"><button type="button" class="secondary-button" data-action="cancel-add-substitution">Скасувати</button><button class="primary-button">Додати заміну</button></div></form></main>' + nav();
  const form = app.querySelector('#add-substitution-form');
  form.elements.date.addEventListener('change', async () => {
    const nextSlots = await repo.getBellSlots(form.elements.date.value);
    form.elements.number.innerHTML = slotOptions(nextSlots, form.elements.number.value);
    form.querySelector('[data-substitution-bell-hint]').textContent = nextSlots.some((slot) => slot.startsAt && slot.endsAt) ? '' : 'Для цієї дати розклад дзвінків не налаштований; доступні слоти 1–10.';
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    const button = form.querySelector('button.primary-button');
    const error = form.querySelector('[data-substitution-error]');
    button.disabled = true; error.hidden = true;
    try {
      await repo.addSubstitutionLesson(values);
      s.journals = await repo.getJournals();
      s.journal = s.journals.find((item) => item.classId === values.classId && item.subjectId === values.subjectId);
      if (!s.journal) throw new Error('Заміна збережена, але журнал не вдалося відкрити.');
      await loadLessonListData(s.journalContext.termId);
      s.focusDate = values.date;
      s.replacementNotice = 'Заміна додана. Вона відображається у журналі як урок без наскрізного номера.';
      s.nav = navigateTo(navigateBack(s.nav), 'lessons', { classId: s.journal.classId, subjectId: s.journal.subjectId, journalId: s.journal.id });
      s.screen = 'lessons'; render();
    } catch (err) {
      error.textContent = err.message || 'Не вдалося додати заміну.';
      error.hidden = false; button.disabled = false;
    }
  });
}

function renderLessonWindowPreservingDrafts() {
  renderPreservingLessonDrafts({
    captureDrafts: () => captureLessonDrafts(app),
    captureFocus: () => captureLessonFocus(document.activeElement),
    render,
    restoreDrafts: (drafts) => restoreLessonDrafts(app, drafts),
    restoreFocus: (focus) => restoreLessonFocus(app, focus)
  });
}

async function saveLessonWindowHomework(form) {
  const input = form.elements.homeworkText;
  const errorBox = form.querySelector('[data-lesson-homework-error]');
  const controls = form.querySelectorAll('button, textarea');
  if (!input || form.dataset.saving === 'true') return;
  const lessonId = s.lesson?.id;
  const homeworkText = input.value;
  if (!lessonId) return;
  form.dataset.saving = 'true';
  controls.forEach((control) => { control.disabled = true; });
  s.lessonHomeworkErrors[lessonId] = '';
  errorBox.hidden = true;
  try {
    const saved = await lessonWrites.track(repo.saveLessonHomework(lessonId, homeworkText));
    applySavedLessonHomework(s, lessonId, saved);
    if (s.screen === 'lesson' && s.lesson?.id === lessonId) renderLessonWindowPreservingDrafts();
  } catch (error) {
    if (setLessonHomeworkError(s, lessonId, error.message || 'Не вдалося зберегти домашнє завдання.')) renderLessonWindowPreservingDrafts();
  } finally {
    delete form.dataset.saving;
  }
}
function sequenceButtons(kind, neighbors) {
  return '<nav class="sequence-navigation" aria-label="' + (kind === 'lesson' ? 'Навігація уроками' : 'Навігація учнями') + '">' +
    [['previous','Попередній'],['next','Наступний']].map(([direction,label]) =>
      '<button type="button" class="secondary-button" data-sequence-kind="' + kind + '" data-sequence-direction="' + direction + '" ' +
      (neighbors[direction] == null ? 'disabled' : '') + '>' + label + (kind === 'lesson' ? ' урок' : ' учень') + '</button>').join('') + '</nav>';
}
function lessonNeighbors() {
  return sequenceNeighbors(orderedLessonIds(s.lessons), s.lesson?.id, s.sequenceLessonIndex ?? 0);
}
function studentNeighbors() {
  return sequenceNeighbors((s.windowData?.students ?? []).map(student => student.id), s.dialogStudentId, s.sequenceStudentIndex ?? 0);
}
function lessonWindowDirty() {
  return JSON.stringify(captureLessonDrafts(app)) !== lessonDraftBaseline ||
    (!s.dialogMode && (s.lessonStatusNote ?? '') !== (s.lesson?.note ?? ''));
}
async function moveInSequence(kind, direction) {
  const request = sequenceRequests.begin();
  const lessonId = s.lesson?.id, studentId = s.dialogStudentId, dialog = Boolean(s.dialogMode);
  const current = () => sequenceRequests.isCurrent(request) && s.screen === 'lesson' &&
    s.lesson?.id === lessonId && Boolean(s.dialogMode) === dialog && s.dialogStudentId === studentId;
  const allowed = await canMoveInSequence({
    waitForWrites: () => lessonWrites.whenIdle(), isCurrent: current, isDirty: lessonWindowDirty,
    confirm: () => window.confirm('Є незбережені зміни. Відкинути їх і перейти?')
  });
  if (!allowed) return;
  if (kind === 'student' && dialog) {
    const neighbors = studentNeighbors();
    if (!neighbors[direction]) return;
    s.sequenceStudentIndex = sequenceNeighbors(s.windowData.students.map(student => student.id), neighbors[direction]).index;
    s.dialogStudentId = neighbors[direction];
    render();
    app.querySelector('[data-dialog-close]')?.focus({ preventScroll: true });
    return;
  }
  if (kind !== 'lesson' || dialog) return;
  try {
    const lessons = await repo.getLessons(s.journal.id);
    if (!current()) return;
    const ids = orderedLessonIds(lessons);
    const neighbors = sequenceNeighbors(ids, lessonId, s.sequenceLessonIndex ?? lessonNeighbors().index);
    const target = neighbors[direction];
    if (!target) return;
    const data = await repo.getLessonWindow(target, s.journal.id);
    const slots = await repo.getBellSlots(data.lesson.date);
    if (!current()) return;
    s.lessons = lessons;
    s.lesson = { ...lessons.find(lesson => lesson.id === target), ...data.lesson };
    s.lesson.slot = slots.find(slot => slot.number === Number(s.lesson.number)) ?? null;
    s.windowData = data;
    s.sequenceLessonIndex = ids.indexOf(target);
    resetLessonManagementState(s, s.lesson);
    if (s.nav.current.screen === 'lesson') s.nav = { ...s.nav, current: {
      ...s.nav.current, params: { ...s.nav.current.params, lessonId: target }
    }};
    s.gridRestoreFocus = target;
    s.journalContext = rememberJournalTab(s.journalContext, 'grid', { lessonId: target });
    render();
    window.scrollTo(0, 0);
    app.querySelector('[data-sequence-kind="lesson"]:not([disabled])')?.focus({ preventScroll: true });
  } catch (error) { if (current()) window.alert(error.message || 'Не вдалося відкрити урок.'); }
}
function lessonWindow() {
  const d = s.windowData;
  const dialogMode = Boolean(s.dialogMode && s.dialogStudentId);
  const lessonStatus = s.lesson.status ?? d.lesson?.status ?? 'planned';
  const lessonKind = s.lesson.kind ?? d.lesson?.kind ?? 'regular';
  const continuousNumber = s.lesson.continuousNumber ?? d.lesson?.continuousNumber ?? null;
  const slotTime = s.lesson.slot?.startsAt && s.lesson.slot?.endsAt ? ' (' + s.lesson.slot.startsAt.slice(0,5) + '–' + s.lesson.slot.endsAt.slice(0,5) + ')' : '';
  const slotText = s.lesson.number + ' урок' + slotTime;
  const displayTopic = s.lesson.effectiveTopic || s.lesson.topic || '';
  const windowTitle = lessonKind === 'extra' ? 'Додатковий урок, без номера' : lessonKind === 'substitution' ? 'Заміна за ' + (s.lesson.otherTeacherName || 'іншого вчителя') + ', без номера' : 'Урок №' + (continuousNumber ?? '—') + ' · ' + slotText;
  const statusLabels = { planned: 'Запланований', held: 'Проведений', cancelled: 'Скасований', replaced: 'Замінений' };
  const statusActions = getLessonStatusActions(s.lesson);
  const lessonImpact = getLessonImpact(d, repo.mode);
  const boolSelect = (name, value, label) => `<label>${label}<select name="${name}"><option value="" ${value == null ? 'selected' : ''}>Не позначено</option><option value="true" ${value === true ? 'selected' : ''}>Так</option><option value="false" ${value === false ? 'selected' : ''}>Ні</option></select></label>`;
  const kindOptions = (kind) => ['current', 'independent', 'control', 'thematic', 'board'].map((value) => `<option value="${value}" ${kind === value ? 'selected' : ''}>${assessmentKindLabels[value]}</option>`).join('') + (kind && !assessmentKindLabels[kind] ? `<option value="${esc(kind)}" selected>Невідомий вид: ${esc(kind)}</option>` : '');
  const reasonLabels = { toilet: 'Туалет', phone: 'Телефон', other: 'Інше' };
  const exitRows = (exits) => (exits.length ? exits : ['']).map((exit) => {
    const reason = typeof exit === 'string' ? exit : exit.reason;
    return `<div class="exit-row"><select name="exits"><option value="" ${!reason ? 'selected' : ''}>Не позначено</option>${Object.entries(reasonLabels).map(([value, label]) => `<option value="${value}" ${reason === value ? 'selected' : ''}>${label}</option>`).join('')}</select><button type="button" class="text-button" data-remove-exit aria-label="Прибрати вихід">−</button></div>`;
  }).join('');
  const visibleStudents = dialogMode ? d.students.filter((student) => student.id === s.dialogStudentId) : d.students;
  const rows = visibleStudents.map((st, i) => {
    const r = st.record ?? {};
    const assessments = r.assessments ?? [];
    const selectedJournalMark = r.journalAssessmentId ?? assessments.find((assessment) => assessment.inJournal)?.id ?? null;
    const journalChoice = `<fieldset class="journal-mark-options"><legend>Оцінка в клітинці журналу</legend><div class="choice-list"><label class="check-label"><input type="radio" name="journalMark:${esc(st.id)}" value="" data-journal-mark data-student-id="${esc(st.id)}" data-previous-value="${esc(selectedJournalMark ?? '')}" ${selectedJournalMark ? '' : 'checked'}> Не обирати</label>${assessments.map((assessment) => `<label class="check-label"><input type="radio" name="journalMark:${esc(st.id)}" value="${esc(assessment.id)}" data-journal-mark data-student-id="${esc(st.id)}" data-previous-value="${esc(selectedJournalMark ?? '')}" ${selectedJournalMark === assessment.id ? 'checked' : ''}> ${Number(assessment.value)} · ${esc(assessmentKindLabels[assessment.kind] ?? assessment.kind)}</label>`).join('')}</div></fieldset><p class="form-error" data-journal-mark-error hidden role="alert"></p>`;
    return `<article class="student-editor" data-student-card="${esc(st.id)}"><div class="student-name-line"><span class="student-number">${String(i + 1).padStart(2, '0')}</span><strong>${esc(st.fullName)}</strong>${r.isAbsent ? '<span class="absence-pill">н</span>' : ''}</div><form class="record-form" data-record-form data-form-key="record:${esc(st.id)}" data-student-id="${esc(st.id)}"><label class="check-label"><input type="checkbox" name="isAbsent" ${r.isAbsent ? 'checked' : ''}> Відсутній («н»)</label><div class="record-fields"><label>Домашнє завдання<select name="homework"><option value="" ${!r.homework ? 'selected' : ''}>Не позначено</option><option value="done" ${r.homework === 'done' ? 'selected' : ''}>Виконано</option><option value="partial" ${r.homework === 'partial' ? 'selected' : ''}>Частково</option><option value="not_done" ${r.homework === 'not_done' ? 'selected' : ''}>Не виконано</option></select></label>${boolSelect('hasNotebook', r.hasNotebook, 'Зошит')}${boolSelect('hasTextbook', r.hasTextbook, 'Підручник')}${boolSelect('notTakingNotes', r.notTakingNotes, 'Ведення записів')}<label class="check-label"><input type="checkbox" name="boardRefused" ${r.boardRefused ? 'checked' : ''}> Відмова біля дошки</label><label>Запізнення, хв<input type="number" name="lateMinutes" min="1" max="90" value="${r.lateMinutes ?? ''}"></label></div><fieldset><legend>Поведінка</legend><div class="choice-list">${d.behaviorMarks.map((mark) => `<label class="check-label"><input type="checkbox" name="behavior" value="${esc(mark.id)}" ${(r.behavior ?? []).includes(mark.id) ? 'checked' : ''}> ${esc(mark.label)}</label>`).join('')}</div></fieldset><fieldset><legend>Виходи з уроку</legend><div class="exit-list" data-exit-list>${exitRows(r.exits ?? [])}</div><button type="button" class="secondary-button add-exit-button" data-add-exit>Додати вихід</button></fieldset><p class="form-error" data-error hidden role="alert"></p><button class="primary-button">Зберегти позначки</button></form><section class="assessment-editor"><h3>Оцінки</h3>${journalChoice}${assessments.map((a) => `<form class="assessment-row" data-assessment-form data-form-key="assessment:${esc(st.id)}:${esc(a.id)}" data-assessment-id="${esc(a.id)}" data-student-id="${esc(st.id)}"><input type="number" name="value" min="1" max="12" required value="${Number(a.value)}" aria-label="Оцінка"><select name="kind" aria-label="Вид оцінки">${kindOptions(a.kind)}</select><button class="secondary-button">Зберегти</button><button type="button" class="text-button" data-delete-assessment="${esc(a.id)}" data-student-id="${esc(st.id)}">Видалити</button></form>`).join('')}<form class="assessment-row" data-new-assessment data-form-key="new-assessment:${esc(st.id)}" data-student-id="${esc(st.id)}"><input type="number" name="value" min="1" max="12" required placeholder="1–12" aria-label="Нова оцінка"><select name="kind" aria-label="Вид оцінки">${kindOptions('current')}</select><button class="secondary-button">Додати оцінку</button></form><p class="form-error" data-assessment-error hidden role="alert"></p></section></article>`;
  }).join('');
  const restoreAction = s.lessonRestoreAllowed ? '<button type="button" class="secondary-button" data-restore-lesson>Повернути в заплановані</button>' : '';
  const pageMarkup = `${header('Вікно уроку', 'lessons')}<main class="page-content"><div class="crumb">${esc(s.journal.subject.toUpperCase())} <span>/</span> ${esc(s.journal.className)} <span>/</span> ${date(s.lesson.date).toUpperCase()}</div><section class="lesson-title-block"><div><p class="eyebrow">${esc(s.journal.subject)} · ${esc(s.journal.className)}</p><h1>${esc(windowTitle)}</h1><p class="muted">${esc(slotText)}</p><p class="muted">${esc(displayTopic)}</p><span class="lesson-status-badge status-${esc(lessonStatus)}">${esc(statusLabels[lessonStatus] ?? lessonStatus)}</span></div><div class="lesson-window-actions"><button class="secondary-button" data-action="journal">Журнал</button>${restoreAction}</div></section>${sequenceButtons('lesson', lessonNeighbors())}<section class="lesson-management" data-lesson-management><h2>Статус уроку</h2><p class="lesson-management-current">Поточний статус: <strong>${esc(statusLabels[lessonStatus] ?? lessonStatus)}</strong></p><label>Примітка до зміни статусу<textarea name="lesson-note" maxlength="300" rows="2">${esc(s.lessonStatusNote ?? s.lesson.note ?? '')}</textarea></label><div class="lesson-management-actions">${statusActions.map((action) => `<button type="button" class="secondary-button" data-lesson-status-action="${action.status}">${action.label}</button>`).join('')}</div>${s.lessonStatusConfirm ? `<div class="lesson-status-confirm" role="alert"><p>Є ${lessonImpact.recordCount} учнівських записів і ${lessonImpact.assessmentCount} оцінок. Вони залишаться, але урок не буде врахований у наскрізній нумерації.</p><div class="lesson-management-actions"><button type="button" class="danger-button" data-confirm-lesson-status>Підтвердити зміну</button><button type="button" class="secondary-button" data-cancel-lesson-status>Не змінювати</button></div></div>` : ''}<label>Тип уроку<select data-lesson-work-type>${getLessonWorkTypePresentation(s.lesson).options.map((option) => `<option value="${option.value ?? ''}" ${option.selected ? 'selected' : ''}>${option.label}</option>`).join('')}</select></label><p class="muted">${esc(getLessonWorkTypePresentation(s.lesson).hint)}</p><p class="form-error" data-lesson-management-error role="alert" ${s.lessonManagementError ? '' : 'hidden'}>${esc(s.lessonManagementError)}</p></section>${!dialogMode ? '<form class="lesson-homework" data-lesson-homework-form data-form-key="lesson-homework"><label for="lesson-homework-text">Домашнє завдання</label><textarea id="lesson-homework-text" name="homeworkText" maxlength="500" rows="3">' + esc(d.lesson?.homeworkText ?? s.lesson.homeworkText ?? '') + '</textarea><p class="form-error" data-lesson-homework-error role="alert" ' + (s.lessonHomeworkErrors[s.lesson.id] ? '' : 'hidden') + '>' + esc(s.lessonHomeworkErrors[s.lesson.id] ?? '') + '</p><div class="lesson-homework-actions"><button type="submit" class="primary-button">Зберегти</button></div></form>' : ''}<div class="window-stats"><div><strong>${d.students.length}</strong><span>учнів у класі</span></div><div><strong>${d.students.filter((x) => x.record?.isAbsent).length}</strong><span>відсутні</span></div><div><strong>${d.students.filter((x) => x.record).length}</strong><span>заповнено</span></div></div><div class="section-heading"><div><h2>Учні та характеристики</h2><p class="muted">Позначки за цей урок</p></div><span class="readonly-tag">${repo.mode === 'mock' ? 'DEMO' : 'SUPABASE'}</span></div><section class="student-list">${rows}</section></main>${nav()}`;
  const dialogStudent = visibleStudents[0];
  const dialogMarkup = '<div class="student-dialog-backdrop" data-dialog-backdrop><section class="student-dialog" role="dialog" aria-modal="true" aria-labelledby="student-dialog-title" tabindex="-1"><header class="student-dialog-header"><div><h2 id="student-dialog-title">' + esc(dialogStudent?.fullName ?? '') + '</h2><p>' + date(s.lesson.date) + ' · урок ' + s.lesson.number + ' · ' + esc(displayTopic) + '</p></div><button type="button" class="icon-button" data-dialog-close aria-label="Закрити діалог">×</button></header>' + sequenceButtons('student', studentNeighbors()) + '<div class="student-dialog-body"><section class="student-list">' + rows + '</section></div></section></div>';
  app.innerHTML = dialogMode ? dialogMarkup : pageMarkup;
  lessonDraftBaseline = JSON.stringify(captureLessonDrafts(app));
  app.querySelectorAll('[data-sequence-kind]').forEach(button => button.addEventListener('click', () =>
    moveInSequence(button.dataset.sequenceKind, button.dataset.sequenceDirection)));
  if (!dialogMode) {
    app.querySelectorAll('[data-lesson-status-action]').forEach((button) => button.addEventListener('click', () => {
      saveLessonStatus(button.dataset.lessonStatusAction);
    }));
    app.querySelector('[data-restore-lesson]')?.addEventListener('click', restoreLessonFromWindow);
    app.querySelector('[data-confirm-lesson-status]')?.addEventListener('click', () => {
      saveLessonStatus(s.lessonStatusConfirm, true);
    });
    app.querySelector('[data-cancel-lesson-status]')?.addEventListener('click', () => {
      s.lessonStatusConfirm = null;
      s.lessonManagementError = '';
      renderLessonWindowPreservingDrafts();
    });
    app.querySelector('[name="lesson-note"]')?.addEventListener('input', (event) => {
      s.lessonStatusNote = event.currentTarget.value;
    });
    app.querySelector('[data-lesson-work-type]')?.addEventListener('change', (event) => {
      const value = event.currentTarget.value || null;
      saveLessonMutation(() => repo.setLessonWorkType(s.lesson.id, value));
    });
    const homeworkForm = app.querySelector('[data-lesson-homework-form]');
    const homeworkInput = homeworkForm?.elements.homeworkText;
    homeworkInput?.addEventListener('focus', () => {
      applyLessonHomeworkTemplate(homeworkInput);
    });
    homeworkForm?.addEventListener('submit', (event) => {
      event.preventDefault();
      void saveLessonWindowHomework(homeworkForm);
    });
  }
  if (dialogMode) {
    app.querySelector('[data-dialog-close]')?.addEventListener('click', closeStudentDialog);
    app.querySelector('[data-dialog-backdrop]')?.addEventListener('click', (event) => { if (event.target === event.currentTarget) closeStudentDialog(); });
  }

  const refresh = async (skipKey) => {
    const lessonId = s.lesson.id;
    const drafts = captureLessonDrafts(app);
    const scrollY = window.scrollY;
    const dialogBody = app.querySelector('.student-dialog-body');
    const dialogScrollTop = dialogBody?.scrollTop ?? 0;
    const active = document.activeElement;
    const activeForm = active?.closest?.('form[data-form-key]');
    const focus = activeForm ? {
      formKey: activeForm.dataset.formKey,
      name: active.name || '',
      nameIndex: active.name ? [...activeForm.elements].filter((item) => item.name === active.name).indexOf(active) : -1,
      tag: active.tagName?.toLowerCase(),
      tagIndex: [...activeForm.querySelectorAll(active.tagName?.toLowerCase() || 'button')].indexOf(active)
    } : null;
    const anchor = dialogMode ? null : [...app.querySelectorAll('[data-student-card]')].find((card) => card.getBoundingClientRect().bottom > 0);
    const anchorId = anchor?.dataset.studentCard;
    const anchorTop = anchor?.getBoundingClientRect().top;
    const data = await repo.getLessonWindow(lessonId, s.journal.id);
    if (s.screen !== 'lesson' || s.lesson?.id !== lessonId) return;
    s.windowData = data;
    s.lesson = { ...s.lesson, ...s.windowData.lesson };
    if (dialogMode) syncGridCellFromWindowData(s.lesson.id, s.dialogStudentId);
    render();
    restoreLessonDrafts(app, drafts, skipKey);
    if (dialogMode) {
      const nextDialogBody = app.querySelector('.student-dialog-body');
      if (nextDialogBody) nextDialogBody.scrollTop = dialogScrollTop;
      let nextFocus = null;
      if (focus) {
        const nextForm = [...app.querySelectorAll('form[data-form-key]')].find((item) => item.dataset.formKey === focus.formKey);
        if (nextForm && focus.name) nextFocus = [...nextForm.elements].filter((item) => item.name === focus.name)[focus.nameIndex];
        else if (nextForm && focus.tag) nextFocus = nextForm.querySelectorAll(focus.tag)[focus.tagIndex];
      }
      (nextFocus ?? app.querySelector('[data-dialog-close]') ?? app.querySelector('[role="dialog"]'))?.focus?.({ preventScroll: true });
      return;
    }
    if (anchorId) {
      const nextAnchor = [...app.querySelectorAll('[data-student-card]')].find((card) => card.dataset.studentCard === anchorId);
      const nextTop = nextAnchor?.getBoundingClientRect().top;
      window.scrollTo(0, scrollY + (Number.isFinite(nextTop) && Number.isFinite(anchorTop) ? nextTop - anchorTop : 0));
    } else window.scrollTo(0, scrollY);
  };
  const runWriteAndRefresh = async (form, errorBox, save, skipKey = form.dataset.formKey) => {
    const outcome = await saveOnceWithRefresh(form._saveState ??= {}, {
      save,
      refresh: () => refresh(skipKey),
      setBusy: (busy) => form.querySelectorAll('button, input, select').forEach((control) => { control.disabled = busy; }),
      onRefreshError: () => {
        errorBox.textContent = 'Збережено, але не вдалося оновити екран.';
        errorBox.hidden = false;
      }
    });
    if (outcome.status === 'save-failed') {
      errorBox.textContent = outcome.error?.message || 'Не вдалося зберегти зміни.';
      errorBox.hidden = false;
    } else if (outcome.status === 'saved-refresh-failed') {
      const submit = form.querySelector('button[type="submit"], button:not([type])');
      if (submit) { submit.disabled = true; submit.textContent = 'Збережено'; }
    }
    return outcome;
  };
  app.querySelectorAll('[data-record-form]').forEach((form) => {
    form.querySelector('[data-add-exit]').addEventListener('click', () => {
      const row = document.createElement('div');
      row.className = 'exit-row';
      row.innerHTML = `<select name="exits"><option value="" selected>Не позначено</option><option value="toilet">Туалет</option><option value="phone">Телефон</option><option value="other">Інше</option></select><button type="button" class="text-button" data-remove-exit aria-label="Прибрати вихід">−</button>`;
      form.querySelector('[data-exit-list]').append(row);
    });
    form.querySelector('[data-exit-list]').addEventListener('click', (event) => {
      if (event.target.closest('[data-remove-exit]')) event.target.closest('.exit-row')?.remove();
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const data = new FormData(form);
      const getBool = (name) => data.get(name) === '' ? null : data.get(name) === 'true';
      const student = d.students.find((item) => item.id === form.dataset.studentId);
      const values = {
        isAbsent: data.has('isAbsent'), homework: data.get('homework') || null,
        hasNotebook: getBool('hasNotebook'), hasTextbook: getBool('hasTextbook'),
        notTakingNotes: getBool('notTakingNotes'), boardRefused: data.has('boardRefused'),
        lateMinutes: data.get('lateMinutes') || null, behavior: data.getAll('behavior'),
        exits: data.getAll('exits').filter(Boolean), assessments: student.record?.assessments ?? []
      };
      const errorBox = form.querySelector('[data-error]');
      errorBox.hidden = true;
      await runWriteAndRefresh(form, errorBox, async () => {
        await repo.saveLessonRecord(s.lesson.id, student.id, values, d.behaviorMarks);
        updateWindowStudentRecord(student.id, (record) => Object.assign(record, values));
      });
    });
  });
  app.querySelectorAll('[data-assessment-form], [data-new-assessment]').forEach((form) => form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const student = d.students.find((item) => item.id === form.dataset.studentId);
    const existing = form.dataset.assessmentId;
    const errorBox = form.closest('.assessment-editor').querySelector('[data-assessment-error]');
    errorBox.hidden = true;
    const values = {
      lessonId: s.lesson.id, studentId: student.id, value: data.get('value'), kind: data.get('kind'),
      boardRefused: Boolean(student.record?.boardRefused), isAbsent: Boolean(student.record?.isAbsent)
    };
    const outcome = await runWriteAndRefresh(form, errorBox, async () => {
      if (existing) {
        await repo.updateAssessment({ ...values, assessmentId: existing });
        updateWindowStudentRecord(student.id, (record) => {
          const item = (record.assessments ?? []).find((assessment) => assessment.id === existing);
          if (item) { item.value = Number(values.value); item.kind = values.kind; }
        });
      } else {
        const created = await repo.createAssessment(values);
        updateWindowStudentRecord(student.id, (record) => { (record.assessments ??= []).push(created); });
        return created;
      }
    });
    if (outcome.status === 'already-saved') return;
  }));
  app.querySelectorAll('[data-delete-assessment]').forEach((button) => button.addEventListener('click', async () => {
    if (!confirm('Видалити цю оцінку?')) return;
    const errorBox = button.closest('.assessment-editor').querySelector('[data-assessment-error]');
    errorBox.hidden = true;
    const studentId = button.dataset.studentId;
    const outcome = await saveOnceWithRefresh(button._saveState ??= {}, {
      save: async () => {
        await repo.deleteAssessment({ lessonId: s.lesson.id, studentId, assessmentId: button.dataset.deleteAssessment });
        updateWindowStudentRecord(studentId, (record) => {
          record.assessments = (record.assessments ?? []).filter((item) => item.id !== button.dataset.deleteAssessment);
        });
      },
      refresh: () => refresh(`assessment:${studentId}:${button.dataset.deleteAssessment}`),
      setBusy: (busy) => { button.disabled = busy; },
      onRefreshError: () => { errorBox.textContent = 'Збережено, але не вдалося оновити екран.'; errorBox.hidden = false; }
    });
    if (outcome.status === 'save-failed') { errorBox.textContent = outcome.error?.message || 'Не вдалося видалити оцінку.'; errorBox.hidden = false; }
    if (outcome.status === 'saved-refresh-failed') { button.disabled = true; button.textContent = 'Видалено'; }
  }));

  app.querySelectorAll('[data-journal-mark]').forEach((input) => input.addEventListener('change', async () => {
    const studentId = input.dataset.studentId;
    const editor = input.closest('.assessment-editor');
    const errorBox = editor.querySelector('[data-journal-mark-error]');
    const radios = [...editor.querySelectorAll('[data-journal-mark]')];
    const previousValue = input.dataset.previousValue ?? '';
    const nextValue = input.value;
    errorBox.hidden = true;
    await runJournalMarkChange({
      previousValue,
      nextValue,
      persist: async (value) => {
        if (value) await repo.setJournalMark(value);
        else await repo.clearJournalMark(s.lesson.id, studentId);
      },
      setSelection: (value) => radios.forEach((radio) => { radio.checked = radio.value === value; }),
      setBusy: (busy) => editor.querySelectorAll('button, input, select').forEach((control) => { control.disabled = busy; }),
      onError: (error) => { errorBox.textContent = error.message; errorBox.hidden = false; },
      afterSave: async () => {
        updateWindowStudentRecord(studentId, (record) => {
          record.journalAssessmentId = nextValue || null;
          for (const assessment of record.assessments ?? []) assessment.inJournal = Boolean(nextValue) && assessment.id === nextValue;
        });
        radios.forEach((radio) => { radio.dataset.previousValue = nextValue; });
        try {
          await refresh(`journal-mark:${studentId}`);
        } catch {
          errorBox.textContent = 'Збережено, але не вдалося оновити екран.';
          errorBox.hidden = false;
        }
      }
    });
  }));
}
function render() {
  if (!s.user) return signIn();
  ensureSetupStatus();
  if (s.screen === 'home') return home();
  if (s.screen === 'week') return weekSchedule();
  if (s.screen === 'journal-week') return journalWeek();
  if (s.screen === 'journals') return journals();
  if (s.screen === 'settings') {
    app.innerHTML = header('Налаштування') + renderSettingsContent(setupMissingCount()) + nav();
    bindSettingsLinks(app, openSettingsLink);
    return;
  }
  if (s.screen === 'topic-picker') {
    app.innerHTML = header('Теми уроків') + renderTopicJournalPicker(s.journals) + nav();
    app.querySelectorAll('[data-topic-journal]').forEach((button) => button.addEventListener('click', () => {
      s.journal = s.journals.find((journal) => journal.id === button.dataset.topicJournal);
      if (s.journal) void openLessonPlanEditor();
    }));
    return;
  }
  if (s.screen === 'setup-wizard') {
    const focusStep = wizardReturnStep;
    wizardReturnStep = null;
    return renderSetupWizard({ app, repo, termId: wizardTermId, journalId: wizardJournalId, today: localIsoDate(), focusStep,
      onBack: () => { s.nav = navigateBack(s.nav); s.screen = s.nav.current.screen; render(); }, onOpen: openWizardStep });
  }
  if (s.screen === 'classes-setup') return classSetup();
  if (s.screen === 'journals-setup') return journalsSetup();
  if (s.screen === 'academic-settings') {
    const section = s.setupSection; s.setupSection = null;
    return renderAcademicSettings({ app, repo, initialTermId: s.nav.history.at(-1)?.screen === 'setup-wizard' ? wizardTermId : null, onBack: returnFromSetupScreen })
      .then(() => { if (section && s.screen === 'academic-settings') { const heading = app.querySelector('#' + section); heading?.setAttribute('tabindex', '-1'); heading?.focus(); } });
  }
  if (s.screen === 'weekly-settings') return renderWeeklyScheduleSettings({ app, repo, initialTermId: s.nav.history.at(-1)?.screen === 'setup-wizard' ? wizardTermId : null, onBack: returnFromSetupScreen });
  if (s.screen === 'subjects') return subjects();
  if (s.screen === 'lessons') return lessonDates();
  if (s.screen === 'grid') return journalGrid();
  if (s.screen === 'planned-lessons') return plannedLessons();
  if (s.screen === 'plan-editor') return planEditor();
  if (s.screen === 'lesson') return lessonWindow();
  if (s.screen === 'replacements') return renderReplacements();
}

window.addEventListener('beforeunload', (event) => {
  if (quickQueue.pending || quickBinding?.hasDraft) { event.preventDefault(); event.returnValue = ''; }
  if (s.screen === 'plan-editor' && planEditorDirty()) { event.preventDefault(); event.returnValue = ''; }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && (s.lessonMenu || s.dialogMode || app.querySelector('[data-lesson-modal]') || app.querySelector('[data-add-lesson-modal]'))) {
    event.preventDefault();
    if (s.lessonMenu && shouldCloseLessonMenu({ key: event.key, clickedInside: true })) closeLessonMenu(true);
    const modal = app.querySelector('[data-lesson-modal]') || app.querySelector('[data-add-lesson-modal]');
    if (modal) modal.remove();
    if (s.dialogMode) closeStudentDialog();
    return;
  }
  if (!s.dialogMode) return;
  if (event.key !== 'Tab') return;
  const dialog = app.querySelector('[role="dialog"]');
  const focusable = [...(dialog?.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])') ?? [])].filter((item) => !item.hidden);
  if (!focusable.length) return;
  const first = focusable[0], last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
});

document.addEventListener('click', (event) => {
  if (!s.lessonMenu) return;
  const clickedInside = Boolean(event.target.closest('.lesson-context-menu, [data-lesson-menu]'));
  if (shouldCloseLessonMenu({ clickedInside })) closeLessonMenu();
});

document.addEventListener('change', async (event) => {
  const select = event.target.closest?.('[data-journal-term]');
  if (!select || !s.journal) return;
  if (s.screen === 'planned-lessons') {
    applySequenceTermSelection(s, select.value);
    render();
    return;
  }
  const termId = select.value;
  const term = (s.journalTerms ?? []).find((item) => item.id === termId);
  if (!term) return;
  if (s.screen === 'plan-editor' && planEditorDirty() &&
      !window.confirm('Є незбережені зміни. Відкинути їх і перейти до іншого семестру?')) {
    select.value = s.journalContext.termId;
    return;
  }
  if (s.screen === 'lessons') {
    await loadLessonListData(termId);
    render();
    return;
  }
  if (s.screen === 'grid') {
    const scroll = app.querySelector('.journal-grid-scroll');
    try {
      const allowed = await waitForQuickJournalBeforeTermSwitch({
        select, scroll, queue: quickQueue, binding: quickBinding, currentTermId: s.journalContext.termId
      });
      if (!allowed) return;
      const ok = await loadJournalGrid(term.startsOn, s.gridFocusLessonId, termId);
      if (ok) { s.gridAutoPosition = true; render(); }
      else { select.disabled = false; if (scroll) scroll.inert = false; }
    } catch (error) {
      render();
      app.querySelector('[data-journal-term]')?.focus();
      alert(error.message || 'Не вдалося завантажити семестр.');
    }
    return;
  }
  s.journalContext.termId = termId;
  if (s.screen === 'plan-editor') {
    s.planEditorItems = s.planEditorAllItems.filter((item) => item.termId === termId).map((item) => ({ ...item }));
    s.planEditorOriginal = JSON.stringify(s.planEditorItems);
    s.planEditorError = ''; s.planEditorNotice = ''; s.planEditorPastePreview = null; s.planEditorPasteText = '';
  }
  render();
});

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-action]');
  if (!b) return;
  if (s.screen === 'lesson') sequenceRequests.invalidate();
  if (['home', 'week', 'journals', 'lesson-plan', 'replacements', 'back'].includes(b.dataset.action)
    && !canLeaveSettingsDraft()) return;
  if (!confirmPlanEditorNavigation({
    screen: s.screen,
    action: b.dataset.action,
    dirty: s.screen === 'plan-editor' && planEditorDirty(),
    confirm: () => window.confirm('Є незбережені зміни в плані уроків. Вийти без збереження?')
  })) return;
  if (b.dataset.action === 'settings') {
    const draft = activeSettingsDraft();
    if (draft.busy) { window.alert('Дочекайтеся завершення операції.'); return; }
    const specialized = ['academic-settings', 'weekly-settings'].includes(s.screen);
    activateSettingsGear({
      current: s.screen,
      dirty: specialized ? draft.dirty : hasUnsavedSettingsWork({ planDirty: s.screen === 'plan-editor' && planEditorDirty(),
        quickPending: quickQueue.pending, quickDraft: quickBinding?.hasDraft,
        controls: app.querySelectorAll('form input, form textarea, form select') }),
      confirm: () => window.confirm('Є незбережені зміни. Перейти до налаштувань?'),
      finishDraft: quickBinding?.hasDraft ? () => quickBinding.finish() : null,
      navigate: (screen) => { s.nav = navigateTo(s.nav, screen); s.screen = screen; render(); }
    });
    return;
  }
  if (b.dataset.action === 'settings-topics') {
    s.nav = navigateTo(s.nav, 'topic-picker'); s.screen = 'topic-picker'; render(); return;
  }
  if (b.dataset.action === 'theme-cycle') {
    const theme = globalThis.SchoolJournalTheme.cycle();
    const labels = { light: 'світла', dark: 'темна', color: 'кольорова' };
    b.setAttribute('aria-label', `Змінити тему: ${labels[theme]}`);
    b.title = `Тема: ${labels[theme]}`;
    return;
  }
  if (b.dataset.action === 'sign-out') {
    await signOutFromSettings(); return;
  }
  if (b.dataset.action === 'setup-wizard') { openSetupWizard(); return; }
  if (b.dataset.action === 'setup-retry') { homeSetupStatus = null; render(); return; }
  if (b.dataset.action === 'home-day-shift') {
    s.homeDate = shiftIsoDate(s.homeDate || localIsoDate(), Number(b.dataset.offset));
    s.homeScheduleRows = []; s.homeScheduleDate = null; s.homeScheduleLoadingDate = null; s.homeScheduleError = ''; render();
  }
  if (b.dataset.action === 'home-today' || b.dataset.action === 'home-reload') {
    if (b.dataset.action === 'home-today') s.homeDate = localIsoDate();
    s.homeScheduleRows = []; s.homeScheduleDate = null; s.homeScheduleLoadingDate = null; s.homeScheduleError = ''; render();
  }
  if (b.dataset.action === 'week') {
    s.weekStart = weekStartIso(localIsoDate()); s.weekRows = []; s.weekLoadedStart = null; s.weekLoadingStart = null; s.weekError = ''; s.weekMobileDay = weekDayIndex(localIsoDate(), s.weekStart);
    s.nav = navigateTo(s.nav, 'week'); s.screen = 'week'; render();
  }
  if (b.dataset.action === 'week-shift') {
    s.weekStart = shiftIsoWeek(s.weekStart, Number(b.dataset.offset)); s.weekRows = []; s.weekLoadedStart = null; s.weekLoadingStart = null; s.weekError = ''; s.weekMobileDay = 0; render();
  }
  if (b.dataset.action === 'week-current' || b.dataset.action === 'week-reload') {
    if (b.dataset.action === 'week-current') { s.weekStart = weekStartIso(localIsoDate()); s.weekMobileDay = weekDayIndex(localIsoDate(), s.weekStart); }
    s.weekRows = []; s.weekLoadedStart = null; s.weekLoadingStart = null; s.weekError = ''; render();
  }
  if (b.dataset.action === 'week-day') {
    s.weekMobileDay = Number(b.dataset.dayIndex);
    app.querySelectorAll('.week-grid [data-week-day-index]').forEach((el) => el.classList.toggle('is-mobile-hidden', Number(el.dataset.weekDayIndex) !== s.weekMobileDay));
    app.querySelectorAll('[data-action="week-day"]').forEach((el, i) => el.setAttribute('aria-pressed', String(i === s.weekMobileDay)));
  }
  if (b.dataset.action === 'classes-setup') { s.nav = navigateTo(s.nav, 'classes-setup'); s.screen = 'classes-setup'; s.setupCreatingClass = false; s.setupNotice = ''; s.setupImportRows = []; s.setupImportText = ''; loadSetupClasses().then(classSetup).catch((error) => { s.setupNotice = error.message; classSetup(); }); }
  if (b.dataset.action === 'journals-setup') { s.nav = navigateTo(s.nav, 'journals-setup'); s.screen = 'journals-setup'; s.setupNotice = ''; journalsSetup(); }
  if (b.dataset.action === 'class-new') { s.setupClassId = ''; s.setupCreatingClass = true; s.setupImportRows = []; s.setupImportText = ''; loadSetupClasses().then(classSetup); }
  if (b.dataset.action === 'student-import-preview') { s.setupImportText = app.querySelector('#student-import')?.value ?? s.setupImportText; s.setupImportRows = parseStudentImport(s.setupImportText, s.setupStudents.map((row) => row.fullName)); classSetup(); }
  if (b.dataset.action === 'student-import-save') { const names = s.setupImportRows.filter((row) => row.status === 'valid').map((row) => row.name); if (s.setupBusy || !names.length) return; if (!window.confirm(`Додати ${names.length} учнів до класу?`)) return; s.setupBusy = true; b.disabled = true; try { await repo.createStudents(s.setupClassId, names); s.setupNotice = 'Список учнів додано.'; s.setupImportRows = []; s.setupImportText = ''; await loadSetupClasses(); s.setupBusy = false; classSetup(); } catch (error) { s.setupBusy = false; s.setupNotice = error.message; classSetup(); } }
  if (b.dataset.action === 'academic-settings') {
    s.nav = navigateTo(s.nav, 'academic-settings');
    s.screen = 'academic-settings';
    render();
  }
  if (b.dataset.action === 'weekly-settings') {
    s.nav = navigateTo(s.nav, 'weekly-settings');
    s.screen = 'weekly-settings';
    render();
  }
  if (b.dataset.action === 'journals') {
    s.nav = navigateTo(s.nav, 'journals');
    s.screen = 'journals';
    render();
  }
  if (b.dataset.action === 'home') {
    homeSetupStatus = null;
    invalidateScheduleCache(s);
    s.nav = createNavigationState('home');
    s.screen = 'home';
    render();
  }
  if (b.dataset.action === 'back') {
    if (s.screen === 'lesson' && s.nav.history.at(-1)?.screen === 'grid' && s.lesson) {
      const term = selectJournalTerm(s.gridTerms, s.journal.schoolYear, s.lesson.date);
      if (term) s.journalContext.termId = term.id;
      s.gridReturnLessonId = s.lesson.id;
      s.gridFocusLessonId = s.lesson.id;
    }
    s.nav = navigateBack(s.nav);
    s.screen = s.nav.current.screen;
    if (s.screen === 'grid') { void refreshJournalGridOnReturn(); restoreJournalTab('grid'); return; }
    if (s.screen === 'journal-week') { await loadJournalWeek(); restoreJournalTab('journal-week'); return; }
    if (JOURNAL_TABS.includes(s.screen)) restoreJournalTab(s.screen);
    if (s.screen === 'home' || s.screen === 'setup-wizard') homeSetupStatus = null;
    if (s.screen === 'home' || s.screen === 'week') invalidateScheduleCache(s);
    if (s.screen === 'lessons') {
      const item = s.nav.current.params;
      s.journal = s.journals.find((journal) => journal.id === item.journalId) ?? s.journal;
      await loadLessonListData(s.journalContext.termId);
    }
    render();
  }
  if (b.dataset.action === 'journal-tab') {
    await switchJournalTab(b.dataset.tab); return;
  }
  if (b.dataset.action === 'journal-week-shift') {
    s.journalContext.weekStart = shiftIsoWeek(s.journalContext.weekStart || localIsoDate(), Number(b.dataset.offset));
    await loadJournalWeek(); return;
  }
  if (b.dataset.action === 'grid-reload') { void refreshJournalGridOnReturn(); return; }
  if (b.dataset.action === 'lessons') {
    if (s.screen === 'grid') {
      const scroll = app.querySelector('.journal-grid-scroll');
      s.gridScrollLeft = scroll?.scrollLeft ?? 0;
      s.gridScrollTop = scroll?.scrollTop ?? 0;
      s.gridRestoreScroll = true;
      s.gridRestoreFocus = null;
    }
    await openLessonList();
    return;
  }
  if (b.dataset.action === 'journal') openJournalGrid(s.lesson?.date?.slice(0, 7) ?? null, s.lesson?.id ?? null, true);
  if (b.dataset.action === 'grid') openJournalGrid();
  if (b.dataset.action === 'lesson-plan') {
    if (s.journal) openLessonPlanEditor();
    else { window.alert('Спершу оберіть журнал у розділі «Журнали».'); s.nav = navigateTo(s.nav, 'journals'); s.screen = 'journals'; render(); }
  }
  if (b.dataset.action === 'plan-add') { s.planEditorItems.push({ id: null, topic: '', workType: null, inUse: false }); s.planEditorPastePreview = null; render(); app.querySelector('[data-plan-topic="' + (s.planEditorItems.length - 1) + '"]')?.focus(); }
  if (b.dataset.action === 'plan-delete') { const index = Number(b.dataset.index); if (!s.planEditorItems[index]?.inUse) { s.planEditorItems.splice(index, 1); render(); } }
  if (b.dataset.action === 'plan-move') { const index = Number(b.dataset.index), next = index + Number(b.dataset.offset); if (next >= 0 && next < s.planEditorItems.length) { [s.planEditorItems[index], s.planEditorItems[next]] = [s.planEditorItems[next], s.planEditorItems[index]]; render(); app.querySelector('[data-plan-topic="' + next + '"]')?.focus(); } }
  if (b.dataset.action === 'plan-paste-preview') { s.planEditorPastePreview = parseLessonPlanPaste(s.planEditorPasteText); render(); }
  if (b.dataset.action === 'plan-paste-append') { const topics = s.planEditorPastePreview ?? []; s.planEditorItems.push(...topics.map((topic) => ({ id: null, topic, workType: null, inUse: false }))); s.planEditorPasteText = ''; s.planEditorPastePreview = null; render(); }
  if (b.dataset.action === 'plan-save') savePlanEditor();
  if (b.dataset.action === 'planned-lessons') openPlannedLessons(s.journalContext.termId);
  if (b.dataset.action === 'add-lesson-modal') { await openAddLessonModal(); return; }
  if (b.dataset.action === 'sequence-more') { s.sequencePage += 1; render(); }
  if (b.dataset.action === 'sequence-preview') previewSemesterGeneration();
  if (b.dataset.action === 'sequence-generate') applySemesterGeneration();
  if (b.dataset.action === 'sequence-preview-cancel') { s.sequencePreview = null; render(); }
  if (b.dataset.action === 'replacements') openReplacements();
  if (b.dataset.action === 'add-substitution') openAddSubstitution();
  if (b.dataset.action === 'cancel-add-substitution') { s.nav = navigateBack(s.nav); s.screen = s.nav.current.screen; render(); }
  if (b.dataset.action === 'profile') alert('Демонстраційний профіль учителя');
});

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js').catch(() => {});
  });
}

render();

async function restoreSavedSession() {
  if (typeof repo.restoreSession !== 'function') return;
  try {
    const user = await repo.restoreSession();
    if (!user) return;
    s.user = user;
    s.journals = await repo.getJournals();
    s.nav = createNavigationState('home');
    s.screen = 'home';
    render();
  } catch (error) {
    signIn(error.message);
  }
}

restoreSavedSession();
