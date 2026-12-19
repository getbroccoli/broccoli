import type { CustomFieldDeclaration } from "@getbroccoli/sdk/customFields";

import { CATEGORY } from "../domain";
import { ASSET_RECORD_TYPE } from "./names";

type Category = keyof typeof CATEGORY;

let position = 0;

/** One field an asset shows while its model is of `category`. */
function field(
  category: Category,
  name: string,
  label: string,
  type: "text" | "number" | "choice" = "text",
  options?: readonly string[],
): CustomFieldDeclaration {
  position += 1;
  return {
    id: `inventory.${name}`,
    on: ASSET_RECORD_TYPE,
    type,
    label,
    position,
    ...(options && {
      options: options.map((option, index) => ({
        id: option.toLowerCase(),
        label: option,
        position: index + 1,
      })),
    }),
    shownWhen: { field: "category", values: [CATEGORY[category]] },
  };
}

/** The fields each seeded category brings to its assets. */
export const ASSET_CUSTOM_FIELDS: readonly CustomFieldDeclaration[] = [
  field("ELECTRONIC_DEVICE", "operatingSystem", "Operating system", "choice", [
    "macOS",
    "Windows",
    "Linux",
    "iOS",
    "Android",
    "ChromeOS",
    "Other",
  ]),
  field("VEHICLE", "vin", "VIN"),
  field("VEHICLE", "registration", "Registration"),
  field("VEHICLE", "modelYear", "Model year", "number"),
  field("VEHICLE", "fuel", "Fuel", "choice", ["Petrol", "Diesel", "Hybrid", "Electric", "Other"]),
  field("VEHICLE", "insurer", "Insurer"),
  field("VEHICLE", "insurerContact", "Insurer contact"),
  field("VEHICLE", "policyNumber", "Policy number"),
  field("UNIFORM_AND_WORKWEAR", "uniformType", "Type"),
  field("UNIFORM_AND_WORKWEAR", "size", "Size"),
  field("SOFTWARE_LICENCE", "version", "Version"),
  field("SOFTWARE_LICENCE", "link", "Link"),
];
