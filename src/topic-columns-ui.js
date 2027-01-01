import { calculateTopic, topicFields, topicRanges, validateControlWeight, validateTopicGrade } from './data/topic-columns.js';
import { formatAverage, formatBreakdownNumber } from './data/term-columns.js';

const labels = { notebook: 'Зошит', behavior: 'Повед.', homework: 'Д/З', average: 'сер.', topic: 'Тема' };
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function topicColumnDescriptors(lessonId, ranges, expanded) {
  if (!ranges?.has(lessonId)) return [];
  return (expanded?.has(lessonId) ? ['notebook', 'behavior', 'homework', 'average', 'topic'] : ['topic'])
    .map((field) => ({ lessonId, field }));
}

export function topicHeader({ lessonId, field }, expanded) {
  const text = `<span class="topic-heading-label">${labels[field]}</span>`;
  const label = field === 'topic'
    ? `<button type="button" data-topic-toggle="${escapeHtml(lessonId)}" aria-expanded="${Boolean(expanded?.has(lessonId))}" aria-label="Тема, показати або сховати підсумки">${text}</button>`
    : text;
  return `<th scope="col" class="topic-column-head ${field === 'average' ? 'is-average' : ''}">${label}</th>`;
}

export function topicCell({ lessonId, field }, studentId, ranges, data) {
  const key = lessonId + ':' + studentId;
  const range = ranges.get(lessonId);
  const result = calculateTopic({ ...range, control: { ...range.control, controlWeight: data.weights[lessonId] } },
    studentId, data.records, data.marks[key]);
  const value = result.values[field];
  const manual = field !== 'average' && result.manual[topicFields[field]] != null;
  const label = labels[field] + ', ' + (value ?? 'порожньо') + ', ' + studentId;
  const display = field === 'average' ? formatAverage(value) : value;
  return `<td class="topic-column-cell"><button type="button" class="topic-grade ${manual ? 'is-manual' : 'is-calculated'} ${field === 'average' ? 'is-average' : ''}" data-topic-edit="${field}" data-topic-lesson="${escapeHtml(lessonId)}" data-topic-student="${escapeHtml(studentId)}" aria-label="${escapeHtml(label)}">${value == null ? '·' : escapeHtml(display)}</button></td>`;
}

export function bindTopicColumns({ root, expanded, data, ranges, repo, redraw, students = [] }) {
  const studentName = (id) => students.find((student) => student.id === id)?.fullName ?? id;
  const breakdownRows = (components) => components.length
    ? '<ol class="average-breakdown-list">' + components.map((item) => {
      const date = item.date ? new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short', year: 'numeric' })
        .format(new Date(item.date + 'T12:00:00')) : '';
      const prefix = item.type === 'makeup' ? 'Перескладання' : item.type === 'control' ? 'Контрольна' : 'Урок';
      return '<li><span>' + escapeHtml(prefix + (date ? ' · ' + date : '') +
        (item.number == null ? '' : ' · №' + item.number)) + '</span><strong>' + escapeHtml(item.grade) +
        '</strong><span>' + escapeHtml(item.weight == null ? 'без ваги' : '× ' + formatBreakdownNumber(item.weight)) + '</span></li>';
    }).join('') + '</ol>' : '<p class="muted">Немає складових оцінок.</p>';
  root.querySelectorAll('[data-topic-toggle]').forEach((button) => button.addEventListener('click', () => {
    const id = button.dataset.topicToggle;
    expanded.has(id) ? expanded.delete(id) : expanded.add(id);
    redraw({ toggle: id });
  }));
  root.querySelectorAll('[data-topic-edit]').forEach((button) => button.addEventListener('click', () => {
    const { topicEdit: field, topicLesson: lessonId, topicStudent: studentId } = button.dataset;
    const key = lessonId + ':' + studentId;
    const mark = { ...(data.marks[key] ?? {}) };
    const weight = data.weights[lessonId] ?? null;
    const fieldName = field === 'average' ? 'makeupGrade' : topicFields[field];
    const title = field === 'average' ? 'сер.' : labels[field];
    const range = ranges.get(lessonId);
    const result = field === 'average' ? calculateTopic({ ...range,
      control: { ...range.control, controlWeight: weight } }, studentId, data.records, mark) : null;
    const breakdown = result?.breakdown;
    const details = field === 'average'
      ? '<p><strong>Учень:</strong> ' + escapeHtml(studentName(studentId)) + '</p>' +
        breakdownRows(breakdown.components) +
        (breakdown.reason ? '<p class="average-breakdown-reason" role="status">' + escapeHtml(breakdown.reason) + '</p>' : '') +
        '<p class="average-breakdown-total"><strong>Сума зважених оцінок:</strong> ' + escapeHtml(formatBreakdownNumber(breakdown.weightedSum)) +
        ' · <strong>Сума ваг:</strong> ' + escapeHtml(formatBreakdownNumber(breakdown.weightSum)) +
        ' · <strong>Середня:</strong> ' + escapeHtml(formatAverage(breakdown.average) || '—') + '</p>'
      : '';
    root.insertAdjacentHTML('beforeend', `<div class="lesson-modal-backdrop" data-topic-modal><section class="lesson-modal average-breakdown-modal" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}"><h2>${escapeHtml(title)}</h2>${details}<form data-topic-form><label>${field === 'average' ? 'Оцінка за перескладання' : 'Ручна оцінка'}<input name="grade" type="number" min="1" max="12" step="1" value="${escapeHtml(mark[fieldName])}"></label>${field === 'average' ? `<label>Вага W (порожньо — 1,5)<input name="weight" type="number" min="0.1" max="99.9" step="0.1" value="${escapeHtml(weight)}"></label>` : ''}<p data-topic-error role="alert" hidden></p><div class="lesson-modal-actions"><button type="button" data-topic-cancel>Скасувати</button><button type="submit">Зберегти</button></div></form></section></div>`);
    const modal = root.querySelector('[data-topic-modal]');
    const form = modal.querySelector('[data-topic-form]');
    const error = modal.querySelector('[data-topic-error]');
    const close = () => { modal.remove(); button.focus(); };
    modal.querySelector('[data-topic-cancel]').addEventListener('click', close);
    modal.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.preventDefault(); close(); } });
    form.elements.grade.focus();
    let busy = false;
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (busy) return;
      error.hidden = true;
      try {
        const next = { ...mark, [fieldName]: validateTopicGrade(form.elements.grade.value) };
        const nextWeight = field === 'average' ? validateControlWeight(form.elements.weight.value) : weight;
        busy = true;
        const saved = await repo.saveTopicMark(lessonId, studentId, next);
        Object.assign(mark, saved);
        data.marks[key] = saved;
        if (field === 'average' && nextWeight !== weight) {
          await repo.saveControlWeight(lessonId, nextWeight);
          data.weights[lessonId] = nextWeight;
        }
        modal.remove();
        redraw({ lessonId, studentId, field });
      } catch (err) {
        error.textContent = err.message || 'Не вдалося зберегти.';
        error.hidden = false;
      } finally { busy = false; }
    });
  }));
}
