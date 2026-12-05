/** The saves on their way by whom they count against: a person, or a public process's visitors. */
export function createPendingSaves() {
  const pendingByKey = new Map<string, number>();
  return {
    /** Counts one more save against the key; false when it has `max` on their way. */
    hold(key: string, max: number): boolean {
      const pending = pendingByKey.get(key) ?? 0;
      if (pending >= max) return false;
      pendingByKey.set(key, pending + 1);
      return true;
    },
    /** One fewer save on its way for the key. */
    settle(key: string): void {
      const left = pendingByKey.get(key)! - 1;
      if (left === 0) pendingByKey.delete(key);
      else pendingByKey.set(key, left);
    },
  };
}
