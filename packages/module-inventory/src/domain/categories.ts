/**
 * The seeded asset categories' ids, fixed so the seed migration and the custom fields shown for a
 * category name the same rows.
 */
export const CATEGORY = {
  ELECTRONIC_DEVICE: "c644eef3-1679-48eb-83f7-9baf79e9a004",
  OFFICE_EQUIPMENT: "86f4746b-29d7-415d-8725-5249c8d9f29e",
  FURNITURE: "bdfb34f3-3533-45ec-9a98-e5923c2b4fb8",
  UNIFORM_AND_WORKWEAR: "00699299-a520-43be-86fc-e8982db70d33",
  VEHICLE: "8a0b971d-8385-4989-a76d-892ae705c736",
  SOFTWARE_LICENCE: "705fb5ad-829a-44aa-8e8e-3b2b9776ef74",
  KEYS_AND_ACCESS_CARDS: "e7aa7c12-47df-4219-a3dc-d482903263a8",
  OTHER: "de55c6a6-464b-4258-a4a4-ab26e91b1b43",
} as const;

/** The seeded categories in the order people pick them. */
export const SEEDED_CATEGORIES = [
  { id: CATEGORY.ELECTRONIC_DEVICE, name: "Electronic device" },
  { id: CATEGORY.OFFICE_EQUIPMENT, name: "Office equipment" },
  { id: CATEGORY.FURNITURE, name: "Furniture" },
  { id: CATEGORY.UNIFORM_AND_WORKWEAR, name: "Uniform and workwear" },
  { id: CATEGORY.VEHICLE, name: "Vehicle" },
  { id: CATEGORY.SOFTWARE_LICENCE, name: "Software licence" },
  { id: CATEGORY.KEYS_AND_ACCESS_CARDS, name: "Keys and access cards" },
  { id: CATEGORY.OTHER, name: "Other" },
] as const;
