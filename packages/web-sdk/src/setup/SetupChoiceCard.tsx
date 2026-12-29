import { Check, type Icon, X } from "@phosphor-icons/react";
import { useId } from "react";

import { cn } from "../ui";

interface SetupChoiceCardProps {
  /** The radio group the card belongs to. */
  name: string;
  icon: Icon;
  title: string;
  hint: string;
  gives: string[];
  /** The one thing this choice does not do. */
  lacks?: string;
  /** Shows only the title and hint on a phone, where several long cards push the button away. */
  shortOnPhone?: boolean;
  selected: boolean;
  onSelect: () => void;
}

/** One way through a setup, as a radio card with what it gives and what it lacks. */
export function SetupChoiceCard(props: SetupChoiceCardProps) {
  const { icon: Icon, lacks, selected, shortOnPhone } = props;
  const id = useId();
  return (
    <label
      className={cn(
        "flex cursor-pointer flex-col rounded-2xl border bg-card p-5 transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
        selected ? "border-foreground ring-1 ring-foreground" : "border-border",
        shortOnPhone && "max-md:p-4",
      )}
    >
      <span className="flex items-center justify-between">
        <span className="flex size-10 items-center justify-center rounded-xl bg-muted">
          <Icon size={20} aria-hidden />
        </span>
        <input
          type="radio"
          name={props.name}
          checked={selected}
          aria-labelledby={`${id}-title`}
          aria-describedby={`${id}-hint ${id}-points`}
          onChange={props.onSelect}
          className="size-4 accent-foreground outline-none"
        />
      </span>
      <span id={`${id}-title`} className="mt-4 text-[17px] font-semibold tracking-tight">
        {props.title}
      </span>
      <span id={`${id}-hint`} className="text-sm text-muted-foreground">
        {props.hint}
      </span>
      <span
        id={`${id}-points`}
        className={cn(
          "mt-4 flex flex-col gap-1.5 border-t border-border pt-3.5 text-sm",
          shortOnPhone && "max-md:hidden",
        )}
      >
        {props.gives.map((point) => (
          <span key={point} className="flex items-start gap-2">
            <Check weight="bold" size={14} aria-hidden className="mt-[3px] shrink-0 text-brand" />
            {point}
          </span>
        ))}
        {lacks && (
          <span className="flex items-start gap-2 text-muted-foreground">
            <X weight="bold" size={14} aria-hidden className="mt-[3px] shrink-0" />
            {lacks}
          </span>
        )}
      </span>
    </label>
  );
}
