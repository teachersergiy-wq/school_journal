export function captureLessonDrafts(root) {
  return [...root.querySelectorAll('form[data-form-key]')].map((form) => {
    const occurrences = new Map();
    const fields = [...form.elements].filter((field) => field.name).map((field) => {
      const index = occurrences.get(field.name) ?? 0;
      occurrences.set(field.name, index + 1);
      return { name: field.name, index, value: field.value, checked: field.checked };
    });
    return { key: form.dataset.formKey, fields };
  });
}

export function restoreLessonDrafts(root, drafts, skipKey, createElement = (tag) => document.createElement(tag)) {
  for (const draft of drafts) {
    if (draft.key === skipKey) continue;
    const form = [...root.querySelectorAll('form[data-form-key]')].find((item) => item.dataset.formKey === draft.key);
    if (!form) continue;
    const desiredExitCount = draft.fields.filter((field) => field.name === 'exits').length;
    const exitList = form.querySelector('[data-exit-list]');
    if (exitList) {
      while (exitList.querySelectorAll('select[name="exits"]').length > desiredExitCount) exitList.lastElementChild?.remove();
      while (exitList.querySelectorAll('select[name="exits"]').length < desiredExitCount) {
        const row = createElement('div');
        row.className = 'exit-row';
        row.innerHTML = '<select name="exits"><option value="" selected>Не позначено</option><option value="toilet">Туалет</option><option value="phone">Телефон</option><option value="other">Інше</option></select><button type="button" class="text-button" data-remove-exit aria-label="Прибрати вихід">−</button>';
        exitList.append(row);
      }
    }
    for (const saved of draft.fields) {
      const field = [...form.elements].filter((item) => item.name === saved.name)[saved.index];
      if (!field) continue;
      if (field.type === 'checkbox' || field.type === 'radio') field.checked = saved.checked;
      else field.value = saved.value;
    }
  }
}

export function captureLessonFocus(active = document.activeElement) {
  const activeForm = active?.closest?.('form[data-form-key]');
  if (activeForm) {
    return {
      kind: 'form',
      formKey: activeForm.dataset.formKey,
      name: active.name || '',
      nameIndex: active.name ? [...activeForm.elements].filter((item) => item.name === active.name).indexOf(active) : -1,
      tag: active.tagName?.toLowerCase(),
      tagIndex: [...activeForm.querySelectorAll(active.tagName?.toLowerCase() || 'button')].indexOf(active)
    };
  }
  if (active?.matches?.('[data-lesson-work-type]')) return { kind: 'selector', selector: '[data-lesson-work-type]' };
  if (active?.matches?.('[name="lesson-note"]')) return { kind: 'selector', selector: '[name="lesson-note"]' };
  if (active?.matches?.('[data-confirm-lesson-status]')) return { kind: 'confirm' };
  if (active?.matches?.('[data-cancel-lesson-status]')) return { kind: 'cancel' };
  const status = active?.dataset?.lessonStatusAction;
  if (status) return { kind: 'status', status };
  return null;
}

export function restoreLessonFocus(root, focus) {
  if (!focus) return;
  let target = null;
  if (focus.kind === 'selector') target = root.querySelector(focus.selector);
  if (focus.kind === 'status') {
    target = [...root.querySelectorAll('[data-lesson-status-action]')]
      .find((item) => item.dataset.lessonStatusAction === focus.status);
  }
  if (focus.kind === 'form') {
    const form = [...root.querySelectorAll('form[data-form-key]')].find((item) => item.dataset.formKey === focus.formKey);
    if (form && focus.name) target = [...form.elements].filter((item) => item.name === focus.name)[focus.nameIndex];
    else if (form && focus.tag) target = form.querySelectorAll(focus.tag)[focus.tagIndex];
  }
  if (!target && ['status', 'confirm', 'cancel'].includes(focus.kind)) {
    target = root.querySelector('[data-lesson-status-action]') ?? root.querySelector('[data-lesson-work-type]');
  }
  target?.focus?.({ preventScroll: true });
}

export function resetLessonManagementState(state, lesson) {
  state.lessonStatusConfirm = null;
  state.lessonStatusNote = lesson?.note ?? '';
  state.lessonManagementError = '';
}

export function shouldRestoreLessonFocus(activeElement, body) {
  return !activeElement || activeElement === body;
}
