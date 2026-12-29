import { Check, type Icon, X } from "@phosphor-icons/react";
import { useId } from "react";
import { cn } from "@getbroccoli/web-sdk/ui";

type Props = {
  icon: Icon;
  title: string;
  hint: string;
  gives: string[];
  /** The one thing this setup does not do. */
  lacks: string;
  selected: boolean;
  onSelect: () => void;
};

/** One way to keep documents, as a radio card with what it gives and what it lacks. */
export function SetupCard({ icon: Icon, title, hint, gives, lacks, selected, onSelect }: Props) {
  const id = useId();
  return (
    <label
      className={cn(
        "flex cursor-pointer flex-col rounded-2xl border bg-card p-5 transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
        selected ? "border-foreground ring-1 ring-foreground" : "border-border",
      )}
    >
      <span className="flex items-center justify-between">
        <span className="flex size-10 items-center justify-center rounded-xl bg-muted">
          <Icon size={20} aria-hidden />
        </span>
        <input
          type="radio"
          name="document-setup"
          checked={selected}
          aria-labelledby={`${id}-title`}
          aria-describedby={`${id}-hint ${id}-points`}
          onChange={onSelect}
          className="size-4 accent-foreground outline-none"
        />
      </span>
      <span id={`${id}-title`} className="mt-4 text-[17px] font-semibold tracking-tight">
        {title}
      </span>
      <span id={`${id}-hint`} className="text-sm text-muted-foreground">
        {hint}
      </span>
      <span
        id={`${id}-points`}
        className="mt-4 flex flex-col gap-1.5 border-t border-border pt-3.5 text-sm"
      >
        {gives.map((point) => (
          <span key={point} className="flex items-start gap-2">
            <Check weight="bold" size={14} aria-hidden className="mt-[3px] shrink-0 text-brand" />
            {point}
          </span>
        ))}
        <span className="flex items-start gap-2 text-muted-foreground">
          <X weight="bold" size={14} aria-hidden className="mt-[3px] shrink-0" />
          {lacks}
        </span>
      </span>
    </label>
  );
}
