import { beeswarm } from "./beeswarm";
import { lattice } from "./lattice";
import { queue } from "./queue";
import type { LayoutFn } from "./types";

export type Variant = "swarm" | "lattice" | "queue";

export const LAYOUTS: Record<Variant, LayoutFn> = { swarm: beeswarm, lattice, queue };

export * from "./types";
export { MAX_LANES } from "./queue";
