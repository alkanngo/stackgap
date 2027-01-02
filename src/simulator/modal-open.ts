/**
 * Whether a modal dialog is over the page, which takes nothing then: no shortcut, no dropped file.
 * A dialog that stands beside the page, such as the docked list of ads, is no such thing.
 */
export const modalOpen = (): boolean =>
  [...document.querySelectorAll("dialog[open]")].some((dialog) => dialog.matches(":modal"));
