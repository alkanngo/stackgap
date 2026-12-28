"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/button";
import { Chip } from "@/components/chip";
import { Dialog } from "@/components/dialog";
import { SegmentedFilter, SelectFilter } from "@/components/filters";
import { MatchBar } from "@/components/match-bar";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";

const FIELDS = [
  { href: "/lab/a", label: "A: beeswarm" },
  { href: "/lab/b", label: "B: lattice" },
  { href: "/lab/c", label: "C: queue at the line" },
];

const WORKPLACE = [
  { value: "any", label: "Anywhere" },
  { value: "remote", label: "Remote" },
  { value: "hybrid", label: "Hybrid" },
] as const;

const SORT = [
  { value: "match", label: "Best match" },
  { value: "newest", label: "Newest" },
] as const;

/** Every shared component in one place. The bars below are drawings, not data. */
export function Kitchen() {
  const [pressed, setPressed] = useState(true);
  const [workplace, setWorkplace] = useState<"any" | "remote" | "hybrid">("any");
  const [sort, setSort] = useState<"match" | "newest">("match");
  const [open, setOpen] = useState(false);
  return (
    <main className="pt-8">
      <div className="split">
        <div className="short-side space-y-10">
          <div>
            <h1 className="wide text-xl font-bold">Design system</h1>
            <ul className="mt-3 flex flex-wrap gap-x-5">
              {FIELDS.map((f) => (
                <li key={f.href}>
                  <Link href={f.href} className="flex min-h-11 items-center underline">
                    {f.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <section className="space-y-3">
            <h2 className="wide text-lg font-bold">Controls</h2>
            <div className="flex flex-wrap gap-2">
              <Button variant="solid">Save</Button>
              <Button>Share</Button>
              <Button variant="quiet">Cancel</Button>
              <Button disabled>Disabled</Button>
              <Chip pressed={pressed} onToggle={() => setPressed(!pressed)}>
                Chip
              </Chip>
              <Button onClick={() => setOpen(true)}>Open dialog</Button>
            </div>
            <SegmentedFilter
              legend="Workplace"
              name="workplace"
              options={WORKPLACE}
              value={workplace}
              onChange={setWorkplace}
            />
            <SelectFilter label="Sort by" options={SORT} value={sort} onChange={setSort} />
          </section>
        </div>
      </div>
      <section className="mt-10 space-y-2">
        <h2 className="wide text-lg font-bold">Match bar</h2>
        <MatchBar have={4} total={10} skillCount={4} />
        <MatchBar have={8} total={10} skillCount={4} />
        <MatchBar have={0} total={0} skillCount={1} />
      </section>
      <div className="mt-6">
        <EmptyState title="No saved ads" action={<Button>Browse jobs</Button>}>
          Ads you save are listed here.
        </EmptyState>
        <ErrorState title="The ads did not load" action={<Button>Try again</Button>}>
          Nothing is shown rather than old numbers.
        </ErrorState>
        <LoadingState label="Reading live job ads" />
      </div>
      <Dialog open={open} onClose={() => setOpen(false)} title="Filters">
        <p>A sheet on narrow screens, a centred dialog on wide ones.</p>
      </Dialog>
    </main>
  );
}
