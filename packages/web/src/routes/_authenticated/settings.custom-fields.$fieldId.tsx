import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { CustomFieldStack } from "@/features/settings";

export const Route = createFileRoute("/_authenticated/settings/custom-fields/$fieldId")({
  component: function CustomFieldStackPage() {
    const { fieldId } = Route.useParams();
    const navigate = useNavigate();
    const search = Route.useSearch();
    return (
      <CustomFieldStack
        fieldId={fieldId}
        onClose={() => void navigate({ to: "/settings/custom-fields", search })}
      />
    );
  },
});
