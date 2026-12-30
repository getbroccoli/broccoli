const OPEN_OVERLAY = '[role="dialog"][data-open], [role="alertdialog"][data-open]';

/** Whether a panel or dialog is open over the page. */
export function isOverlayOpen(): boolean {
  return document.querySelector(OPEN_OVERLAY) !== null;
}
