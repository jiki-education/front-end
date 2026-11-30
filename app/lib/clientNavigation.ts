// Lives in the browser for as long as the document does, so a full page load
// starts again from false.
let started = false;

export function markClientNavigationStarted(): void {
  started = true;
}

/** Whether the visitor has moved to another page without a full page load. */
export function hasClientNavigationStarted(): boolean {
  return started;
}
