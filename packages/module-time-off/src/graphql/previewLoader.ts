import DataLoader from "dataloader";
import type { CalendarDate } from "@getbroccoli/sdk/dates";
import type { TermsMovePreview } from "@getbroccoli/sdk/employees";

interface PreviewedPerson {
  employeeId: string;
  move?: TermsMovePreview;
  from?: CalendarDate;
}

/**
 * What `read` finds for each person, from a date and maybe as if after a move: every person read
 * the same way is one read.
 */
export function previewLoader<Row>(
  read: (input: {
    employeeIds: string[];
    move?: TermsMovePreview;
    from?: CalendarDate;
  }) => Promise<Map<string, Row>>,
) {
  return new DataLoader<PreviewedPerson, Row | null, string>(
    async (keys) => {
      const found = new Map<string, Row>();
      for (const people of Map.groupBy(keys, readKey).values()) {
        const { move, from } = people[0]!;
        const employeeIds = people.map(({ employeeId }) => employeeId);
        for (const [employeeId, row] of await read({ employeeIds, move, from }))
          found.set(personKey({ employeeId, move, from }), row);
      }
      return keys.map((key) => found.get(personKey(key)) ?? null);
    },
    { cacheKeyFn: personKey },
  );
}

function readKey({ move, from }: PreviewedPerson): string {
  return `${move?.termsId ?? ""}:${move?.startDate ?? ""}:${from ?? ""}`;
}

function personKey(person: PreviewedPerson): string {
  return `${readKey(person)}:${person.employeeId}`;
}
