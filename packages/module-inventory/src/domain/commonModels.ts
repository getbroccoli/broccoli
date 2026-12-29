import { CATEGORY } from "./categories";

/** A model many companies use, offered when they set up inventory. */
export interface CommonModel {
  name: string;
  manufacturer: string | null;
  /** The id of its seeded category. */
  category: string;
}

/** The models to pick from, in the order they show; no two share a name in any case. */
export const COMMON_MODELS: readonly CommonModel[] = [
  ...madeBy(CATEGORY.ELECTRONIC_DEVICE, {
    Apple: [
      "MacBook Air 13",
      "MacBook Pro 14",
      "MacBook Pro 16",
      "iPhone 15",
      "iPhone 16",
      "iPad Air 11",
    ],
    Dell: ["Dell XPS 13", "Dell Latitude 5450"],
    Google: ["Google Pixel 8", "Google Pixel 9"],
    HP: ["HP EliteBook 840", "HP ProBook 450"],
    Lenovo: ["ThinkPad X1 Carbon", "ThinkPad T14"],
    Microsoft: ["Surface Laptop 7", "Surface Pro 11"],
    Samsung: ["Galaxy S24", "Galaxy Tab S9"],
  }),
  ...madeBy(CATEGORY.OFFICE_EQUIPMENT, {
    Dell: ["Dell UltraSharp 24", "Dell UltraSharp 27"],
    HP: ["HP LaserJet Pro"],
    Jabra: ["Jabra Evolve2 65", "Jabra Speak2 55"],
    LG: ["LG UltraFine 27"],
    Logitech: ["Logitech MX Keys", "Logitech MX Master 3S", "Logitech Brio 500"],
  }),
  ...unbranded(CATEGORY.OFFICE_EQUIPMENT, ["Docking station", "Desk phone", "Projector"]),
  ...unbranded(CATEGORY.FURNITURE, [
    "Ergonomic office chair",
    "Standing desk",
    "Office desk",
    "Meeting table",
    "Filing cabinet",
    "Bookshelf",
    "Monitor arm",
  ]),
  ...unbranded(CATEGORY.UNIFORM_AND_WORKWEAR, [
    "Hi-vis jacket",
    "Safety boots",
    "Hard hat",
    "Polo shirt",
    "Fleece jacket",
    "Work gloves",
  ]),
  ...madeBy(CATEGORY.VEHICLE, {
    Ford: ["Ford Transit Custom"],
    Volkswagen: ["Volkswagen Golf"],
    Toyota: ["Toyota Corolla"],
    Tesla: ["Tesla Model 3"],
  }),
  ...madeBy(CATEGORY.SOFTWARE_LICENCE, {
    Microsoft: ["Microsoft 365"],
    Google: ["Google Workspace"],
    Adobe: ["Adobe Creative Cloud"],
    Slack: ["Slack"],
    Zoom: ["Zoom"],
    Figma: ["Figma"],
  }),
  ...unbranded(CATEGORY.KEYS_AND_ACCESS_CARDS, [
    "Office key card",
    "Front door key",
    "Locker key",
    "Parking permit",
  ]),
  ...unbranded(CATEGORY.OTHER, ["Toolbox", "First aid kit", "Suitcase", "Event banner"]),
];

function madeBy(category: string, names: Readonly<Record<string, readonly string[]>>) {
  return Object.entries(names).flatMap(([manufacturer, models]) =>
    models.map((name): CommonModel => ({ name, manufacturer, category })),
  );
}

function unbranded(category: string, names: readonly string[]) {
  return names.map((name): CommonModel => ({ name, manufacturer: null, category }));
}
