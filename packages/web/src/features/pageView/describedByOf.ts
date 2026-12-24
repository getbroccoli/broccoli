/** The ids a screen reader reads after a field's label: its hint when it has one, then its reason. */
export function describedByOf(
  htmlFor: string,
  hint: string | undefined,
  error: string | undefined,
): string | undefined {
  return (
    [hint && `${htmlFor}-hint`, error && `${htmlFor}-error`].filter(Boolean).join(" ") || undefined
  );
}
