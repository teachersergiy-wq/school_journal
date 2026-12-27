export function draftFingerprint(value) {
  if (Array.isArray(value)) return '[' + value.map(draftFingerprint).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort()
    .map((key) => JSON.stringify(key) + ':' + draftFingerprint(value[key])).join(',') + '}';
  return JSON.stringify(value ?? null);
}

export function weeklyDraftFingerprint({ termId, from, entries = [] }) {
  const cells = entries.map((entry) => ({
    weekday: Number(entry.weekday), slot: Number(entry.slotNumber),
    journal: String(entry.journalId ?? entry.journal_id ?? ''), room: String(entry.room ?? '')
  })).sort((a, b) => a.weekday - b.weekday || a.slot - b.slot);
  return draftFingerprint({ termId, from, cells });
}

export function draftChanged(loaded, current) {
  return loaded !== null && loaded !== undefined && loaded !== current;
}
