import { createFileRoute } from "@tanstack/react-router";

import { HolidaysPage } from "@/features/holidays";

export const Route = createFileRoute("/_authenticated/holidays")({
  component: HolidaysPage,
});
