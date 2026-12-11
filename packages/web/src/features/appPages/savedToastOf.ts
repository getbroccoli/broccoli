/** The toast after a call that kept the viewer on the page: the result's `message`, or null for none. */
export function savedToastOf(resultJson: unknown): string | null {
  const message = (resultJson as { message?: unknown } | null)?.message;
  return typeof message === "string" && message.trim() !== "" ? message : null;
}
