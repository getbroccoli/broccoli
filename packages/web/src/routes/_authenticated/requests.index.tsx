import { createFileRoute } from "@tanstack/react-router";

import { RequestsPage } from "@/features/processes";

export const Route = createFileRoute("/_authenticated/requests/")({
  component: RequestsPage,
});
