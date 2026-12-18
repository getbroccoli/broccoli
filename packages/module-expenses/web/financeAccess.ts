/** Finance, and Admin and Owner, who hold every action Finance holds. */
const PAYERS = ["expenses.FINANCE", "ADMIN", "OWNER"];

/** Whether this person pays claims: Management › Expenses and its mutations. */
export function canPayClaims(viewer: { permissionProfiles?: readonly string[] }): boolean {
  const profiles = viewer.permissionProfiles ?? [];
  return PAYERS.some((profile) => profiles.includes(profile));
}
