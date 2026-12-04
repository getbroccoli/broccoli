import type { ComponentRenderProps } from "@json-render/react";
import { Button } from "@broccoli/web-sdk/ui";

type Props = { label: string; variant?: "primary" | "secondary" };

/** A button that gives its `press` event, such as the step's result. */
export function ButtonPart({ element, emit }: ComponentRenderProps<Props>) {
  const { label, variant = "primary" } = element.props;
  return (
    <Button
      type="button"
      size="lg"
      variant={variant === "primary" ? "default" : "outline"}
      className="w-full sm:w-fit sm:px-4"
      onClick={() => emit("press")}
    >
      {label}
    </Button>
  );
}
