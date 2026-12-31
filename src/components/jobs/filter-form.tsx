"use client";

import { formatPercent } from "@/lib/format";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { buttonClass } from "@/components/button";
import type { Skill, Source, Workplace } from "@/contract";
import { countryName, SOURCE_NAMES, WORKPLACE_NAMES } from "./model";
import {
  activeFilters,
  jobsHref,
  MIN_MATCH_STEPS,
  NO_FILTERS,
  parseParams,
  toSearch,
  type JobsParams,
} from "./params";

const FIELD =
  "min-h-11 w-full min-w-0 rounded-control border border-edge bg-raised px-2.5 text-base";

function Select({
  label,
  name,
  value,
  onChange,
  children,
  className = "",
  disabled,
}: {
  className?: string;
  disabled?: boolean;
  label: string;
  name: string;
  value: string;
  onChange: (name: string, value: string) => void;
  children: React.ReactNode;
}) {
  return (
    <label className={`flex min-w-0 flex-col text-sm font-semibold xl:shrink-0 ${className}`}>
      {label}
      {/* The site's own arrow; the list itself stays the browser's. */}
      <span className="relative block">
        <select
          name={name}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(name, e.target.value)}
          className={`${FIELD} cursor-pointer appearance-none pr-8 text-sm font-normal enabled:hover:border-ink disabled:cursor-default disabled:text-ink-3`}
        >
          {children}
        </select>
        <svg
          aria-hidden="true"
          viewBox="0 0 12 8"
          className="pointer-events-none absolute top-1/2 right-3 w-3 -translate-y-1/2"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
        >
          <path d="M1 1.5 6 6.5 11 1.5" />
        </svg>
      </span>
    </label>
  );
}

/**
 * A plain GET form to /jobs. With JavaScript a choice applies at once and only
 * the address changes (`apply`); without it, the button submits.
 */
