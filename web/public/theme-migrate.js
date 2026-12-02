/* One-time move of BugTracker's own theme choice (obt_theme, "light" | "dark") to Omni UI's
   key (omni-theme). Loaded before omni-ui.js, which reads omni-theme to set data-theme
   before first paint. A choice already made in Omni UI wins; with neither, Omni UI follows
   the system. An external file rather than an inline script, so a strict CSP can allow it. */
try {
  var obtTheme = localStorage.getItem("obt_theme");
  if (obtTheme !== null) {
    if (!localStorage.getItem("omni-theme") && (obtTheme === "light" || obtTheme === "dark")) {
      localStorage.setItem("omni-theme", obtTheme);
    }
    localStorage.removeItem("obt_theme");
  }
} catch {
  /* storage blocked (private mode): Omni UI falls back to the system theme */
}
