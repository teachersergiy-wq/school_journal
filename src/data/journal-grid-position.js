// Align the first planned lesson with the visible right edge of the scroll area.
export function positionJournalAtPlannedLesson(scroll, lessons = []) {
  if (!scroll) return;
  const planned = lessons.find((lesson) => lesson.status === 'planned');
  const maximum = Math.max(0, scroll.scrollWidth - scroll.clientWidth);
  if (!planned) { scroll.scrollLeft = maximum; return; }
  const target = [...scroll.querySelectorAll('[data-grid-lesson]')]
    .find((element) => element.dataset.gridLesson === planned.id);
  if (!target) { scroll.scrollLeft = maximum; return; }
  const right = scroll.getBoundingClientRect().right;
  scroll.scrollLeft = Math.max(0, Math.min(maximum,
    scroll.scrollLeft + target.getBoundingClientRect().right - right));
}
