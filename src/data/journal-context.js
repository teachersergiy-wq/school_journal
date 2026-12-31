export const JOURNAL_TABS = ['grid', 'lessons', 'plan-editor', 'journal-week'];

export function createJournalContext(journalId = null) {
  return { journalId, termId: null, weekStart: null, tabs: {} };
}

export function selectJournalContext(context, journalId) {
  return context?.journalId === journalId ? context : createJournalContext(journalId);
}

export function rememberJournalTab(context, tab, position) {
  return { ...context, tabs: { ...context.tabs, [tab]: { ...context.tabs[tab], ...position } } };
}

export function navigateJournalTab(nav, screen, params = {}) {
  if (nav.current.screen === 'planned-lessons' && nav.history.at(-1)?.screen === 'lessons') {
    return { current: { screen, params: { ...params } }, history: nav.history.slice(0, -1) };
  }
  if (JOURNAL_TABS.includes(nav.current.screen)) {
    return { ...nav, current: { screen, params: { ...params } } };
  }
  return { current: { screen, params: { ...params } }, history: [...nav.history, nav.current] };
}

export function journalWeekRows(rows, journalId) {
  return rows.filter((row) => String(row.journalId) === String(journalId));
}

export function journalGridTerm(terms, schoolYear, anchorDate, savedTermId, explicitLessonFocus, selectedTermId) {
  if (selectedTermId) return terms.find(term => term.id === selectedTermId) ?? selectTerm();
  if (explicitLessonFocus) return selectTerm();
  return terms.find(term => term.id === savedTermId) ?? selectTerm();
  function selectTerm() {
    return selectJournalTerm(terms, schoolYear, anchorDate);
  }
}

export function createRequestTracker() {
  let current = 0;
  return { begin: () => ++current, isCurrent: (request) => request === current };
}

export async function canSwitchJournalTab({ dirty, confirm, finishDraft, whenIdle, hasError }) {
  if (dirty && !confirm()) return false;
  if (finishDraft && !finishDraft()) return false;
  await whenIdle();
  return !hasError();
}

export async function waitForQuickJournalBeforeTermSwitch({ select, scroll, queue, binding, currentTermId }) {
  const wasPending = queue.pending > 0;
  select.disabled = true;
  if (scroll) scroll.inert = true;
  try {
    await queue.whenIdle();
  } catch (error) {
    select.value = currentTermId;
    select.disabled = false;
    if (scroll) scroll.inert = false;
    throw error;
  }
  if (wasPending && binding?.hasError) {
    select.value = currentTermId;
    select.disabled = false;
    if (scroll) scroll.inert = false;
    select.focus();
    return false;
  }
  return true;
}

export function applySequenceTermSelection(state, termId) {
  state.sequenceTermId = termId || 'all';
  if (state.sequenceTermId !== 'all') state.journalContext.termId = state.sequenceTermId;
  state.sequencePreview = null;
  state.sequenceResult = null;
  state.sequencePage = 0;
}
import { selectJournalTerm } from './journal-grid-desktop.js';

