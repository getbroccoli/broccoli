import type { StudioQuery } from "@/__generated__/graphql";

import { AutoPublishSwitch } from "./AutoPublishSwitch";
import { LiveCopySwitch } from "./LiveCopySwitch";
import { TIME } from "./moment";
import { PreviewCard } from "./PreviewCard";
import { studioCard } from "./studioCard";
import type { PublishValues } from "./useStudioPublish";
import { useTryPreview } from "./useTryPreview";

type Overview = NonNullable<StudioQuery["sandboxes"]>;

type Props = {
  overview: Overview;
  /** The owner's name, whose agent the auto-publish switch names. */
  personName: string;
  /** Whether every fresh preview starts from a copy of live's records. */
  liveCopy: boolean;
  dismissedAttemptId: string | null;
  unreachable: boolean;
  onPublish: (values: PublishValues) => void;
  onUndo: () => void;
  onDismiss: () => void;
};

/** The Studio tab: auto-publish, live copy, the preview card, and what Try it does with the preview. */
export function StudioTab({
  overview,
  personName,
  liveCopy,
  dismissedAttemptId,
  unreachable,
  onPublish,
  onUndo,
  onDismiss,
}: Props) {
  const tried = useTryPreview();
  const now = new Date();
  const card = studioCard(overview, now, dismissedAttemptId);
  const attempt =
    card.attemptId && overview.lastPublishAttempt?.id === card.attemptId
      ? overview.lastPublishAttempt
      : null;
  const preview = overview.preview;
  const publishValues: PublishValues | null =
    preview?.runId && preview.version
      ? {
          sandboxId: preview.sandbox.id,
          runId: preview.runId,
          buildDigest: preview.buildDigest,
          version: preview.version,
          time: TIME.format(new Date(preview.readyAt ?? preview.sandbox.lastUsedAt)),
        }
      : null;

  return (
    <div className="flex flex-col gap-4">
      <AutoPublishSwitch personName={personName} autoPublish={overview.autoPublish} />
      <LiveCopySwitch liveCopy={liveCopy} />
      <PreviewCard
        card={card}
        attempt={attempt}
        autoPublish={overview.autoPublish}
        liveVersion={overview.activeRelease?.version ?? null}
        unreachable={unreachable}
        busy={tried.opening}
        onTryIt={() => preview && void tried.tryIt(preview)}
        onPublish={() => publishValues && onPublish(publishValues)}
        onDismiss={onDismiss}
        onUndo={onUndo}
      />
      {tried.error && (
        <p role="alert" className="text-sm text-destructive wrap-anywhere">
          {tried.error}
        </p>
      )}
    </div>
  );
}
