import { topicCell, topicColumnDescriptors, topicHeader } from '../topic-columns-ui.js';
import { termCells, termHeaders } from '../term-columns-ui.js';

export function selectJournalTerm(terms, schoolYear, date) {
  const candidates = terms.filter((term) => schoolYear == null || Number(term.schoolYear) === Number(schoolYear))
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  return candidates.find((term) => term.startsOn <= date && date <= term.endsOn)
    ?? candidates.filter((term) => term.startsOn <= date).at(-1) ?? candidates[0] ?? null;
}

export function getJournalGridAnchor({ month, focusLesson, latestLesson, today, desktop }) {
  if (focusLesson?.date && (!month || focusLesson.date.startsWith(month))) return focusLesson.date;
  if (month) return month + '-01';
  return desktop ? today : latestLesson?.date ?? today;
}

export function getDesktopJournalEmptyState(grid) {
  if (!grid.lessons.length) return {
    title: 'У цьому семестрі уроків немає',
    description: 'Оберіть інший семестр або поверніться до списку уроків.'
  };
  return {
    title: 'Немає активних учнів',
    description: 'У журналі поки немає учнів, для яких можна показати клітинки.'
  };
}

export function desktopJournalCell(grid, lesson, studentId, today) {
  if (lesson.date > today) return { value: '', absent: false };
  const cell = grid.cells?.[`${lesson.id}:${studentId}`];
  return { value: cell?.isAbsent ? 'н' : cell?.mark ?? '', absent: Boolean(cell?.isAbsent) };
}

export function renderDesktopJournalTable(grid, { today, focusLessonId, escape, quickMode = false, topics = null, expanded = new Set(), summary = null }) {
  const lessons = grid.lessons;
  const e = escape;
  const columns = (id) => topicColumnDescriptors(id, topics?.ranges, expanded);
  const header = lessons.map((lesson) => {
    const day = lesson.date.slice(8, 10) + '/' + lesson.date.slice(5, 7);
    const topic = lesson.effectiveTopic || lesson.topic || '';
    const kind = lesson.continuousNumber == null
      ? (lesson.kind === 'extra' ? 'додатковий урок' : lesson.kind === 'substitution' ? 'заміна за ' + (lesson.otherTeacherName || 'іншого вчителя') : '')
      : '';
    const name = `Відкрити урок ${lesson.date}, ${lesson.continuousNumber == null ? 'без номера' : 'номер ' + lesson.continuousNumber}${kind ? ', ' + kind : ''}${topic ? ', ' + topic : ''}`;
    return `<th scope="col" class="compact-date ${lesson.continuousNumber == null ? 'is-unnumbered' : ''} ${lesson.date === today ? 'is-today' : ''} ${lesson.highlighted ? 'is-highlighted' : ''}"><div data-lesson-menu-target="${e(lesson.id)}"><button type="button" data-grid-lesson="${e(lesson.id)}" aria-label="${e(name)}" aria-haspopup="menu">${day}</button></div></th>` + columns(lesson.id).map((c) => topicHeader(c, expanded)).join('');
  }).join('') + (summary ? termHeaders(summary.term) : '');
  const rows = grid.students.map((student) => `<tr><th scope="row" class="journal-grid-student"><span>${student.number}.</span> ${e(student.fullName)}</th>${lessons.map((lesson) => {
    const cell = desktopJournalCell(grid, lesson, student.id, today);
    const name = `${student.fullName}, ${lesson.date}, ${lesson.continuousNumber == null ? 'без номера' : 'номер ' + lesson.continuousNumber}, ${cell.value || 'порожньо'}`;
    return `<td class="${lesson.continuousNumber == null ? 'is-unnumbered' : ''} ${lesson.highlighted ? 'is-highlighted' : ''} ${lesson.id === focusLessonId ? 'is-focused' : ''}"><button type="button" class="journal-grid-cell ${cell.absent ? 'is-absent' : ''}" data-grid-cell="${e(lesson.id)}" data-grid-student="${e(student.id)}" aria-label="${e(name)}" ${quickMode && lesson.date > today ? 'disabled' : ''}>${e(cell.value)}</button></td>` + columns(lesson.id).map((c) => topicCell(c, student.id, topics.ranges, topics.data)).join('');
  }).join('')}${summary ? termCells(student.id, summary.term, summary.year, summary.data) : ''}</tr>`).join('');
  const numbers = lessons.map((lesson) => `<td class="${lesson.continuousNumber == null ? 'is-unnumbered' : ''} ${lesson.highlighted ? 'is-highlighted' : ''}" aria-label="${lesson.continuousNumber == null ? 'Без номера' : 'Номер ' + lesson.continuousNumber}">${lesson.continuousNumber ?? '—'}</td>` + columns(lesson.id).map(() => '<td class="topic-column-cell"></td>').join('')).join('') + (summary ? termHeaders(summary.term).replaceAll('<th ', '<td ').replaceAll('</th>', '</td>') : '');
  return `<div class="journal-grid-scroll journal-grid-compact" role="region" aria-label="Таблиця класного журналу за семестр" tabindex="0"><table class="journal-grid-table"><thead><tr><th class="journal-grid-student-head" scope="col">Учні</th>${header}</tr></thead><tbody>${rows}</tbody><tfoot><tr><th class="journal-grid-student" scope="row">Номер уроку</th>${numbers}</tr></tfoot></table></div>`;
}
