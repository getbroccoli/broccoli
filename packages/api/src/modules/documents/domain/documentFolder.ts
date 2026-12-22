/** A folder a person made inside a category, for one employee's documents or the company's. */
export interface DocumentFolder {
  id: string;
  category: string;
  /** Null for a company folder. */
  employeeId: string | null;
  /** Null at the category's top level. */
  parentId: string | null;
  name: string;
  createdAt: Date;
  updatedAt: Date;
}

/** A folder name a sibling folder has, ignoring case and outer spaces. */
export class DocumentFolderNameTakenError extends Error {}
