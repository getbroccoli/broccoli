import { z } from "zod";
import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import { type Connection, type Orm, type PageArgs, paginate } from "@getbroccoli/sdk/db";

import { type ModuleBuild, moduleBuildsRepository, readReleaseOverview } from "../db";
import type { SandboxBuild } from "../domain";
import {
  type EffectiveLiveBuild,
  LiveBuildRefused,
  type LiveImage,
  matchesBaseline,
  projectEffectiveLiveBuild,
  verifiedBuildOf,
} from "./buildBaseline";
import {
  readReleasePreflight,
  type ReleaseCapability,
  RELEASE_UNAVAILABLE,
} from "./buildReleasePreflight";

/** Owner readback keeps current confirmed provenance separate from the newest attempt. */
export interface BuildReleaseReadback {
  confirmed: ModuleBuild | null;
  liveBuild: SandboxBuild | null;
  requireLiveBuild(): SandboxBuild;
  attempt: ModuleBuild | null;
  refusal: string | null;
  pages: (Connection<ModuleBuild> | Error)[];
}

export interface BuildReleaseReadbackOptions {
  pages?: readonly PageArgs[];
  eligibility?: boolean;
  includeAttempt?: boolean;
}

export async function readBuildRelease(
  {
    orm,
    image,
    releaseCapability,
    logger,
  }: { orm: Orm; image: LiveImage; releaseCapability?: ReleaseCapability; logger: Logger },
  { pages = [], eligibility = true, includeAttempt = true }: BuildReleaseReadbackOptions = {},
): Promise<BuildReleaseReadback> {
  const preflight = eligibility
    ? await readReleasePreflight(image.releaseIdentity, releaseCapability)
    : { refusal: null };
  const {
    latest,
    attempt,
    pages: history,
  } = await readReleaseOverview(orm, {
    includeAttempt: includeAttempt || eligibility,
    readPages: (db) => Promise.all(pages.map((page) => pageOrInputError(db, page))),
  });
  const live = projectOverview(image, latest);
  if ("error" in preflight) {
    logger.warn({ outcome: "PREFLIGHT_FAILED" }, "Build release eligibility check failed");
  }
  const capabilityRefusal = "error" in preflight ? RELEASE_UNAVAILABLE : preflight.refusal;
  const confirmed = live instanceof LiveBuildRefused ? null : latest;
  const refusal = capabilityRefusal ?? (live instanceof LiveBuildRefused ? live.message : null);
  return {
    confirmed,
    liveBuild: live instanceof LiveBuildRefused ? null : live.build,
    requireLiveBuild() {
      if (live instanceof LiveBuildRefused) throw live;
      return live.build;
    },
    attempt,
    refusal,
    pages: history,
  };
}

export function readPublishAttemptPage(orm: Orm, page: PageArgs) {
  return paginate(page, {
    order: { field: "APPROVED_AT", direction: "DESC" },
    keysetValues: { APPROVED_AT: z.tuple([z.iso.datetime(), z.uuid()]) },
    fetch: async ({ limit, after }) => {
      const rows = await moduleBuildsRepository(orm).approvals(
        limit,
        after ? { approvedAt: new Date(after[0]), id: after[1] } : undefined,
      );
      return rows.map((node) => ({ node, values: [node.approvedAt.toISOString(), node.id] }));
    },
  });
}

export function releaseTargetRefusal(
  approval: Pick<ModuleBuild, "build" | "buildDigest" | "baseReleasedBuildId" | "baseBuildDigest">,
  live: EffectiveLiveBuild,
): string | null {
  const target = verifiedBuildOf(approval);
  if (!target) {
    return "This approval doesn’t match the build it records. Run a new sandbox test and approve that build.";
  }
  if (
    target.releaseIdentity !== live.build.releaseIdentity ||
    !matchesBaseline(approval, live.baseline)
  ) {
    return "Live’s build has changed. Run and approve the build again.";
  }
  return null;
}

function projectOverview(image: LiveImage, latest: ModuleBuild | null) {
  try {
    return projectEffectiveLiveBuild(image, latest);
  } catch (error) {
    if (error instanceof LiveBuildRefused) return error;
    throw error;
  }
}

async function pageOrInputError(orm: Orm, page: PageArgs) {
  try {
    return await readPublishAttemptPage(orm, page);
  } catch (error) {
    if (error instanceof ApplicationError && error.code === "INVALID_INPUT") return error;
    throw error;
  }
}
