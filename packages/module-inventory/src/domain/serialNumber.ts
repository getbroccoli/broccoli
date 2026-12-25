/**
 * Whether a serial number tells one asset of its model from another. Sheets also write "n/a", "-"
 * or "000" where they know none.
 */
export function isTellingSerialNumber(serialNumber: string): boolean {
  return /[1-9]/.test(serialNumber);
}
