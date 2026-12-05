/** The saves each person has on their way, up to `max` at a time. */
export function createPendingSaves(max: number) {
  const pendingByUser = new Map<string, number>();
  return {
    /** Counts one more of the user's saves; false when they have too many on their way. */
    hold(userId: string): boolean {
      const pending = pendingByUser.get(userId) ?? 0;
      if (pending >= max) return false;
      pendingByUser.set(userId, pending + 1);
      return true;
    },
    /** One fewer save on its way for the user. */
    settle(userId: string): void {
      const left = pendingByUser.get(userId)! - 1;
      if (left === 0) pendingByUser.delete(userId);
      else pendingByUser.set(userId, left);
    },
  };
}
