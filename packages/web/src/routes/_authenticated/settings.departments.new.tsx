import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { DepartmentStack } from "@/features/settings";

export const Route = createFileRoute("/_authenticated/settings/departments/new")({
  component: function NewDepartmentPage() {
    const navigate = useNavigate();
    return (
      <DepartmentStack
        departmentId={null}
        onClose={() => void navigate({ to: "/settings/departments" })}
      />
    );
  },
});
