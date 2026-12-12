import type { MenuIcon } from "@getbroccoli/sdk/module";
import {
  AppWindow,
  Book,
  Briefcase,
  Buildings,
  Bug,
  CalendarBlank,
  ChartBar,
  ChatCircle,
  Clock,
  Flag,
  Folder,
  type Icon,
  Kanban,
  Laptop,
  Lightbulb,
  ListChecks,
  Package,
  Receipt,
  Target,
  Ticket,
  Truck,
  Wrench,
} from "@phosphor-icons/react";

const icons: Record<MenuIcon, Icon> = {
  kanban: Kanban,
  "list-checks": ListChecks,
  folder: Folder,
  briefcase: Briefcase,
  calendar: CalendarBlank,
  clock: Clock,
  receipt: Receipt,
  package: Package,
  truck: Truck,
  laptop: Laptop,
  ticket: Ticket,
  bug: Bug,
  book: Book,
  lightbulb: Lightbulb,
  target: Target,
  buildings: Buildings,
  wrench: Wrench,
  chat: ChatCircle,
  chart: ChartBar,
  flag: Flag,
};

/** The icon for a module's sidebar entry. */
export function menuIconOf(icon: string | null | undefined): Icon {
  return icon && Object.hasOwn(icons, icon) ? icons[icon as MenuIcon] : AppWindow;
}
