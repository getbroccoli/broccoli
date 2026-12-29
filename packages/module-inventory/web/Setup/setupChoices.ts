import { CATEGORY, COMMON_MODELS, type CommonModel } from "../../src/domain";

/** One of the company's categories, under the name it gave it. */
export interface SetupCategory {
  id: string;
  name: string;
}

/** What is ticked so far: category ids, manufacturers by `manufacturerKey`, and model names. */
export interface SetupChoices {
  categories: readonly string[];
  manufacturers: readonly string[];
  models: readonly string[];
}

/** Models that fold together: one manufacturer's, or a category's without a manufacturer step. */
export interface ModelGroup {
  id: string;
  title: string;
  models: OfferedModel[];
}

/** A common model with its category's name in this company. */
export type OfferedModel = CommonModel & { categoryName: string };

export const NOTHING_CHOSEN: SetupChoices = { categories: [], manufacturers: [], models: [] };

/** The list without the item if it holds it, and with it otherwise. */
export function toggled(list: readonly string[], item: string): string[] {
  return list.includes(item) ? list.filter((each) => each !== item) : [...list, item];
}

/** The categories common models come in; a company's own ones have none. */
export function withCommonModels(categories: readonly SetupCategory[]): SetupCategory[] {
  return categories.filter(({ id }) => COMMON_MODELS.some(({ category }) => category === id));
}

/** The ticked categories whose models are picked by manufacturer first. */
export function manufacturerCategories(
  categories: readonly SetupCategory[],
  choices: SetupChoices,
): SetupCategory[] {
  return categories.filter(
    ({ id }) => choices.categories.includes(id) && PICKED_BY_MANUFACTURER.has(id),
  );
}

/** The manufacturers of a category's common models, in the order they show. */
export function manufacturersIn(category: string): string[] {
  const models = COMMON_MODELS.filter((model) => model.category === category);
  return [...new Set(models.flatMap(({ manufacturer }) => manufacturer ?? []))];
}

/** Names a manufacturer in one category: Dell's laptops and Dell's monitors are ticked apart. */
export function manufacturerKey(category: string, manufacturer: string): string {
  return `${category}/${manufacturer}`;
}

/** How many manufacturers are ticked; one ticked in two categories counts once. */
export function chosenManufacturers(
  categories: readonly SetupCategory[],
  choices: SetupChoices,
): number {
  const chosen = manufacturerCategories(categories, choices).flatMap(({ id }) =>
    manufacturersIn(id).filter((name) => choices.manufacturers.includes(manufacturerKey(id, name))),
  );
  return new Set(chosen).size;
}

/** The models the ticked categories and manufacturers lead to. */
export function modelGroups(
  categories: readonly SetupCategory[],
  choices: SetupChoices,
): ModelGroup[] {
  const offered = COMMON_MODELS.flatMap((model): OfferedModel[] => {
    const category = categories.find(({ id }) => id === model.category);
    if (!category || !isOffered(model, choices)) return [];
    return [{ ...model, categoryName: category.name }];
  });
  const groups = new Map<string, ModelGroup>();
  for (const model of offered) {
    const manufacturer = groupingManufacturer(model);
    const id = manufacturer ?? model.category;
    const group = groups.get(id) ?? { id, title: manufacturer ?? model.categoryName, models: [] };
    group.models.push(model);
    groups.set(id, group);
  }
  return [...groups.values()];
}

/** The ticked models among those offered, without the ones the company has under any capitals. */
export function pickedModels(
  groups: readonly ModelGroup[],
  choices: SetupChoices,
  takenNames: ReadonlySet<string>,
): string[] {
  return groups
    .flatMap(({ models }) => models.map(({ name }) => name))
    .filter((name) => choices.models.includes(name) && !takenNames.has(name.toLowerCase()));
}

const PICKED_BY_MANUFACTURER: ReadonlySet<string> = new Set([
  CATEGORY.ELECTRONIC_DEVICE,
  CATEGORY.OFFICE_EQUIPMENT,
]);

function isOffered(model: CommonModel, choices: SetupChoices): boolean {
  if (!choices.categories.includes(model.category)) return false;
  const manufacturer = groupingManufacturer(model);
  return (
    manufacturer === null ||
    choices.manufacturers.includes(manufacturerKey(model.category, manufacturer))
  );
}

/** The manufacturer a model is picked and grouped by; null where its category has no such step. */
function groupingManufacturer({ category, manufacturer }: CommonModel): string | null {
  return PICKED_BY_MANUFACTURER.has(category) ? manufacturer : null;
}
