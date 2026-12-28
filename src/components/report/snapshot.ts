export const bandLabel = (bucket: number) =>
  `${bucket * 10}–${bucket === 9 ? 100 : bucket * 10 + 9}`;
