import { vi } from "vitest";

import {
  developerAgent,
  availableReleaseCapability,
  expect,
  publishingAgent,
  readyRun,
  sandboxClient,
  sandboxTest,
  testLiveImage,
} from "#test/support";
import { createBuildApprovals } from "../../../core/sandboxes";

sandboxTest(
  "lists sandbox_publish only for an agent with the publish scope",
  async ({ live, orm }) => {
    const agent = await sandboxClient(live, live.agent);
    const ctx = publishingAgent(orm, live.owner, live.agent.agentConnection!.id);
    const publisher = await sandboxClient(live, ctx);

    const agentTools = await agent.listTools();
    const publisherTools = await publisher.listTools();

    expect(agentTools.tools.map(({ name }) => name)).not.toContain("sandbox_publish");
    expect(publisherTools.tools.map(({ name }) => name)).toContain("sandbox_publish");
  },
);

sandboxTest(
  "sandbox_publish requests one live stop when the agent publishes the same ready preview twice",
  async ({ live, orm, seed }) => {
    await seed.employee({ userId: live.owner.user!.userId });
    const { input, service } = await readyRun(live);
    const stopAfterRelease = vi.fn();
    const ctx = publishingAgent(orm, live.owner, live.agent.agentConnection!.id);
    const agent = await sandboxClient(live, ctx, service, { stopAfterRelease });
    const review = await agent.callTool({
      name: "sandbox_request_review",
      arguments: { sandboxId: input.sandboxId, note: "Adds expense approvals." },
    });
    expect(review.structuredContent).toMatchObject({ restartingOnLiveCopy: false });

    const publish = () => agent.callTool({ name: "sandbox_publish", arguments: input });
    const published = await publish();

    const { attempt } = await createBuildApprovals(live.dependencies).releaseReadback(live.owner);
    expect(attempt).toMatchObject({ testedInRun: input.runId });
    expect.soft(stopAfterRelease).toHaveBeenCalledExactlyOnceWith({
      buildId: attempt!.id,
      releaseId: attempt!.releaseId,
    });
    expect
      .soft(published.structuredContent)
      .toEqual({ attemptId: attempt!.releaseId, created: true });

    const repeated = await publish();

    expect
      .soft(repeated.structuredContent)
      .toEqual({ attemptId: attempt!.releaseId, created: false });
    expect(stopAfterRelease).toHaveBeenCalledTimes(1);
  },
);

sandboxTest(
  "sandbox_publish answers not found for another person's ready preview",
  async ({ live, orm, seed }) => {
    const developer = await developerAgent(live, seed);
    const { input, service } = await readyRun({ ...live, owner: developer, agent: developer });
    await live.dependencies.transact((tx) => service.requestReview(developer, tx, input));
    const ctx = publishingAgent(orm, live.owner, live.agent.agentConnection!.id);
    const agent = await sandboxClient(live, ctx, service);

    const answer = await agent.callTool({ name: "sandbox_publish", arguments: input });

    expect(answer).toMatchObject({
      isError: true,
      _meta: { "broccoli/errorCode": "NOT_FOUND" },
      content: [{ type: "text", text: "This sandbox doesn't exist." }],
    });
    const { attempt } = await createBuildApprovals(live.dependencies).releaseReadback(live.owner);
    expect(attempt).toBeNull();
  },
);

sandboxTest(
  "sandbox_publish answers not found for another person's preview the owner is already publishing",
  async ({ live, orm, seed }) => {
    const developer = await developerAgent(live, seed);
    const { input, service } = await readyRun({ ...live, owner: developer, agent: developer });
    await live.dependencies.transact((tx) => service.requestReview(developer, tx, input));
    const approvals = createBuildApprovals({
      ...live.dependencies,
      ...testLiveImage,
      releaseCapability: availableReleaseCapability(live.dependencies.transact),
    });
    expect((await approvals.publishVersion(live.owner, input)).created).toBe(true);
    const ctx = publishingAgent(orm, live.owner, live.agent.agentConnection!.id);
    const agent = await sandboxClient(live, ctx, service);

    const answer = await agent.callTool({ name: "sandbox_publish", arguments: input });

    expect(answer).toMatchObject({
      isError: true,
      _meta: { "broccoli/errorCode": "NOT_FOUND" },
      content: [{ type: "text", text: "This sandbox doesn't exist." }],
    });
  },
);

sandboxTest(
  "sandbox_publish does not return another preview's pending publish for the agent's own sandbox",
  async ({ live, orm, seed }) => {
    const developer = await developerAgent(live, seed);
    const preview = await readyRun({ ...live, owner: developer, agent: developer });
    await live.dependencies.transact((tx) =>
      preview.service.requestReview(developer, tx, preview.input),
    );
    const approvals = createBuildApprovals({
      ...live.dependencies,
      ...testLiveImage,
      releaseCapability: availableReleaseCapability(live.dependencies.transact),
    });
    expect((await approvals.publishVersion(live.owner, preview.input)).created).toBe(true);
    await live.end(preview.input.runId);
    const own = await readyRun(live);
    await live.dependencies.transact((tx) => own.service.requestReview(live.agent, tx, own.input));
    const ctx = publishingAgent(orm, live.owner, live.agent.agentConnection!.id);
    const agent = await sandboxClient(live, ctx, own.service);

    const answer = await agent.callTool({
      name: "sandbox_publish",
      arguments: { ...preview.input, sandboxId: own.input.sandboxId },
    });

    expect(answer).toMatchObject({ isError: true, _meta: { "broccoli/errorCode": "CONFLICT" } });
  },
);

sandboxTest(
  "sandbox_publish reports a conflict when the agent has not marked the preview ready",
  async ({ live, orm }) => {
    const { input, service } = await readyRun(live);
    const ctx = publishingAgent(orm, live.owner, live.agent.agentConnection!.id);
    const agent = await sandboxClient(live, ctx, service);

    const answer = await agent.callTool({ name: "sandbox_publish", arguments: input });

    const { attempt } = await createBuildApprovals(live.dependencies).releaseReadback(live.owner);
    expect(attempt).toBeNull();
    expect(answer).toMatchObject({
      isError: true,
      _meta: { "broccoli/errorCode": "CONFLICT" },
      content: [
        {
          type: "text",
          text: "This preview isn't marked ready at that run and build. In sandbox_status, wait until run.state is READY; if readyDigest isn't the build you tested, call sandbox_request_review. Then pass run.runId as runId and readyDigest as buildDigest.",
        },
      ],
    });
  },
);
