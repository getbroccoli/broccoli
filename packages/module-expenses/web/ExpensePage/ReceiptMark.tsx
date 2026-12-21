/** The "From receipt" badge of a field the last reading filled and nobody changed since. */
export function Mark({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <span className="w-fit rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
      {text}
    </span>
  );
}

export function Note({ text }: { text: string | null }) {
  if (!text) return null;
  return <p className="text-xs text-muted-foreground">{text}</p>;
}
