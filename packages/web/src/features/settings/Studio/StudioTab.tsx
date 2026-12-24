import { ChatTeardrop } from "@phosphor-icons/react";

import type { StudioQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { FirstChange } from "./FirstChange";
import { PreviewCard } from "./PreviewCard";
import { studioCard } from "./studioCard";
import { StudioIntro } from "./StudioIntro";
import { usePreview } from "./usePreview";
import { type PublishValues, publishValuesOf } from "./useStudioPublish";

type Overview = NonNullable<StudioQuery["sandboxes"]>;

type Props = {
  overview: Overview;
  /** The owner's name. */
  personName: string;
  /** Whether the owner's agent can sign in, with a connection or a token. */
  connected: boolean;
  selfHosted: boolean;
  dismissedAttemptId: string | null;
  publishRequested: boolean;
  unreachable: boolean;
  onPublish: (values: PublishValues) => void;
  onDismiss: () => void;
};

/** The Studio tab: what to ask the agent for (or how to connect it), or the preview card and what Preview does with it. */
export function StudioTab({
  overview,
  personName,
  connected,
  selfHosted,
  dismissedAttemptId,
  publishRequested,
  unreachable,
  onPublish,
  onDismiss,
}: Props) {
  const previewed = usePreview();
  const card = studioCard(overview, new Date(), dismissedAttemptId, publishRequested);
  // Undo ends every agent's sign-in, so a half-built preview waits for one to connect again.
  if (!connected && (card.kind === "none" || card.kind === "working")) {
    return <StudioIntro selfHosted={selfHosted} />;
  }
  if (card.kind === "none") {
    return <FirstChange personName={personName} title={card.message ?? ""} />;
  }
  const attempt =
    card.attemptId && overview.lastPublishAttempt?.id === card.attemptId
      ? overview.lastPublishAttempt
      : null;
  const { preview } = overview;
  const publishValues = publishValuesOf(overview);

  return (
    <div className="flex max-w-[1100px] flex-col gap-4">
      <PreviewCard
        card={card}
        attempt={attempt}
        liveVersion={overview.activeRelease?.version ?? null}
        unreachable={unreachable}
        busy={previewed.opening}
        onPreview={() => preview && void previewed.openPreview(preview)}
        onPublish={() => publishValues && onPublish(publishValues)}
        onDismiss={onDismiss}
      />
      {previewed.error && (
        <p role="alert" className="text-sm text-destructive wrap-anywhere">
          {previewed.error}
        </p>
      )}
      {(card.kind === "ready" || card.kind === "published") && (
        <p className="mt-2 flex items-center gap-2.5 text-sm text-muted-foreground">
          <ChatTeardrop size={16} aria-hidden className="shrink-0" />
          {card.kind === "ready" ? t("studio.card.next") : t("studio.card.live.more")}
        </p>
      )}
    </div>
  );
}
