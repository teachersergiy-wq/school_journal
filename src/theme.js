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
  root.SchoolJournalTheme = { themes, normalize, restore, set };
  if (root.document) restore();
})(globalThis);
