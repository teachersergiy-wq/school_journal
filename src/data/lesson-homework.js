export const LESSON_HOMEWORK_TEMPLATE = 'Опрацювати §, виконати впр.';

export function applyLessonHomeworkTemplate(input, schedule = (callback) => requestAnimationFrame(callback)) {
  if (!input || String(input.value ?? '').trim()) return false;
  const caret = LESSON_HOMEWORK_TEMPLATE.indexOf('§') + 1;
  input.value = LESSON_HOMEWORK_TEMPLATE;
  input.setSelectionRange(caret, caret);
  schedule(() => {
    if (input.value === LESSON_HOMEWORK_TEMPLATE &&
        (!input.ownerDocument || input.ownerDocument.activeElement === input)) {
      input.setSelectionRange(caret, caret);
    }
  });
  return true;
}

export function renderPreservingLessonDrafts({ captureDrafts, captureFocus, render, restoreDrafts, restoreFocus }) {
  const drafts = captureDrafts();
  const focus = captureFocus();
  render();
  restoreDrafts(drafts);
  restoreFocus(focus);
}

export function applySavedLessonHomework(state, lessonId, saved) {
  const listed = state.lessons.find((lesson) => lesson.id === lessonId);
  if (listed) listed.homeworkText = saved.homeworkText;
  if (state.screen !== 'lesson' || state.lesson?.id !== lessonId) return false;
  state.lesson.homeworkText = saved.homeworkText;
  if (state.windowData?.lesson?.id === lessonId) state.windowData.lesson.homeworkText = saved.homeworkText;
  return true;
}

export function setLessonHomeworkError(state, lessonId, message) {
  state.lessonHomeworkErrors ??= {};
  state.lessonHomeworkErrors[lessonId] = message;
  return state.screen === 'lesson' && state.lesson?.id === lessonId;
}
