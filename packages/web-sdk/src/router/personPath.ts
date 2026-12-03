/** A link to a person's page, a core page modules point to: `<Link {...personPath(id)}>`. */
export function personPath(employeeId: string) {
  return { to: "/people/$employeeId", params: { employeeId } } as const;
}
