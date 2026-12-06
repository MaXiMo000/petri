/**
 * Wires up a small dialog (today's treats, the field guide): its close button and a click on
 * the dimmed page around it both close it.
 */
export function createSheet(dialog) {
  dialog.querySelector('[data-dismiss]').addEventListener('click', () => dialog.close());
  // The dialog's own box is fully covered by its content, so a click that lands on the dialog itself is on the backdrop.
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  return dialog;
}
