import { createFileRoute, Outlet, stripSearchParams } from "@tanstack/react-router";

import {
  CustomFieldSettings,
  DEFAULT_CUSTOM_FIELDS_SEARCH,
  customFieldsSearch,
} from "@/features/settings";

export const Route = createFileRoute("/_authenticated/settings/custom-fields")({
  validateSearch: customFieldsSearch,
  search: { middlewares: [stripSearchParams(DEFAULT_CUSTOM_FIELDS_SEARCH)] },
  component: () => (
    <>
      <CustomFieldSettings />
      {/* One field, or a new one, opens over the list. */}
      <Outlet />
    </>
  ),
});
