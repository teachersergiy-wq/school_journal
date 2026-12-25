export function parseLessonPlanPaste(value) {
  return String(value ?? '').split(/\r?\n/)
    .map((line) => line.replace(/^\s*\d+\s*[.)]\s*/, '').trim())
    .filter(Boolean);
}

export function isLessonPlanDirty(items, original) {
  return JSON.stringify(items ?? []) !== JSON.stringify(original ?? []);
}
