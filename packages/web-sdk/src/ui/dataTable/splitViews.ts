/**
 * Which views a toolbar shows as segments: all of them up to `maxShown`, else the first
 * `maxShown - 1` and a "More…" menu holding the rest.
 */
export function splitViews<V extends { slug: string }>(
  views: readonly V[],
  activeSlug: string,
  maxShown = 5,
): { shown: V[]; more: V[]; activeInMore: boolean } {
  if (views.length <= maxShown) return { shown: [...views], more: [], activeInMore: false };
  const more = views.slice(maxShown - 1);
  return {
    shown: views.slice(0, maxShown - 1),
    more,
    activeInMore: more.some(({ slug }) => slug === activeSlug),
  };
}
