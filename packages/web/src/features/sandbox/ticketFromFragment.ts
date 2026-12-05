/** The sign-in ticket in a sandbox link's fragment, `#<ticket>`; null when there is none. */
export function ticketFromFragment(hash: string): string | null {
  const ticket = hash.startsWith("#") ? hash.slice(1) : hash;
  return ticket || null;
}
