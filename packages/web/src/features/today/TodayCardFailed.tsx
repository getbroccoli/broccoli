import { Card } from "@getbroccoli/web-sdk/ui";

import { ModulePartFailed } from "@/lib/modules";

type Props = {
  /** The name of the module whose card did not load. */
  title: string;
};

/** The card in place of a module's own that did not load. */
export function TodayCardFailed({ title }: Props) {
  return (
    <Card title={title}>
      <ModulePartFailed title={title} />
    </Card>
  );
}
