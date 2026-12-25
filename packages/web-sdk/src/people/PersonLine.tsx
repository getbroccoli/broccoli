import { Avatar } from "./Avatar";

type Props = {
  /** Undefined while the person is still loading, which shows nothing. */
  person:
    | {
        firstName: string;
        lastName: string;
        avatarUrl?: string | null;
        jobTitle?: string | null;
      }
    | undefined;
};

/** A small photo and a name on one line, with the job title when the person brings one. */
export function PersonLine({ person }: Props) {
  if (!person) return null;
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar
        url={person.avatarUrl ?? null}
        firstName={person.firstName}
        lastName={person.lastName}
        className="size-6 text-[10px]"
      />
      <span className="truncate">
        {person.firstName} {person.lastName}
      </span>
      {person.jobTitle && (
        <span className="truncate text-xs text-muted-foreground">· {person.jobTitle}</span>
      )}
    </span>
  );
}