export function FilterForm({
  params: address,
  skills,
  countries,
  apply: navigate,
  noSkills = false,
}: {
  /** Nothing to match against: the choices that need skills are off. */
  noSkills?: boolean;
  params: JobsParams;
  skills: readonly Skill[];
  countries: readonly string[];
  apply: (next: JobsParams) => void;
}) {
  // A choice shows at once; the address follows in a transition.
  const [chosen, setChosen] = useState({ of: toSearch(address), value: address });
  if (chosen.of !== toSearch(address)) setChosen({ of: toSearch(address), value: address });
  const params = chosen.of === toSearch(address) ? chosen.value : address;
  const apply = (next: JobsParams) => {
    setChosen({ of: toSearch(address), value: next });
    navigate(next);
  };
  // The text being typed, reset when the address changes (back button, clear).
  const [text, setText] = useState({ of: params.q, value: params.q });
  if (text.of !== params.q) setText({ of: params.q, value: params.q });

  const set = (name: string, value: string) => {
    const raw = new URLSearchParams(jobsHref({ ...params, q: text.value }).split("?")[1]);
    if (name === "asks" && value) raw.append(name, value);
    else if (value) raw.set(name, value);
    else raw.delete(name);
    apply(parseParams(raw));
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    apply({ ...params, q: text.value.trim() });
  };

  const names = new Map(skills.map((s) => [s.slug, s.name]));
  const sorted = [...countries].sort((a, b) => countryName(a).localeCompare(countryName(b), "en"));
  const on = activeFilters(params);
  const narrowed = [
    params.source,
    params.workplace,
    params.country,
    params.min,
    ...params.asks,
  ].filter(Boolean).length;

  return (
    <form
      action="/jobs"
      method="get"
      role="search"
      onSubmit={submit}
      aria-label="Filter jobs"
      // On a phone the line stays with the two counts: it would only cut through the controls.
      className="max-sm:bg-surface"
    >
      {/* without scripts, a submitted search keeps the region */}
      {params.region !== "worldwide" && <input type="hidden" name="region" value={params.region} />}
      {/* A real checkbox, so the filters open on a narrow screen without script. */}
      <input type="checkbox" id="more-filters" className="peer sr-only md:hidden" />
      {/* At `xl` one row: the search, the choices and the switch, on one baseline. */}
      <div className="border-t border-hairline pt-2 peer-focus-visible:[&_[for=more-filters]]:outline-2 max-md:peer-checked:[&>[data-more]]:grid xl:flex xl:items-end xl:gap-2">
        <div className="split max-sm:block xl:contents">
          <div className="short-side flex flex-wrap content-start gap-2 max-sm:pr-0 xl:flex-1 xl:flex-nowrap xl:pr-0">
            <label className="min-w-32 flex-1">
              <span className="sr-only">Title or company</span>
              <input
                type="search"
                name="q"
                value={text.value}
                maxLength={100}
                placeholder="Title or company"
                onChange={(e) => setText({ of: params.q, value: e.target.value })}
                className={`${FIELD} px-3 placeholder:text-ink-3`}
              />
            </label>
            <button type="submit" className={`${buttonClass("solid")} px-3!`}>
              Search
            </button>
          </div>
          {/* On a phone the switch and the filters button share a line, and end where the field does. */}
          <div className="over-side flex flex-wrap items-center justify-between gap-x-2 max-sm:pt-2 max-sm:pl-0 xl:order-last xl:shrink-0 xl:pl-2">
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-over">
              <input
                type="checkbox"
                name="over"
                disabled={noSkills}
                value="1"
                checked={params.over}
                onChange={(e) => set("over", e.target.checked ? "1" : "")}
                className="size-5 shrink-0 accent-(--over)"
              />
              <span>Only ads I match</span>
            </label>
            <label
              htmlFor="more-filters"
              className={`${buttonClass("outline")} cursor-pointer px-2.5! md:hidden`}
            >
              Filters and sorting
              {narrowed > 0 && (
                <span data-number-source="count of chosen filters">({narrowed} on)</span>
              )}
            </label>
          </div>
        </div>

        {/* Under `md` the six choices stand in two equal columns. */}
        <div
          className="split pt-1.5 max-md:hidden max-md:grid-cols-2 max-md:gap-2.5 xl:contents"
          data-more
        >
          <div className="short-side grid grid-cols-2 content-start gap-2.5 max-md:contents lg:grid-cols-4 xl:contents">
            <Select
              className="xl:w-32"
              label="Source"
              name="source"
              value={params.source ?? ""}
              onChange={set}
            >
              <option value="">Any source</option>
              {(Object.keys(SOURCE_NAMES) as Source[]).map((s) => (
                <option key={s} value={s}>
                  {SOURCE_NAMES[s]}
                </option>
              ))}
            </Select>
            <Select
              className="xl:w-36"
              label="Workplace"
              name="workplace"
              value={params.workplace ?? ""}
              onChange={set}
            >
              <option value="">Any workplace</option>
              {(Object.keys(WORKPLACE_NAMES) as Workplace[]).map((w) => (
                <option key={w} value={w}>
                  {w === "unknown" ? "Not stated" : WORKPLACE_NAMES[w]}
                </option>
              ))}
            </Select>
            <Select
              className="xl:w-32"
              label="Country"
              name="country"
              value={params.country ?? ""}
              onChange={set}
            >
              <option value="">Any country</option>
              {sorted.map((c) => (
                <option key={c} value={c}>
                  {countryName(c)}
                </option>
              ))}
            </Select>
            <Select className="xl:w-32" label="Asks for" name="asks" value="" onChange={set}>
              <option value="">{params.asks.length ? "Add a skill" : "Any skill"}</option>
              {skills
                .filter((s) => !params.asks.includes(s.slug))
                .map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.name}
                  </option>
                ))}
            </Select>
          </div>
          <div className="over-side flex gap-2.5 max-md:contents xl:contents">
            <Select
              className="xl:w-28"
              label="Sort"
              disabled={noSkills}
              name="sort"
              value={params.sort}
              onChange={set}
            >
              <option value="match">Best</option>
              <option value="newest">Newest</option>
            </Select>
            <Select
              className="xl:w-24"
              label="Match at least"
              disabled={noSkills}
              name="min"
              value={String(params.min ?? "")}
              onChange={set}
            >
              <option value="">Any</option>
              {[...new Set([...MIN_MATCH_STEPS, ...(params.min ? [params.min] : [])])]
                .sort((a, b) => a - b)
                .map((m) => (
                  <option key={m} value={m}>
                    {formatPercent(m)}
                  </option>
                ))}
            </Select>
          </div>
        </div>
      </div>
      {params.asks.map((slug) => (
        <input key={slug} type="hidden" name="asks" value={slug} />
      ))}

      {on > 0 && (
        <div className="split pt-1">
          <ul
            aria-label="Chosen filters"
            className="short-side flex flex-wrap items-center gap-1.5"
          >
            {params.asks.map((slug) => (
              <li key={slug}>
                <Link
                  href={jobsHref({ ...params, asks: params.asks.filter((a) => a !== slug) })}
                  onClick={(e) => {
                    e.preventDefault();
                    apply({ ...params, asks: params.asks.filter((a) => a !== slug) });
                  }}
                  // The name starts with the words shown.
                  aria-label={`Asks for ${names.get(slug) ?? slug}: remove`}
                  className={`${buttonClass("outline")} font-medium`}
                >
                  Asks for {names.get(slug) ?? slug}
                  <span aria-hidden="true">×</span>
                </Link>
              </li>
            ))}
            <li>
              <Link
                href={jobsHref({ ...NO_FILTERS, sort: params.sort, region: params.region })}
                onClick={(e) => {
                  e.preventDefault();
                  setText({ of: "", value: "" });
                  apply({ ...NO_FILTERS, sort: params.sort, region: params.region });
                }}
                className="flex min-h-11 items-center px-1 text-sm font-semibold underline underline-offset-4"
              >
                Clear all filters
              </Link>
            </li>
          </ul>
        </div>
      )}
    </form>
  );
}
