import { ApplicationError, invalidInput } from "@broccoli/sdk";
import { mutationPayload } from "@broccoli/sdk/graphql";
import type { SecurityContext } from "@broccoli/sdk/security";
import type { Task } from "@broccoli/sdk/tasks";

import {
  graphqlBrowserSession,
  perRequest,
  type Resolvers,
  type ResolversTypes,
} from "../../../core/graphql";
import {
  isPeopleSlot,
  requireSandboxCaller,
  type BuildApprovals,
  type SandboxesOverview,
  SANDBOX_REVIEW_RECORD_TYPE,
  SELF_HOSTED_SANDBOX_SLOTS,
  type SandboxService,
  type SandboxSlot,
  type SlotPreparation,
  slotOrigin,
} from "../../../core/sandboxes";
import type { TaskService } from "../../../core/tasks";
import { buildApprovalResolvers } from "./buildApprovalResolvers";

const REFUSALS = ["CONFLICT", "INVALID_INPUT", "NOT_FOUND", "UNAVAILABLE"] as const;
const LIVE_ONLY = "Sandboxes run only on live.";

/** Live's sandboxes as Settings reaches them; null in a sandbox, which has none. */
export type SandboxesOfLive = {
  /** Null where live serves no slot: the owner then sees both slots not set up. */
  service: SandboxService | null;
  /** Live's release, which every new sandbox runs. */
  release: string;
  approvals: BuildApprovals;
  /** Where live has no slot yet but can have one made when its first sandbox is created. */
  preparation?: SlotPreparation;
} | null;

export interface SandboxesOverviewParent {
  release: string;
  lifecycle(): Promise<SandboxesOverview>;
}

export function createResolvers(
  live: SandboxesOfLive,
  tasks: Pick<TaskService, "listMyOpenTasksOnRecords">,
): Resolvers {
  const buildResolvers = buildApprovalResolvers(live?.approvals);
  const service = (): SandboxService => {
    if (!live?.service) throw new ApplicationError("UNAVAILABLE", LIVE_ONLY);
    return live.service;
  };
  const payload = (run: () => Promise<{ sandbox: ResolversTypes["StoredSandbox"] }>) =>
    mutationPayload<ResolversTypes["SandboxPayload"]>(run, REFUSALS);
  const changed = async (ctx: SecurityContext, sandboxId: string) => ({
    sandbox: await service().read(ctx, sandboxId),
  });
  const lifecycle = perRequest((context) => {
    let overview: Promise<SandboxesOverview> | undefined;
    const load = async () => {
      if (!live) throw new ApplicationError("UNAVAILABLE", LIVE_ONLY);
      const ctx = context.getActor();
      if (live.service) return live.service.overview(ctx, context.publicOrigin);
      return notSetUp(ctx, live.release, await context.publicOrigin());
    };
    return { get: () => (overview ??= load()) };
  });

  return {
    ...buildResolvers,
    Query: {
      sandboxes: (_parent, _args, context) => {
        if (!live) throw new ApplicationError("UNAVAILABLE", LIVE_ONLY);
        requireSandboxCaller(context.getActor());
        return { release: live.release, lifecycle: () => lifecycle(context).get() };
      },
      storedSandbox: async (_parent, { id }, context) => {
        if (!live) throw new ApplicationError("UNAVAILABLE", LIVE_ONLY);
        const ctx = context.getActor();
        if (!live.service) {
          requireSandboxCaller(ctx);
          return null;
        }
        try {
          return await live.service.read(ctx, id);
        } catch (error) {
          if (error instanceof ApplicationError && error.code === "NOT_FOUND") return null;
          throw error;
        }
      },
    },
    SandboxesOverview: {
      ...buildResolvers.SandboxesOverview,
      slots: async (overview) =>
        (await overview.lifecycle()).slots.map((slot) => ({
          ...slot,
          readout: readoutWithPreparation(slot.slot, slot.readout, live?.preparation),
        })),
      items: async (overview) => (await overview.lifecycle()).items,
      packages: async (overview) => (await overview.lifecycle()).packages,
      reviewRequests: async (overview, _args, context) =>
        reviewRequestsOf(await overview.lifecycle(), context.getActor(), tasks),
    },
    Mutation: {
      sandboxes: () => ({}),
    },
    SandboxMutations: {
      ...buildResolvers.SandboxMutations,
      createSandbox: (_parent, { input }, context) =>
        payload(async () => {
          const ctx = context.getActor();
          const slot = input.slot ?? "PEOPLE";
          requireSandboxCaller(ctx);
          if (!isPeopleSlot(slot)) {
            throw invalidInput([{ field: "slot", code: "invalid" }]);
          }
          if (live?.preparation?.canPrepare(slot)) {
            requireSandboxCaller(ctx);
            await live.preparation.prepare(slot);
            throw new ApplicationError(
              "UNAVAILABLE",
              "Preparing a place to run the sandbox. This takes about a minute.",
            );
          }
          const { sandboxId } = await service().start(ctx, {
            name: input.name,
            startingData: input.startingData,
            packageIds: input.packageIds ?? [],
            replaceRunId: input.replaceRunId ?? undefined,
            slot,
          });
          return changed(ctx, sandboxId);
        }),
      restartSandbox: (_parent, { input }, context) =>
        payload(async () => {
          const ctx = context.getActor();
          await service().startStored(ctx, {
            sandboxId: input.id,
            packageIds: input.packageIds ?? undefined,
            replaceRunId: input.replaceRunId ?? undefined,
          });
          return changed(ctx, input.id);
        }),
      resetSandbox: (_parent, { id }, context) =>
        payload(async () => {
          const ctx = context.getActor();
          await service().reset(ctx, { sandboxId: id });
          return changed(ctx, id);
        }),
      stopSandbox: (_parent, { id }, context) =>
        payload(async () => {
          const ctx = context.getActor();
          await service().stop(ctx, { sandboxId: id });
          return changed(ctx, id);
        }),
      deleteSandbox: (_parent, { id }, context) =>
        mutationPayload<ResolversTypes["DeleteSandboxPayload"]>(async () => {
          await service().delete(context.getActor(), { sandboxId: id });
          return { sandboxId: id };
        }, REFUSALS),
      openSandbox: (_parent, { id }, context) =>
        mutationPayload<ResolversTypes["OpenSandboxPayload"]>(() => {
          const browser = graphqlBrowserSession(context);
          return browser?.sessionId
            ? service().reviews.open(context.getActor(), {
                ...browser,
                sandboxId: id,
                publicOrigin: context.publicOrigin,
              })
            : service().openTicket(context.getActor(), { sandboxId: id }, context.publicOrigin);
        }, REFUSALS),
    },
  };
}

