export type TeamMember = { id: string; managerId: string | null };

/** The people on the viewer's team: their manager, everyone sharing that manager, and their direct reports; never the viewer. */
export function teamOf(people: readonly TeamMember[], viewer: TeamMember): Set<string> {
  const { id: viewerId, managerId } = viewer;
  const team = people
    .filter(
      (person) =>
        person.managerId === viewerId ||
        (managerId !== null && (person.id === managerId || person.managerId === managerId)),
    )
    .map(({ id }) => id);
  return new Set(team.filter((id) => id !== viewerId));
}
