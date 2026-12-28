import { useViewer } from "@getbroccoli/web-sdk/people";
import { Link } from "@getbroccoli/web-sdk/router";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@getbroccoli/web-sdk/ui";
import { GearSix } from "@phosphor-icons/react";

import { t } from "./i18n";
import { timeOffSettingsLinks } from "./timeOffSettingsLinks";

/** A gear that opens the company settings behind time off; nothing for who may open none of them. */
export function TimeOffSettingsMenu() {
  const links = timeOffSettingsLinks(useViewer().operations);
  if (links.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("timeOff.settings")}
            className="relative pointer-coarse:after:absolute pointer-coarse:after:-inset-2"
          />
        }
      >
        <GearSix aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto">
        {links.map(({ to, label }) => (
          <DropdownMenuItem key={to} render={<Link to={to} />}>
            {label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
