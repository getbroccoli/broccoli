/**
 * Whether the next session read must reach the API. Once setup is done, navigation reads the
 * session from the cache: the caller's own changes clear the cache, reload the page or call
 * `forgetSession`, and someone else's show once the tab is shown again.
 */
let unread = true;

/** Makes the next session read reach the API, such as after a change of the caller's access. */
export function forgetSession(): void {
  unread = true;
}

/** Whether the next session read must reach the API. */
export function sessionUnread(): boolean {
  return unread;
}

/** Records a session read from the API; one still in setup stays unread, as setup moves on elsewhere. */
export function sessionRead(settled: boolean): void {
  unread = !settled;
}
