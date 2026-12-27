import { normalizeQuickValue, saveQuickJournalEntry } from './data/quick-journal.js';

export function bindQuickJournal({ root, grid, repo, queue, journalId, getToday, failures = new Map(), onDetachedError = () => {}, onIdle = () => {} }) {
  const scroll = root.querySelector('.journal-grid-compact');
  const status = root.querySelector('[data-quick-status]');
  if (!scroll || !status) return null;
  const buttons = [...scroll.querySelectorAll('[data-grid-cell]')].filter((button) => !button.disabled);
  const columns = grid.lessons.length;
  const all = [...scroll.querySelectorAll('[data-grid-cell]')];
  const positions = new Map(all.map((button, index) => [button, index]));
  const confirmed = new Map(), revisions = new Map();
  let selected = null, draft = null, pending = 0, lastError = '';
  const key = (button) => button.dataset.gridCell + ':' + button.dataset.gridStudent;
  const markFailure = (button, message) => {
    button.setAttribute('aria-invalid', 'true');
    button.setAttribute('title', message);
    button.setAttribute('aria-description', message);
  };
  const clearFailure = (button) => {
    button.removeAttribute('aria-invalid');
    button.removeAttribute('title');
    button.removeAttribute('aria-description');
  };
  for (const button of all) {
    const failure = failures.get(key(button));
    if (failure) markFailure(button, failure.message);
  }
  const read = (button) => {
    const cell = grid.cells[key(button)];
    return cell?.isAbsent ? 'н' : String(cell?.mark ?? '');
  };
  const paint = (button, value) => {
    const k = key(button);
    grid.cells[k] = { ...grid.cells[k], isAbsent: value === 'н', mark: value || null };
    button.textContent = value;
    button.classList.toggle('is-absent', value === 'н');
    const lesson = grid.lessons.find((item) => item.id === button.dataset.gridCell);
    const student = grid.students.find((item) => item.id === button.dataset.gridStudent);
    button.setAttribute('aria-label', `${student.fullName}, ${lesson.date}, ${lesson.continuousNumber == null ? 'без номера' : 'номер ' + lesson.continuousNumber}, ${value || 'порожньо'}`);
  };
  const report = () => {
    const failed = [...failures.values()].map((failure) => failure.label + ': ' + failure.message);
    status.textContent = [pending ? `Збереження: ${pending}.` : '', lastError, ...failed,
      !pending && !lastError && !failed.length ? 'Готово до введення.' : ''].filter(Boolean).join(' ');
  };
  const commit = (button, raw) => {
    let value;
    try { value = normalizeQuickValue(raw); }
    catch (error) { lastError = error.message; report(); return false; }
    const k = key(button);
    if (!confirmed.has(k)) confirmed.set(k, read(button));
    if (read(button) === value && !revisions.has(k)) return true;
    const revision = (revisions.get(k) ?? 0) + 1;
    revisions.set(k, revision);
    paint(button, value);
    clearFailure(button);
    lastError = ''; pending++; report();
    queue.enqueue(() => saveQuickJournalEntry(repo, { journalId, lessonId: button.dataset.gridCell,
      studentId: button.dataset.gridStudent, value, today: getToday() }))
      .then(() => {
        confirmed.set(k, value);
        if (revisions.get(k) === revision) failures.delete(k);
      })
      .catch((error) => {
        if (revisions.get(k) === revision) {
          paint(button, confirmed.get(k) ?? '');
          if (selected === button && draft != null) button.textContent = draft;
          const message = error.message || 'Не вдалося зберегти.';
          failures.set(k, { message, label: button.getAttribute('aria-label') || k });
          markFailure(button, message);
        }
        if (!status.isConnected) onDetachedError(`${button.getAttribute('aria-label')}: ${error.message || 'Не вдалося зберегти.'}`);
      }).finally(() => {
        pending--;
        if (revisions.get(k) === revision) revisions.delete(k);
        report();
        if (!pending) onIdle();
      });
    return true;
  };
  const finish = () => {
    if (!selected || draft == null) return true;
    const value = draft;
    if (!commit(selected, value)) return false;
    draft = null;
    if (!pending) onIdle();
    return true;
  };
  const reveal = (button) => {
    button.focus({ preventScroll: true });
    const box = scroll.getBoundingClientRect(), cell = button.getBoundingClientRect();
    const head = scroll.querySelector('.journal-grid-student-head')?.getBoundingClientRect().width ?? 0;
    if (cell.left < box.left + head) scroll.scrollLeft -= box.left + head - cell.left;
    if (cell.right > box.right) scroll.scrollLeft += cell.right - box.right;
    const header = scroll.querySelector('thead')?.getBoundingClientRect().height ?? 0;
    if (cell.top < box.top + header) scroll.scrollTop -= box.top + header - cell.top;
    if (cell.bottom > box.bottom) scroll.scrollTop += cell.bottom - box.bottom;
  };
  const select = (button) => {
    selected?.classList.remove('is-quick-selected');
    selected = button;
    selected?.classList.add('is-quick-selected');
  };
  scroll.addEventListener('focusin', (event) => {
    const button = event.target.closest('[data-grid-cell]');
    if (!button || button.disabled || button === selected) return;
    if (!finish()) {
      if (draft != null) paint(selected, read(selected));
      draft = null;
    }
    select(button);
  });
  scroll.addEventListener('focusout', (event) => {
    if (event.relatedTarget?.closest?.('[data-grid-cell]') && scroll.contains(event.relatedTarget)) return;
    if (!finish() && selected) { selected.textContent = read(selected); draft = null; }
  });
  scroll.addEventListener('keydown', (event) => {
    const button = event.target.closest('[data-grid-cell]');
    if (!button || button.disabled || event.ctrlKey || event.metaKey || event.altKey) return;
    if (selected !== button) select(button);
    const k = event.key.toLocaleLowerCase('uk');
    if (/^[0-9]$/.test(k) || k === 'н' || k === 'y') {
      event.preventDefault();
      if (draft == null) confirmed.set(key(button), confirmed.get(key(button)) ?? read(button));
      draft = k === 'н' || k === 'y' ? 'н' : (draft == null || draft === 'н' || draft.length >= 2 ? k : draft + k);
      button.textContent = draft;
      return;
    }
    if (k === 'escape') {
      event.preventDefault();
      if (draft != null) { button.textContent = read(button); draft = null; if (!pending) onIdle(); }
      lastError = ''; report(); return;
    }
    if (k === 'delete') {
      event.preventDefault(); draft = null; commit(button, ''); return;
    }
    const directions = { enter: columns, arrowdown: columns, arrowup: -columns, arrowright: 1, arrowleft: -1 };
    if (!(k in directions) && k !== 'tab') return;
    const index = positions.get(button);
    let next = index + (k === 'tab' ? (event.shiftKey ? -1 : 1) : directions[k]);
    const step = k === 'tab' ? (event.shiftKey ? -1 : 1) : directions[k];
    while (next >= 0 && next < all.length && all[next].disabled) next += step;
    if (!finish()) { event.preventDefault(); return; }
    const horizontal = k === 'arrowleft' || k === 'arrowright';
    if (next < 0 || next >= all.length || horizontal && Math.floor(next / columns) !== Math.floor(index / columns)) {
      if (k !== 'tab') event.preventDefault();
      return;
    }
    event.preventDefault(); reveal(all[next]);
  });
  report();
  return { focusFirst() { if (buttons[0]) reveal(buttons[0]); }, finish,
    get hasDraft() { return draft != null; }, get hasError() { return Boolean(lastError || failures.size); } };
}
