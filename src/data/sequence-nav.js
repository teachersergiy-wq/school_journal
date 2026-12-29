export function sequenceNeighbors(ids, currentId, savedIndex = 0) {
  const found = ids.indexOf(currentId);
  const index = found < 0 ? Math.max(0, Math.min(savedIndex, ids.length)) : found;
  return {
    index,
    previous: ids[index - 1] ?? null,
    next: ids[index + (found < 0 ? 0 : 1)] ?? null
  };
}

export function orderedLessonIds(lessons) {
  return lessons.filter(lesson => ['planned', 'held'].includes(lesson.status))
    .sort((a, b) => a.date.localeCompare(b.date) || Number(a.number) - Number(b.number) || String(a.id).localeCompare(String(b.id)))
    .map(lesson => lesson.id);
}

export function createSequenceRequests() {
  let version = 0;
  return { begin: () => ++version, isCurrent: request => request === version, invalidate: () => ++version };
}

export function createLessonWrites() {
  const pending = new Set();
  return {
    track(work) {
      const promise = Promise.resolve(work);
      pending.add(promise);
      void promise.then(() => pending.delete(promise), () => pending.delete(promise));
      return promise;
    },
    async whenIdle() {
      while (pending.size) {
        const results = await Promise.allSettled([...pending]);
        if (results.some(result => result.status === 'rejected' ||
          ['save-failed', 'failed'].includes(result.value?.status))) return false;
      }
      return true;
    }
  };
}

export async function canMoveInSequence({ waitForWrites, isCurrent, isDirty, confirm }) {
  if (!await waitForWrites() || !isCurrent()) return false;
  return !isDirty() || Boolean(confirm());
}
