export async function runJournalMarkChange({
  previousValue, nextValue, persist, setSelection, setBusy = () => {},
  onError = () => {}, afterSave = async () => {}
}) {
  setBusy(true);
  try {
    await persist(nextValue);
  } catch (error) {
    setSelection(previousValue);
    onError(error);
    setBusy(false);
    return { status: 'failed', error };
  }
  setSelection(nextValue);
  try {
    await afterSave();
    return { status: 'saved' };
  } catch (error) {
    return { status: 'saved-refresh-failed', error };
  } finally {
    setBusy(false);
  }
}

export async function saveOnceWithRefresh(state, {
  save, refresh, setBusy = () => {}, onRefreshError = () => {}
}) {
  if (state.pending || state.saved) return { status: 'already-saved' };
  state.pending = true;
  setBusy(true);
  try {
    const value = await save();
    state.saved = true;
    try {
      await refresh();
      return { status: 'refreshed', value };
    } catch (error) {
      onRefreshError(error);
      return { status: 'saved-refresh-failed', value, error };
    }
  } catch (error) {
    return { status: 'save-failed', error };
  } finally {
    state.pending = false;
    setBusy(false);
  }
}
