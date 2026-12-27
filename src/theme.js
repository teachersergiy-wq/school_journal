/* Loaded before styles and the application so the first frame uses the saved theme. */
(function (root) {
  const key = 'school-journal-theme';
  const themes = ['light', 'dark', 'color'];
  function normalize(value) { return themes.includes(value) ? value : 'light'; }
  function restore() {
    let value = 'light';
    try { value = normalize(root.localStorage.getItem(key)); } catch {}
    if (root.document) root.document.documentElement.dataset.theme = value;
    return value;
  }
  function set(value) {
    const theme = normalize(value);
    if (root.document) root.document.documentElement.dataset.theme = theme;
    try { root.localStorage.setItem(key, theme); } catch {}
    return theme;
  }
  function cycle() {
    const current = normalize(root.document?.documentElement?.dataset?.theme);
    const index = themes.indexOf(current);
    return set(themes[(index + 1) % themes.length]);
  }
  root.SchoolJournalTheme = { themes, normalize, restore, set, cycle };
  if (root.document) restore();
})(globalThis);
