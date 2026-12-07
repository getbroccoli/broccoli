import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { DepartmentStack } from "@/features/settings";

export const Route = createFileRoute("/_authenticated/settings/departments/$departmentId")({
  component: function DepartmentStackPage() {
    const { departmentId } = Route.useParams();
    const navigate = useNavigate();
    return (
      <DepartmentStack
        departmentId={departmentId}
        onClose={() => void navigate({ to: "/settings/departments" })}
      />
    );
  },
});
