import { PrincipalSecurityContext, type SecurityContext } from "@getbroccoli/sdk/security";

import {
  actingAs,
  ADMIN,
  employeeDirectory,
  employeeInviteService,
  EMPLOYEE,
  expect,
  test,
} from "#test/support";

import type { EmployeeInviteService } from "./employeeInviteService";

test("refuses sending an invite while acting as another admin", async ({ orm, seed }) => {
  const admin = await seed.user({ email: "casey@example.com", permissionProfiles: ["ADMIN"] });
  const employee = await seed.employee({ userId: admin.id });
  const invitee = await seed.employee();
  const acting = actingAs(orm, {
    actor: ADMIN,
    employeeId: employee.id,
    profiles: ["EMPLOYEE", "ADMIN"],
  });

  await expect(
    employeeInviteService(orm).send(acting, { employeeIds: [invitee.id] }, "https://example.com"),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Stop acting as someone else to do this.",
  });
});

for (const profile of ["ADMIN", "OWNER"] as const) {
  test.for(["send", "cancel", "readStatuses", "delivery", "linkOrigin"] as const)(
    `${profile} may call %s`,
    async (operation, { orm, seed }) => {
      const owner = await seed.owner();
      const ctx = PrincipalSecurityContext.user(
        {
          ...owner.user!,
          isOwner: profile === "OWNER",
          permissionProfiles: ["EMPLOYEE", profile],
        },
        employeeDirectory(orm),
      );
      const employee = await seed.employee();
      const service = employeeInviteService(orm);
      await service.send(owner, { employeeIds: [employee.id] }, "https://copy.example.com");

      await expect(operations[operation](service, ctx, employee.id)).resolves.toBeDefined();
    },
  );
}

test.for(["send", "cancel", "readStatuses", "delivery", "linkOrigin"] as const)(
  "EMPLOYEE is refused %s",
  async (operation, { orm, seed }) => {
    const owner = await seed.owner();
    const employee = await seed.employee();
    const service = employeeInviteService(orm);
    await service.send(owner, { employeeIds: [employee.id] }, "https://copy.example.com");

    await expect(operations[operation](service, EMPLOYEE, employee.id)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  },
);

const operations = {
  send: (service, ctx, id) => service.send(ctx, { employeeIds: [id] }, "https://copy.example.com"),
  cancel: (service, ctx, id) => service.cancel(ctx, { employeeId: id }),
  readStatuses: (service, ctx, id) => service.readStatuses(ctx, [id]),
  delivery: (service, ctx) => service.delivery(ctx),
  linkOrigin: (service, ctx) => service.linkOrigin(ctx, "https://copy.example.com"),
} satisfies Record<
  string,
  (service: EmployeeInviteService, ctx: SecurityContext, id: string) => Promise<unknown>
>;
