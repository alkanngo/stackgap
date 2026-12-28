"use client";

import { isServer, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SimulatorProvider } from "@/simulator";

const make = () =>
  new QueryClient({
    defaultOptions: { queries: { staleTime: 60_000, refetchOnWindowFocus: false } },
  });

let browserClient: QueryClient | undefined;

export function JobsProviders({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={isServer ? make() : (browserClient ??= make())}>
      <SimulatorProvider>{children}</SimulatorProvider>
    </QueryClientProvider>
  );
}
