/** A place an employee's document belongs, such as Contract. */
export interface DocumentCategory {
  key: string;
  name: string;
}

/** An employee's document as the product knows it: the row's facts, never its bytes. */
export interface Document {
  id: string;
  employeeId: string;
  category: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  addedByEmployeeId: string | null;
  addedAt: Date;
  updatedAt: Date;
}