/** A slot this installation lacks reads as preparable once it can ask for one. */
function readoutWithPreparation(
  slot: SandboxSlot,
  readout: ResolversTypes["SandboxSlotReadout"],
  preparation: SlotPreparation | undefined,
): ResolversTypes["SandboxSlotReadout"] {
  if (readout !== "SLOT_NOT_SET_UP" || !preparation?.canPrepare(slot)) return readout;
  return preparation.isBeingPrepared(slot)
    ? "SLOT_BEING_PREPARED"
    : "SLOT_PREPARED_ON_FIRST_SANDBOX";
}

/** The overview where live serves no slot, behind the same owner gate as the service's. */
function notSetUp(ctx: SecurityContext, release: string, origin: string) {
  requireSandboxCaller(ctx);
  return {
    release,
    slots: SELF_HOSTED_SANDBOX_SLOTS.map((slot) => ({
      slot,
      url: slotOrigin(origin, slot),
      readout: "SLOT_NOT_SET_UP" as const,
      sharedSite: false,
    })),
    items: [],
    packages: [],
  };
}

/** One review request per sandbox that has an open task for the caller, newest first. */
async function reviewRequestsOf(
  { items }: SandboxesOverview,
  ctx: SecurityContext,
  tasks: Pick<TaskService, "listMyOpenTasksOnRecords">,
) {
  if (items.length === 0) return [];
  const open = await tasks.listMyOpenTasksOnRecords(
    ctx,
    SANDBOX_REVIEW_RECORD_TYPE,
    items.map(({ id }) => id),
  );
  return items
    .flatMap((sandbox) => {
      const task = newestTask(open.get(sandbox.id) ?? []);
      return task ? [{ id: task.id, sandbox, requestedAt: task.createdAt }] : [];
    })
    .sort((left, right) => right.requestedAt.getTime() - left.requestedAt.getTime());
}

/** The task that asked for review last, when a sandbox has several. */
function newestTask(tasks: readonly Task[]): Task | undefined {
  return tasks.reduce<Task | undefined>(
    (newest, task) => (!newest || task.createdAt > newest.createdAt ? task : newest),
    undefined,
  );
}
