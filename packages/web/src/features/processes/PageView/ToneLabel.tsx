import { cn, type StatusTone } from "@getbroccoli/web-sdk/ui";

const TONE_CLASSES: Record<StatusTone, { dot: string; text: string }> = {
  POSITIVE: { dot: "bg-emerald-500", text: "text-emerald-700" },
  PENDING: { dot: "bg-amber-500", text: "text-amber-700" },
  NEGATIVE: { dot: "bg-red-500", text: "text-red-700" },
  NEUTRAL: { dot: "bg-muted-foreground/40", text: "" },
};

type Props = { label: string; tone?: StatusTone | null };

/** A choice's label after a dot in its tone's colour, as a table's status cell; plain without a tone. */
export function ToneLabel({ label, tone }: Props) {
  if (!tone) return label;
  const classes = TONE_CLASSES[tone];
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", classes.text)}>
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", classes.dot)} />
      <span className="truncate">{label}</span>
    </span>
  );
}
