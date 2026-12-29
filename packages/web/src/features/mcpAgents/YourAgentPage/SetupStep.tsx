import type { ReactNode } from "react";

type Props = {
  number: number;
  title: string;
  description?: string;
  /** What to use in this step, under its text. */
  children?: ReactNode;
};

/** One numbered step of setting up an agent, inside an ordered list. */
export function SetupStep({ number, title, description, children }: Props) {
  return (
    <li className="flex gap-3.5">
      <span
        aria-hidden
        className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-semibold text-brand-deep"
      >
        {number}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5 pt-0.5 text-sm">
        <div className="flex flex-col gap-1">
          <p className="font-semibold">{title}</p>
          {description && <p className="text-muted-foreground">{description}</p>}
        </div>
        {children}
      </div>
    </li>
  );
}
