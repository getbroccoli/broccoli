type Props = {
  label: string;
  /** Whether what the button reveals is showing. */
  expanded: boolean;
  onClick: () => void;
};

/** A quiet button in the connect card's foot that reveals another way to connect. */
export function FootLink({ label, expanded, onClick }: Props) {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      onClick={onClick}
      className="rounded-sm underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 max-sm:min-h-11"
    >
      {label}
    </button>
  );
}
