export function shouldCloseLessonMenu({ key = '', clickedInside = false } = {}) {
  return key === 'Escape' || !clickedInside;
}
