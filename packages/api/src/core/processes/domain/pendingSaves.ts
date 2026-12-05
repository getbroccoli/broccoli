/** Work on its way by the key it counts against: a person's saves, or public requests. */
export function createPendingSaves() {
  const pendingByKey = new Map<string, number>();
  return {
    /** Counts one more against the key; false when it has `max` on their way. */
    hold(key: string, max: number): boolean {
      const pending = pendingByKey.get(key) ?? 0;
      if (pending >= max) return false;
      pendingByKey.set(key, pending + 1);
      return true;
    },
    /** One fewer on its way for the key. */
    settle(key: string): void {
      const left = pendingByKey.get(key)! - 1;
      if (left === 0) pendingByKey.delete(key);
      else pendingByKey.set(key, left);
    },
  };
}
