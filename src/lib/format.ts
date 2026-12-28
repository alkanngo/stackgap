/** How figures are written, the same everywhere on the site. */

const integer = new Intl.NumberFormat("en-GB");

export function formatCount(n: number): string {
  return integer.format(n);
}

/** "70%": no space. Takes the percentage itself (70, or "11.5"), not a share of one. */
export function formatPercent(percent: number | string): string {
  return `${percent}%`;
}
