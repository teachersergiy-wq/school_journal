export async function loadJournalGridInputs(repo, query) {
  await repo.syncHeldLessons(query.journalId);
  return Promise.all([repo.getJournalGrid(query), repo.getLessons(query.journalId)]);
}
