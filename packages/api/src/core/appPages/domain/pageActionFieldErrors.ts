import type { FieldError } from "@getbroccoli/sdk";
import type { z } from "zod";

/**
 * The field errors a page action's schema refusal names: each issue's path joined with dots,
 * `valuesJson` for the whole input. A union that takes one field per save names the field inside
 * the one branch whose keys match, not the whole input. An issue parsed to no message has none.
 */
export function fieldErrorsOf(issues: readonly z.core.$ZodIssue[]): FieldError[] {
  return fieldErrorsAt(issues, []);
}

function fieldErrorsAt(
  issues: readonly z.core.$ZodIssue[],
  prefix: readonly PropertyKey[],
): FieldError[] {
  return issues.flatMap((issue) => {
    const path = [...prefix, ...issue.path];
    const branch = issue.code === "invalid_union" ? oneKeyMatchingBranch(issue.errors) : undefined;
    return branch
      ? fieldErrorsAt(branch, path)
      : [
          {
            field: path.join(".") || "valuesJson",
            code: issue.code,
            ...(issue.message && { message: issue.message }),
          },
        ];
  });
}

/** The union branch whose keys match the input, when exactly one does; none when none or several do. */
function oneKeyMatchingBranch(
  branches: readonly (readonly z.core.$ZodIssue[])[],
): readonly z.core.$ZodIssue[] | undefined {
  const keyMatching = branches.filter(
    (branch) => !branch.some((issue) => issue.code === "unrecognized_keys"),
  );
  return keyMatching.length === 1 ? keyMatching[0] : undefined;
}
