/** A ref that shows a message at once, when its form's end or a footer would hide it. */
export function scrollIntoView(message: HTMLElement | null) {
  message?.scrollIntoView({ block: "center" });
}
