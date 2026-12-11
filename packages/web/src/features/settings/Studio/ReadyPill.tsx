import { t } from "@/i18n";

type Props = {
  /** Greyed, as on the empty example of the card. */
  ghost?: boolean;
};

/** The ready card's pill; also on the examples of it. */
export function ReadyPill({ ghost = false }: Props) {
  return (
    <span
      className={
        ghost
          ? "rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
          : "rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-medium text-blue-800"
      }
    >
      {t("studio.card.ready.pill")}
    </span>
  );
}
