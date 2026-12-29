import { Button } from "@getbroccoli/web-sdk/ui";

type Props = { title: string; text: string; action: string; onOpen: () => void };

/** On Done, a card that leads to the way of setting up that was not taken. */
export function OtherWay({ title, text, action, onOpen }: Props) {
  return (
    <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border px-4 py-3.5 shadow-xs">
      <div className="min-w-0 flex-1 max-md:basis-full">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{text}</p>
      </div>
      <Button type="button" variant="outline" className="max-md:h-11" onClick={onOpen}>
        {action}
      </Button>
    </section>
  );
}
