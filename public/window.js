// A window under the top bar. It closes with its X, with Escape, or with a press outside it.
export function closable(dialog) {
  dialog.querySelector("[data-close]").addEventListener("click", () => dialog.close());
  // The window's own content fills it, so a press on the dialog itself is outside.
  dialog.addEventListener("pointerdown", (event) => {
    if (event.target === dialog) dialog.close();
  });
}
