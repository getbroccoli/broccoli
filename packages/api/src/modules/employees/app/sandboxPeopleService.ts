import type { Orm } from "@getbroccoli/sdk/db";
import { todayInLondon } from "@getbroccoli/sdk/dates";
import {
  type ProfileDefinitions,
  profilesOf,
  type SecurityContext,
} from "@getbroccoli/sdk/security";

import { createInstanceService } from "../../../core/instance";
import { permissionProfileRepository, readProfileDefinitions } from "../../../core/security";
import {
  REVIEW_PEOPLE_LIMIT,
  REVIEW_PERSON_JOB_TITLE_MAX_LENGTH,
  REVIEW_PERSON_LABEL_MAX_LENGTH,
  REVIEW_PERSON_NAME_MAX_LENGTH,
  type ReviewPeoplePage,
  type ReviewPeopleQuery,
} from "../../../core/sandboxes";
import { employmentRepository, sandboxPeopleRepository } from "../db";

export interface SandboxPeopleService {
  readPeople(ctx: SecurityContext, query: ReviewPeopleQuery): Promise<ReviewPeoplePage>;
}

export function createSandboxPeopleService(
  orm: Orm,
  profiles: ProfileDefinitions,
): SandboxPeopleService {
  const instance = createInstanceService();
  const people = sandboxPeopleRepository(orm);
  const permissions = permissionProfileRepository(orm);
  const employments = employmentRepository(orm);
  return {
    async readPeople(ctx, query) {
      ctx.requireSystem();
      const ownerId = (await instance.readInstance(orm)).ownerUserId;
      if (ownerId === null) return { people: [], nextAfter: null };
      const found = await people.findPage({ ...query, ownerId, limit: REVIEW_PEOPLE_LIMIT + 1 });
      const page = found.slice(0, REVIEW_PEOPLE_LIMIT);
      const employeeIds = page.flatMap(({ employeeId }) =>
        employeeId === null ? [] : [employeeId],
      );
      const [held, managers, managerIds] = await Promise.all([
        permissions.findProfiles(page.map(({ id }) => id)),
        employments.findManagersWithReports(employeeIds, todayInLondon()),
        employments.findManagerIds(employeeIds, todayInLondon()),
      ]);
      const personOfEmployee = new Map(
        page.flatMap(({ id, employeeId }) =>
          employeeId === null ? [] : [[employeeId, id] as const],
        ),
      );
      const definitions = await readProfileDefinitions(orm, profiles);
      return {
        people: page.map(({ id, employeeId, name, sample, jobTitle }) => ({
          id,
          name: name.trim().slice(0, REVIEW_PERSON_NAME_MAX_LENGTH) || "Unnamed person",
          jobTitle: jobTitle?.trim().slice(0, REVIEW_PERSON_JOB_TITLE_MAX_LENGTH) || undefined,
          managerId:
            employeeId === null
              ? undefined
              : personOfEmployee.get(managerIds.get(employeeId) ?? ""),
          sample: sample === true && id !== ownerId,
          label: roleOf(
            id === ownerId,
            held.get(id) ?? [],
            definitions,
            managers.has(employeeId ?? ""),
          ),
        })),
        nextAfter: found.length > REVIEW_PEOPLE_LIMIT ? page.at(-1)!.id : null,
      };
    },
  };
}

function roleOf(
  owner: boolean,
  held: string[],
  profiles: ProfileDefinitions,
  manager: boolean,
): string {
  const effective = profilesOf(held, owner, profiles);
  const role = owner
    ? "Owner"
    : effective.includes("ADMIN")
      ? manager
        ? "Admin · Manager"
        : "Admin"
      : manager
        ? "Manager"
        : undefined;
  const moduleLabels = effective.flatMap((profile) => {
    const label = profiles[profile]?.label;
    return label ? [label] : [];
  });
  const labels = [...new Set([...(role ? [role] : []), ...moduleLabels])];
  return labels.join(" · ").slice(0, REVIEW_PERSON_LABEL_MAX_LENGTH) || "Employee";
}
