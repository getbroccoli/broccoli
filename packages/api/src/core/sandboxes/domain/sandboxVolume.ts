/** Estimates room after Postgres usage, WAL, temporary files and filesystem overhead. */
export function budgetedSandboxRoom(volumeBytes: number, usedBytes: number): number {
  return Math.max(0, volumeBytes - 1024 ** 3 - Math.floor(volumeBytes / 10) - usedBytes);
}
