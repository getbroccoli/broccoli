/** Assets' permission object; an asset's subject is its holder. */
export const ASSET = "inventory.asset";
export const ASSET_RECORD_TYPE = "inventory.Asset";
/** Models' permission object; a model is about nobody. */
export const MODEL = "inventory.model";
export const MODEL_RECORD_TYPE = "inventory.Model";
export const CATEGORY = "inventory.category";
export const CATEGORY_RECORD_TYPE = "inventory.Category";
/** Add, rename, reorder and make inactive the categories of assets. Admin holds it. */
export const MANAGE_CATEGORIES = "inventory.MANAGE_CATEGORIES";
/** Holdings' permission object; a holding's subject is its holder. */
export const HOLDING = "inventory.holding";
export const HOLDING_RECORD_TYPE = "inventory.Holding";
/** Where setup opens. */
export const SETUP_PATH = "/inventory/setup";
