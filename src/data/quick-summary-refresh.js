export function createQuickSummaryRefresh({ queue, hasDraft, isCurrent, load, apply, onError }) {
  let revision = 0;
  return async function refresh() {
    const request = ++revision;
    await queue.whenIdle();
    if (request !== revision || queue.pending || hasDraft() || !isCurrent()) return;
    try {
      const data = await load();
      if (request !== revision || queue.pending || hasDraft() || !isCurrent()) return;
      apply(data);
    } catch (error) {
      if (request === revision && isCurrent()) onError(error);
    }
  };
}

export function captureQuickGridView(root, active) {
  const scroll = root.querySelector('.journal-grid-scroll');
  return {
    left: scroll?.scrollLeft ?? 0, top: scroll?.scrollTop ?? 0,
    focus: active && root.contains(active) ? {
      tag: active.tagName, id: active.id, name: active.name, data: { ...active.dataset }
    } : null
  };
}

export function restoreQuickGridFocus(root, focus) {
  if (!focus) return;
  const keys = Object.keys(focus.data);
  const target = [...root.querySelectorAll('button, input, select, textarea, a')].find((el) =>
    el.tagName === focus.tag && (focus.id ? el.id === focus.id :
      keys.length ? keys.every((key) => el.dataset[key] === focus.data[key]) :
        Boolean(focus.name && el.name === focus.name)));
  target?.focus({ preventScroll: true });
}
