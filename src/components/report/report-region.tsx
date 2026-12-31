"use client";

import { useRouter } from "next/navigation";
import { RegionSelect, type RegionInfo } from "@/components/region-select";
import type { Region } from "@/contract";
import { reportHref } from "./words";

/** The selector of a report: it shows another of the frozen blocks, under an address of its own. */
export function ReportRegion({
  id,
  madeFor,
  value,
  info,
}: {
  id: string;
  madeFor: Region;
  value: Region;
  info: RegionInfo;
}) {
  const router = useRouter();
  return (
    <RegionSelect
      {...info}
      frozen
      value={value}
      onChange={(next) => router.push(reportHref(id, next, madeFor), { scroll: false })}
    />
  );
}
