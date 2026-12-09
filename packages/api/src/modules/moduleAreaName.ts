/** The name people see for a module's area: the name it declares, else its id as a sentence. */
export function moduleAreaName(id: string, declared: string | undefined): string {
  if (declared !== undefined && declared !== id) return declared;
  const words = id
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[._]/g, " ")
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
