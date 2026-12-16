import { CaretDown } from "@phosphor-icons/react";
import { Button, cn, Popover, PopoverContent, PopoverTrigger } from "@getbroccoli/web-sdk/ui";
import { type KeyboardEvent, useState } from "react";

import { t } from "@/i18n";

import type { usePersonalListViews } from "../usePersonalListViews";
import { ListViewForm } from "./ListViewForm";

type Props = {
  personal: ReturnType<typeof usePersonalListViews>;
  activeSlug: string | null;
};

/** The phone-width collapsed view row: a dropdown of every view followed by New view…. */
export function ListViewPhoneMenu({ personal, activeSlug }: Props) {
  const [open, setOpen] = useState(false);
  const form = personal.form?.anchor === "phone" ? personal.form : null;
  const active = personal.tabs.find(({ slug }) => slug === activeSlug);
  return (
    <Popover
      open={open || form !== null}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) personal.closeForm();
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11 max-w-full min-w-0 md:min-h-7"
            aria-label={`${t("processes.list.views")}: ${active?.name ?? ""}`}
          />
        }
      >
        <span className="max-w-48 truncate">{active?.name}</span>
        <CaretDown aria-hidden />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 max-w-[calc(100vw-2rem)] p-1">
        {form ? (
          <div className="p-1.5">
            <ListViewForm
              form={form}
              onNameChange={personal.setFormName}
              onSubmit={() => {
                void personal.submitForm().then((saved) => {
                  if (saved) setOpen(false);
                });
              }}
              onCancel={() => {
                personal.closeForm();
                setOpen(false);
              }}
            />
          </div>
        ) : (
          <div
            role="menu"
            className="flex max-h-72 flex-col overflow-y-auto"
            onKeyDown={(event) => moveFocus(event)}
          >
            {personal.tabs.map((tab) => (
              <PhoneItem
                key={tab.slug}
                active={tab.slug === activeSlug}
                onClick={() => {
                  personal.changeView(tab.slug);
                  setOpen(false);
                }}
              >
                {tab.name}
              </PhoneItem>
            ))}
            <div className="my-1 h-px bg-border" />
            <PhoneItem onClick={() => personal.openNewView("phone")}>
              {t("processes.list.newViewEllipsis")}
            </PhoneItem>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function PhoneItem({
  active,
  onClick,
  children,
}: {
  active?: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      className={cn(
        "flex min-h-11 items-center rounded-md px-2 text-left text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
        active && "bg-muted font-medium",
      )}
    >
      <span className="min-w-0 truncate">{children}</span>
    </button>
  );
}

function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
  if (items.length === 0) return;
  event.preventDefault();
  const at = items.indexOf(document.activeElement as HTMLButtonElement);
  const step = event.key === "ArrowDown" ? 1 : -1;
  const next = at < 0 ? 0 : (at + step + items.length) % items.length;
  items[next]?.focus();
}
