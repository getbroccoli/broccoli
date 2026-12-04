/** Whether `key` is `<namespace>.<name>` with a name holding no dot, so a namespace never claims a longer one's keys. */
export function isNamespacedBy(namespace: string, key: string): boolean {
  const name = key.slice(namespace.length + 1);
  return key.startsWith(`${namespace}.`) && name !== "" && !name.includes(".");
}
