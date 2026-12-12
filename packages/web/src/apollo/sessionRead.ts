/**
 * Whether the next session read must reach the API. Once setup is done, the session changes only
 * through what reloads the page or calls `forgetSession`, so navigation reads it from the cache.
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
