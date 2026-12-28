"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { FieldExplorer } from "@/components/field-view/field-explorer";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/button";
import { fieldPayloadSchema, type FieldPayload } from "@/contract";
import type { Variant } from "@/field/layout";
import { SimulatorProvider } from "@/simulator";

const never = () => () => {};

export function LabField({ variant }: { variant: Variant }) {
  // the stack lives in this browser, so the field is drawn on the client only
  const client = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  return client ? (
    <SimulatorProvider>
      <Loaded variant={variant} />
    </SimulatorProvider>
  ) : (
    <LoadingState label="Reading live job ads" />
  );
}

function Loaded({ variant }: { variant: Variant }) {
  const [payload, setPayload] = useState<FieldPayload | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    fetch("/lab/payload")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((body) => setPayload(fieldPayloadSchema.parse(body)))
      .catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  if (failed) {
    return (
      <ErrorState
        title="The ads did not load"
        action={
          <Button
            onClick={() => {
              setFailed(false);
              load();
            }}
          >
            Try again
          </Button>
        }
      >
        Nothing is shown rather than old or made-up numbers.
      </ErrorState>
    );
  }
  if (!payload) return <LoadingState label="Reading live job ads" />;
  return <FieldExplorer payload={payload} variant={variant} />;
}
