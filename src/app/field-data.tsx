"use client";

import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { useStore } from "react-redux";
import { Button } from "@/components/button";
import { FieldExplorer } from "@/components/field-view/field-explorer";
import { Metric } from "@/components/metric";
import { RegionSelect, type RegionInfo } from "@/components/region-select";
import { useRegion } from "@/components/use-region";
import type { FieldPayload, Region } from "@/contract";
import { payloadForRegion } from "@/field/region";
import { fieldModel, type FieldSummary, type SkillName } from "@/field/summary";
import { parseRegion } from "@/lib/regions";
import { selectIsExample, selectSkillSet, useAppSelector, type RootState } from "@/simulator";

async function fetchField({ signal }: { signal: AbortSignal }) {
  const response = await fetch("/api/field", { signal });
  if (!response.ok) throw new Error(`/api/field answered ${response.status}`);
  // our own endpoint, built from the same type: validating thousands of ads again would only
  // hold up the first paint of the dots
  return (await response.json()) as FieldPayload;
}

/** The Field with its data: the server's summary first, the dots when they arrive. */
export function FieldData({
  initial,
  bare,
  names,
  regions,
  serverRegion,
}: {
  initial: FieldSummary;
  /** The same for no skills at all. */
  bare: FieldSummary;
  names: SkillName[];
  /** Live ads per region, the window and what lies outside the regions. */
  regions: RegionInfo;
  /** The region of the address the server drew. */
  serverRegion: Region;
}) {
  const [region, choose] = useRegion();
  const store = useStore<RootState>();
  const isExample = useAppSelector(selectIsExample);
  const load = useCallback(
    async (context: { signal: AbortSignal }) => {
      const payload = await fetchField(context);
      // scoring every ad gets a task of its own, ahead of the render that shows the result
      await new Promise((done) => setTimeout(done));
      const chosen = parseRegion(new URLSearchParams(window.location.search).get("region"));
      fieldModel(payloadForRegion(payload, chosen), selectSkillSet(store.getState()));
      return payload;
    },
    [store],
  );
  const field = useQuery({ queryKey: ["field"], queryFn: load });
  const payload = field.data && payloadForRegion(field.data, region);
  const { windowDays, outside } = regions;
  return (
    <FieldExplorer
      region={region}
      serverRegion={serverRegion}
      selector={<RegionSelect {...regions} value={region} onChange={choose} />}
      // on a phone the head has no room for the line under the selector: it stands under the dots
      note={
        windowDays ? (
          <div className="field-window">
            Published in the last <Metric id="live.window.days" value={windowDays} /> days.
            {region === "europe" && " Europe includes Sweden."}
            {region === "remote" && " Remote ads often require living in the named country."}
            {region === "worldwide" && outside ? (
              <>
                {" "}
                <Metric id="ads.live.outside" value={outside} />{" "}
                {outside === 1 ? "ad is elsewhere or states" : "ads are elsewhere or state"} no
                place.
              </>
            ) : null}
          </div>
        ) : null
      }
      payload={payload}
      initial={initial}
      bare={bare}
      names={names}
      failed={
        field.isError && !field.data ? (
          <>
            <p className="font-bold">The dots could not be loaded.</p>
            {isExample && (
              <p className="text-sm text-ink-2">The counts above are for the example skills.</p>
            )}
            <Button className="mt-2" onClick={() => void field.refetch()}>
              Try again
            </Button>
          </>
        ) : null
      }
    />
  );
}
