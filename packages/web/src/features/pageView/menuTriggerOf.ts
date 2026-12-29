/** The button that opens the menu `item` is in, sub-menus included; null outside a menu. */
export function menuTriggerOf(item: Element | null): HTMLElement | null {
  const label = item?.closest("[role=menu]")?.getAttribute("aria-labelledby");
  const trigger = label ? document.getElementById(label) : null;
  return trigger && (menuTriggerOf(trigger) ?? trigger);
}
