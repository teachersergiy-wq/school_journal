import { formatAverage, summaryKey, summaryScope, termColumns } from './data/term-columns.js';
import { validateTopicGrade } from './data/topic-columns.js';

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function summaryInputPresentation(manual, calculated) {
  return { value: manual == null ? '' : String(manual), placeholder: calculated == null ? 'Не розраховано' : String(calculated) };
}

export async function saveSummaryMarkIfChanged(repo, journalId, studentId, scope, originalManual, input) {
  const value = validateTopicGrade(input);
  const previous = originalManual == null ? null : Number(originalManual);
  if (value === previous) return { changed: false, value };
  await repo.saveSummaryMark(journalId, studentId, scope, value);
  return { changed: true, value };
}

function summaryGrade(field, studentId, term, year, data) {
  const scope = summaryScope(field, term, year);
  const key = summaryKey(studentId, scope);
  const manual = data?.marks?.[key];
  const calculated = data?.averages?.[studentId]?.[field === 'term' ? 'termGrade' : 'yearGrade'];
  return { value: manual ?? calculated ?? null, manual: manual != null };
}

export function termHeaders(term) {
  return termColumns(term).map(({ field, label }) =>
    `<th scope="col" class="term-column-head ${['average', 'yearAverage', 'topicYearAverage'].includes(field) ? 'term-average-head' : ''}">${label}</th>`).join('');
}

export function termCells(studentId, term, year, data) {
  return termColumns(term).map(({ field, label }) => {
    if (field === 'absences') return `<td class="term-column-cell">${data?.absences?.[studentId] ?? 0}</td>`;
    if (field === 'average' || field === 'yearAverage' || field === 'topicYearAverage') {
      const key = field === 'average' ? 'termAverage' : field;
      const value = data?.averages?.[studentId]?.[key];
      return `<td class="term-column-cell term-average-cell" aria-label="${escapeHtml(label + ', ' + (value == null ? 'порожньо' : formatAverage(value)))}">${escapeHtml(formatAverage(value))}</td>`;
    }
    const { value, manual } = summaryGrade(field, studentId, term, year, data);
    return `<td class="term-column-cell"><button type="button" class="topic-grade ${manual ? 'is-manual' : 'is-calculated'}" data-summary-edit="${field}" data-summary-student="${escapeHtml(studentId)}" aria-label="${escapeHtml(label + ', ' + studentId + ', ' + (value ?? 'порожньо'))}">${escapeHtml(value ?? '·')}</button></td>`;
  }).join('');
}

export function bindTermColumns({ root, term, year, data, journalId, repo, redraw }) {
  root.querySelectorAll('[data-summary-edit]').forEach((button) => button.addEventListener('click', () => {
    const { summaryEdit: field, summaryStudent: studentId } = button.dataset;
    const scope = summaryScope(field, term, year);
    const key = summaryKey(studentId, scope);
    const label = termColumns(term).find((c) => c.field === field)?.label ?? '';
    const originalManual = data?.marks?.[key] ?? null;
    const calculated = data?.averages?.[studentId]?.[field === 'term' ? 'termGrade' : 'yearGrade'] ?? null;
    const inputState = summaryInputPresentation(originalManual, calculated);
    root.insertAdjacentHTML('beforeend', `<div class="lesson-modal-backdrop" data-summary-modal><section class="lesson-modal" role="dialog" aria-modal="true" aria-label="${escapeHtml(label)}"><h2>${escapeHtml(label)}</h2><form data-summary-form><label>Ручна оцінка<input name="grade" type="number" min="1" max="12" step="1" value="${escapeHtml(inputState.value)}" placeholder="${escapeHtml(inputState.placeholder)}"></label><p data-summary-error role="alert" hidden></p><div class="lesson-modal-actions"><button type="button" data-summary-cancel>Скасувати</button><button type="submit">Зберегти</button></div></form></section></div>`);
    const modal = root.querySelector('[data-summary-modal]');
    const form = modal.querySelector('[data-summary-form]');
    const error = modal.querySelector('[data-summary-error]');
    const close = () => { modal.remove(); button.focus(); };
    modal.querySelector('[data-summary-cancel]').addEventListener('click', close);
    modal.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.preventDefault(); close(); } });
    form.elements.grade.focus();
    let busy = false;
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (busy) return;
      error.hidden = true;
      try {
        busy = true;
        const result = await saveSummaryMarkIfChanged(repo, journalId, studentId, scope, originalManual, form.elements.grade.value);
        if (!result.changed) { close(); return; }
        if (result.value == null) delete data.marks[key];
        else data.marks[key] = result.value;
        modal.remove();
        redraw({ field, studentId });
      } catch (err) {
        error.textContent = err.message || 'Не вдалося зберегти оцінку.';
        error.hidden = false;
      } finally { busy = false; }
    });
  }));
}
