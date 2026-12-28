"use client";

/**
 * Client state for every page: TanStack Query holds server values, the simulator
 * store holds the visitor's skills and their undo history.
 */
import { isServer, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SimulatorProvider } from "@/simulator";

function makeQueryClient() {
  // Ads change once a day; a minute of freshness saves refetching on every visit.
  return new QueryClient({
    defaultOptions: { queries: { staleTime: 60_000, refetchOnWindowFocus: false } },
  });
}

let browserClient: QueryClient | undefined;

/** A new client per server request; one for the whole visit in the browser. */
function getQueryClient() {
  if (isServer) return makeQueryClient();
  return (browserClient ??= makeQueryClient());
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={getQueryClient()}>
      <SimulatorProvider>{children}</SimulatorProvider>
    </QueryClientProvider>
  );
}
