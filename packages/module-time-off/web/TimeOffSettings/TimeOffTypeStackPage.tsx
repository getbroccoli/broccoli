import { useNavigate, useParams, useRouter, useRouterState } from "@getbroccoli/web-sdk/router";

import { TimeOffTypeStack } from "./TimeOffTypeStack";

/** One time off type's panel, over Settings' Time off page. */
export function TimeOffTypeStackPage() {
  // Typed here, not by the app's router, so the module also checks on its own.
  const { timeOffTypeId }: { timeOffTypeId: string } = useParams({
    from: "/_authenticated/settings/time-off/$timeOffTypeId",
  });
  const navigate = useNavigate();
  const router = useRouter();
  const locationKey = useRouterState({
    select: ({ resolvedLocation }) => resolvedLocation?.state.__TSR_key,
  });
  return (
    <TimeOffTypeStack
      key={timeOffTypeId}
      timeOffTypeId={timeOffTypeId}
      onClose={() => {
        // A pending route can leave this panel mounted until its session check finishes.
        if (router.latestLocation.state.__TSR_key !== locationKey) return;
        void navigate({ to: "/settings/time-off" });
      }}
    />
  );
}
