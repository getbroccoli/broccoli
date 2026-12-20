import { CATEGORY } from "../domain";

/** A model the demo company stocks. A price is minor units of GBP. */
export interface DemoModel {
  key: string;
  name: string;
  manufacturer: string | null;
  category: string;
  price?: string;
  purchasedDaysAgo?: number;
  operatingSystem?: string;
}

/** An asset already with someone. `since` and `returnBy` are days from today; a negative return is overdue. */
export interface HandedAsset {
  model: string;
  email: string;
  since: number;
  returnBy?: number;
}

/** An asset in stock at London or Manchester. `repair` sends the van in for repair. */
export interface StockAsset {
  model: string;
  place: "London" | "Manchester";
  repair?: true;
}

export const DEMO_SUPPORT = "it@example.com";

export const DEMO_MODELS: readonly DemoModel[] = [
  {
    key: "macbook",
    name: "MacBook Pro 14",
    manufacturer: "Apple",
    category: CATEGORY.ELECTRONIC_DEVICE,
    price: "189900",
    purchasedDaysAgo: 400,
    operatingSystem: "macos",
  },
  {
    key: "xps",
    name: "Dell XPS 13",
    manufacturer: "Dell",
    category: CATEGORY.ELECTRONIC_DEVICE,
    price: "129900",
    purchasedDaysAgo: 400,
    operatingSystem: "windows",
  },
  {
    key: "iphone",
    name: "iPhone 15",
    manufacturer: "Apple",
    category: CATEGORY.ELECTRONIC_DEVICE,
    price: "79900",
    purchasedDaysAgo: 180,
    operatingSystem: "ios",
  },
  {
    key: "monitor",
    name: "Dell UltraSharp 27",
    manufacturer: "Dell",
    category: CATEGORY.OFFICE_EQUIPMENT,
  },
  {
    key: "chair",
    name: "Ergonomic office chair",
    manufacturer: null,
    category: CATEGORY.FURNITURE,
  },
  { key: "van", name: "Ford Transit Custom", manufacturer: "Ford", category: CATEGORY.VEHICLE },
  {
    key: "jacket",
    name: "Hi-vis jacket",
    manufacturer: null,
    category: CATEGORY.UNIFORM_AND_WORKWEAR,
  },
  {
    key: "card",
    name: "Office key card",
    manufacturer: null,
    category: CATEGORY.KEYS_AND_ACCESS_CARDS,
  },
];

/** Twenty assets already with someone. Sophie's MacBook is overdue. */
export const HANDED_ASSETS: readonly HandedAsset[] = [
  { model: "macbook", email: "oliver.bennett@example.com", since: 40 },
  { model: "iphone", email: "oliver.bennett@example.com", since: 30 },
  { model: "macbook", email: "sophie.turner@example.com", since: 60, returnBy: -2 },
  { model: "macbook", email: "arjun.patel@example.com", since: 20 },
  { model: "xps", email: "hannah.moss@example.com", since: 15 },
  { model: "xps", email: "wei.chen@example.com", since: 10 },
  { model: "macbook", email: "tom.hughes@example.com", since: 12 },
  { model: "xps", email: "emily.clarke@example.com", since: 8 },
  { model: "macbook", email: "lewis.grant@example.com", since: 1 },
  { model: "xps", email: "jack.robinson@example.com", since: 5 },
  { model: "iphone", email: "daniel.okafor@example.com", since: 25 },
  { model: "monitor", email: "priya.shah@example.com", since: 20 },
  { model: "chair", email: "james.whitfield@example.com", since: 30 },
  { model: "jacket", email: "charlotte.evans@example.com", since: 10 },
  { model: "card", email: "ravi.kumar@example.com", since: 15 },
  { model: "iphone", email: "isla.murray@example.com", since: 12 },
  { model: "monitor", email: "sophie.turner@example.com", since: 8 },
  { model: "card", email: "arjun.patel@example.com", since: 6 },
  { model: "chair", email: "hannah.moss@example.com", since: 4 },
  { model: "jacket", email: "wei.chen@example.com", since: 3 },
];

/** Ten in London or Manchester. The van is in for repair. */
export const STOCK_ASSETS: readonly StockAsset[] = [
  { model: "macbook", place: "London" },
  { model: "macbook", place: "Manchester" },
  { model: "xps", place: "London" },
  { model: "xps", place: "Manchester" },
  { model: "monitor", place: "London" },
  { model: "monitor", place: "Manchester" },
  { model: "chair", place: "London" },
  { model: "van", place: "Manchester", repair: true },
  { model: "jacket", place: "London" },
  { model: "card", place: "Manchester" },
];
