/** The word that goes with a count: "1 ad", "0 ads". The number is rendered by the caller. */
export const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
