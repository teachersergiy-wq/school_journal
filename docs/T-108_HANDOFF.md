# T-108 handoff

PROJECT: school_journal

CHANGED: Added settings gear, grouped settings links, a journal picker for lesson topics, sign-out through the existing repository, and light, dark and color themes. Moved setup shortcuts from working screens. Settings links return to settings and the wizard retains its return flow.

VERIFIED: 193 automated tests passed, along with project checks, build and GitHub Pages subpath checks. Tests cover settings navigation, draft confirmation and sign-out orchestration, theme restoration and unavailable storage.

DECISIONS: Light remains the default. The proposed dark palette uses #142431, #213341, #dce9f2 and #80d9cd. The color palette uses #393368, #f0eefb, #e5e8fb and #493b83. Theme choice is stored on the device. No database or contract changes.

TODO: Owner approval of the palettes and browser checks at 360px and 1024px or wider. Visual checks at these widths were not performed.

FILES: index.html, src/theme.js, src/themes.css, src/settings-ui.js, src/main.js, src/styles.css, src/journal-grid.css, settings and wizard UI modules, service-worker.js, test/settings-theme.test.js.
