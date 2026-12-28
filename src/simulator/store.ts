import { configureStore } from "@reduxjs/toolkit";
import { initialState, simulatorReducer } from "./slice";

export interface StoreOptions {
  exampleSkills?: readonly string[];
}

/** One store per browser tab (and one per server render): never a module-level singleton. */
export function createSimulatorStore({ exampleSkills }: StoreOptions = {}) {
  return configureStore({
    reducer: { simulator: simulatorReducer },
    preloadedState: { simulator: initialState(exampleSkills) },
  });
}

export type SimulatorStore = ReturnType<typeof createSimulatorStore>;
export type RootState = ReturnType<SimulatorStore["getState"]>;
export type AppDispatch = SimulatorStore["dispatch"];
