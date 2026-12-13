import { Avatar } from "@getbroccoli/web-sdk/people";

import type { PersonShown } from "./PeopleInput";

type Props = {
  /** The person's name, or how it reads while unknown. */
  name: string;
  /** Their photo and names, when the page knows them. */
  person?: PersonShown;
};

/** One person of a people field, as a chip: their photo and name. */
export function PersonChip({ name, person }: Props) {
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-muted/60 py-0.5 pr-2 pl-0.5 text-sm">
      {person && (
        <Avatar
          url={person.avatarUrl}
          firstName={person.firstName ?? ""}
          lastName={person.lastName ?? ""}
          className="size-5 text-[9px]"
        />
      )}
      <span className="truncate">{name}</span>
    </span>
  );
}
