"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/button";
import { Chip } from "@/components/chip";
import { formatCount, Metric } from "@/components/metric";
import { ShareButton } from "@/components/report/share-button";
import { SkillCombobox, type SkillOption } from "@/components/skill-combobox";
import type { FieldPayload } from "@/contract";
import { FieldCanvas } from "@/field/field-canvas";
import { GEOMETRY, type FieldLayout, type GroupKey } from "@/field/layout";
import { restGroups, ZONE, type FieldModel } from "@/field/model";
import { adLine, fieldModel, summarize, type FieldSummary, type SkillName } from "@/field/summary";
import { createFieldIndex, previewSkill, skillAdCounts } from "@/lib/match";
import {
  selectCanRedo,
  selectCanUndo,
  selectHydrated,
  selectIsExample,
  selectPreview,
  selectSkills,
  selectSkillSet,
  simulatorActions,
  useAppDispatch,
  useAppSelector,
  useUndoRedoShortcuts,
} from "@/simulator";
import { AdList, AdLink } from "./ad-list";
import { AdSheet } from "./ad-sheet";
import { FieldTable } from "./field-table";

export type FieldExplorerProps = {
  /** The dots' data; absent until it has loaded. */
  payload?: FieldPayload;
  /** The example stack's field, computed on the server: what is shown until then. */
  initial: FieldSummary;
  /** Names for the chips before the data is here. */
  names: SkillName[];
  /** Said in place of the dots when the data could not be loaded. */
  failed?: React.ReactNode;
};

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const NONE: number[] = [];

/** The Field page body. Needs the providers above it. */
export function FieldExplorer({ payload, initial, names, failed }: FieldExplorerProps) {
  const dispatch = useAppDispatch();
  useUndoRedoShortcuts();
  const skills = useAppSelector(selectSkills);
  const owned = useAppSelector(selectSkillSet);
  const isExample = useAppSelector(selectIsExample);
  const hydrated = useAppSelector(selectHydrated);
  const canUndo = useAppSelector(selectCanUndo);
  const canRedo = useAppSelector(selectCanRedo);
  const previewSlug = useAppSelector(selectPreview);
  const setPreviewSlug = useCallback(
    (slug: string | null) => dispatch(simulatorActions.preview(slug)),
    [dispatch],
  );

  const index = useMemo(() => payload && createFieldIndex(payload), [payload]);
  const model = useMemo(
    // not before the saved stack is read: the dots would set out from the example
    () => (payload && hydrated ? fieldModel(payload, owned) : null),
    [payload, hydrated, owned],
  );
  // Words and counts follow the dots: they change when the dots have landed.
  const [landed, setLanded] = useState<FieldModel | null>(null);
  const [layout, setLayout] = useState<FieldLayout | null>(null);
  const shown = useMemo(
    () => (payload && landed ? summarize(payload, landed) : initial),
    [payload, landed, initial],
  );

  const options = useMemo<SkillOption[]>(() => {
    if (!payload || !index) return [];
    const ads = skillAdCounts(index);
    return payload.skills.map((skill, i) => ({ ...skill, ads: ads[i]! }));
  }, [payload, index]);
  const nameOf = useCallback(
    (slug: string) =>
      options.find((o) => o.slug === slug)?.name ??
      names.find((n) => n.slug === slug)?.name ??
      slug,
    [options, names],
  );

  const [selected, setSelected] = useState(-1);
  const [opened, setOpened] = useState(-1);
  const [list, setList] = useState<GroupKey | null>(null);
  const sheet = useRef<HTMLElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const chips = useRef<HTMLUListElement>(null);
  const stack = useRef<HTMLDivElement>(null);
  const open = (ad: number) => {
    setOpened(ad);
    // after it has rendered
    if (ad >= 0) requestAnimationFrame(() => sheet.current?.focus({ preventScroll: true }));
  };
  const close = () => {
    setOpened(-1);
    setSelected(-1);
    field.current?.querySelector<HTMLElement>("[role=application]")?.focus({ preventScroll: true });
  };

  const addSkill = (slug: string) => {
    setPreviewSlug(null);
    dispatch(simulatorActions.add(slug));
  };
  const removeSkill = (slug: string, at: number) => {
    dispatch(simulatorActions.remove(slug));
    requestAnimationFrame(() => {
      const left = chips.current?.querySelectorAll("button");
      const next = left?.[Math.min(at, left.length - 1)];
      (next ?? stack.current?.querySelector("input"))?.focus();
    });
  };

  // the newest chip is at the end of the scrolling line: bring it into view
  const count = useRef(skills.length);
  useEffect(() => {
    if (skills.length > count.current) {
      chips.current?.scrollTo({ left: chips.current.scrollWidth });
    }
    count.current = skills.length;
  }, [skills.length]);

  const preview = useMemo(
    () =>
      previewSlug && index && model
        ? Array.from(previewSkill(index, owned, previewSlug).crossing)
        : NONE,
    [previewSlug, index, owned, model],
  );

  // What the last change did, said once, for those who cannot see it.
  const [said, setSaid] = useState({ model, text: "" });
  if (model && said.model !== model) {
    const before = said.model;
    let text = "";
    if (before) {
      const added = model.owned.filter((s) => !before.owned.includes(s));
      const removed = before.owned.filter((s) => !owned.has(s));
      const delta = model.over.length - before.over.length;
      text = [
        added.length === 1 ? `Added ${nameOf(added[0]!)}.` : "",
        removed.length === 1 ? `Removed ${nameOf(removed[0]!)}.` : "",
        delta === 0
          ? "No ad crossed the line."
          : `${formatCount(Math.abs(delta))} ${delta > 0 ? "more" : "fewer"} over the line.`,
        `${formatCount(model.over.length)} ads are over it now.`,
      ]
        .filter(Boolean)
        .join(" ");
    }
    setSaid({ model, text });
  }

  const describe = (ad: number) => {
    const line = adLine(payload!, landed!, ad);
    const over = landed!.zone[ad] === ZONE.over;
    return (
      <>
        <p className="line-clamp-2 leading-snug font-semibold">{line.title}</p>
        <p className="truncate text-ink-2">{line.company}</p>
        <p className={over ? "font-semibold text-over" : "text-ink-3"}>
          {line.percent === null
            ? "No score"
            : `${line.percent} % match, ${over ? "over" : "short of"} the line`}
        </p>
      </>
    );
  };
  const selectedLine = landed && selected >= 0 ? adLine(payload!, landed, selected) : null;

  const groupAds = (key: GroupKey): number[] => {
    if (!landed) return NONE;
    if (key === "over") return landed.over;
    if (key.startsWith("row")) return landed.rows[Number(key.slice(3))]?.ads ?? NONE;
    return restGroups(landed)[key as "one" | "two" | "more" | "unscored"];
  };
  const groupTitle = (key: GroupKey) => {
    if (key === "over") return "Ads over the line";
    if (key === "one") return "One other skill short";
    if (key === "two") return "Two skills short";
    if (key === "more") return "Three or more skills short";
    if (key === "unscored") return "Ads without a score";
    return `One skill short: ${shown.rows[Number(key.slice(3))]?.name ?? ""}`;
  };

  // the block over the line is followed by the best of its ads, where there is room
  // with room for the outlines of a previewed skill, so that hovering moves nothing
  const most = Math.max(0, ...shown.rows.map((row) => row.moved));
  const pileBottom = layout && landed ? layout.overBottom(most) : GEOMETRY.wide.head + 40;
  const roomFor = Math.max(0, Math.floor((GEOMETRY.wide.main - pileBottom - 96) / 56));
  const best = shown.best.slice(0, roomFor);
  const groupTop = (key: GroupKey) => layout?.groups.find((g) => g.key === key)?.top ?? 0;
  const rest = [
    { key: "one", value: shown.rest.one, text: "ads are one other skill short" },
    { key: "two", value: shown.rest.two, text: "ads are two skills short" },
    { key: "more", value: shown.rest.more, text: "ads are three or more short" },
  ] as const;
  const shared = shown.rows.some((row) => row.moved !== row.drawn);
  const params = { skills: shown.owned };

  return (
    <main data-own-line>
      {/* narrow: words, stack, numbers, so that the line runs unbroken from the numbers down */}
      <div ref={stack} className="split">
        <div className="col-span-2 pt-4 pb-3 md:col-span-1 md:col-start-1 md:row-start-1 md:max-w-md md:self-end md:pb-4">
          <h1 className="wide text-xl font-extrabold">How far your skills reach</h1>
          <p className="mt-1 text-sm text-ink-2 md:text-base">
            An ad is over the line when you have at least 70 % of what it asks for.{" "}
            <Metric id="ads.live" value={shown.live} /> live ads, read{" "}
            <time dateTime={shown.generatedAt}>
              {dateFormat.format(new Date(shown.generatedAt))}
            </time>
            .
          </p>
        </div>
        <p className="short-side col-start-1 row-start-3 flex flex-col items-end self-end pt-4 pb-2 text-right text-ink-2 md:row-start-1 md:justify-self-end md:pb-3">
          <Metric
            id="stack.short"
            params={params}
            value={shown.short}
            className="narrow text-display font-bold"
          />
          <span className="text-sm font-semibold md:text-lg">ads short of the line</span>
        </p>
        <p className="over-side on-line col-start-2 row-start-3 flex flex-col items-start justify-end pt-4 pb-2 text-over md:row-start-1 md:pb-3">
          <Metric
            id="stack.over"
            params={params}
            value={shown.over}
            className="narrow text-display font-bold"
          />
          <span className="text-sm font-semibold md:text-lg">
            <span className="max-md:sr-only">ads </span>over the line
          </span>
        </p>
        <section
          aria-labelledby="skills-heading"
          className="col-span-2 row-start-2 min-w-0 pt-1 pb-1 md:col-span-1 md:col-start-1 md:pr-6 md:pb-3"
        >
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3">
            <h2 id="skills-heading" className="wide text-base font-bold">
              {isExample ? "Example skills" : "Your skills"}
              {isExample && (
                <span className="ml-2 text-sm font-normal tracking-normal text-ink-3 max-md:hidden">
                  Add your own, or remove these.
                </span>
              )}
            </h2>
            <div className="-mr-2 flex md:mr-0">
              {(
                [
                  ["Undo", canUndo, simulatorActions.undo],
                  ["Redo", canRedo, simulatorActions.redo],
                  ["Reset", !isExample, simulatorActions.reset],
                ] as const
              ).map(([label, can, action]) => (
                <Button
                  key={label}
                  variant="quiet"
                  aria-disabled={!can}
                  onClick={() => can && dispatch(action())}
                  className="px-2 aria-disabled:opacity-40 md:px-3.5"
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>
          <div className="mt-1 flex flex-col gap-2 md:flex-row md:items-center">
            <div className="md:w-60 md:shrink-0">
              <SkillCombobox
                label="Add a skill you know"
                options={options}
                owned={owned}
                onAdd={addSkill}
              />
            </div>
            {/* one line that scrolls: more skills must not push the field down */}
            <ul
              ref={chips}
              onScroll={(e) => {
                e.currentTarget.dataset.scrolled = String(e.currentTarget.scrollLeft > 1);
              }}
              aria-label="Skills counted as yours"
              className="scroll-row -m-1 flex h-13 min-w-0 items-center gap-1 overflow-x-auto p-1 pr-8 md:gap-1.5"
            >
              {skills.map((slug, at) => (
                <li key={slug} className="shrink-0">
                  <Chip
                    pressed
                    onToggle={() => removeSkill(slug, at)}
                    label={`Remove ${nameOf(slug)}`}
                  >
                    {nameOf(slug)}
                  </Chip>
                </li>
              ))}
              {skills.length === 0 && (
                <li className="text-sm text-ink-3">None yet. Every scored ad is short.</li>
              )}
            </ul>
          </div>
        </section>
        <div className="over-side on-line col-start-2 row-start-2 flex items-end pb-3 max-md:hidden">
          <ShareButton skills={skills} />
        </div>
      </div>

      <div ref={field} className="field relative">
        <div aria-hidden="true" className="field-line" />
        {model && (
          <FieldCanvas
            model={model}
            label={`Field of live job ads. ${formatCount(model.over.length)} over the line, ${formatCount(model.n - model.over.length - initial.unscored)} short of it, ${formatCount(initial.unscored)} without a score.`}
            selected={selected}
            onSelect={setSelected}
            onOpen={open}
            onGroup={setList}
            onLayout={setLayout}
            onLand={setLanded}
            covered={opened >= 0 || list !== null}
            describe={describe}
            preview={preview}
          />
        )}

        <div className="pointer-events-none absolute inset-x-0 top-0 w-[70%] border-t border-hairline pt-1.5 pr-3">
          <h2 className="text-sm font-bold">One skill short</h2>
          <p className="text-xs text-ink-2">
            Choose a skill to see its ads cross.
            {shared && (
              <span className="max-md:hidden">
                {" "}
                An ad that two skills would move is drawn once, in the upper row.
              </span>
            )}
          </p>
        </div>

        {/* a leader from each name to its bar */}
        {layout &&
          !layout.narrow &&
          layout.groups.map(
            (group) =>
              group.barLeft !== undefined && (
                <div
                  key={group.key}
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 left-[14.25rem] border-t border-hairline"
                  style={{
                    width: Math.max(0, group.barLeft - 228 - 8),
                    transform: `translateY(${group.top + 26}px)`,
                  }}
                />
              ),
          )}

        <ul aria-label="Skills that move ads over the line">
          {Array.from({ length: 5 }, (_, slot) => {
            const row = shown.rows[slot];
            if (!row) return null;
            const top = slot === 0;
            return (
              <li
                key={slot}
                className="field-row"
                style={{ "--slot": slot } as React.CSSProperties}
              >
                <button
                  type="button"
                  onClick={() => addSkill(row.slug)}
                  onPointerEnter={(e) => e.pointerType === "mouse" && setPreviewSlug(row.slug)}
                  onPointerLeave={() => setPreviewSlug(null)}
                  onFocus={(e) => e.target.matches(":focus-visible") && setPreviewSlug(row.slug)}
                  onBlur={() => setPreviewSlug(null)}
                  className={`pointer-events-auto flex h-11 items-center gap-2 rounded-control border px-3 text-sm whitespace-nowrap transition-colors duration-(--duration-quick) w-full md:w-[13.75rem] ${
                    top
                      ? "border-ink bg-ink text-surface hover:bg-ink-2"
                      : "border-edge bg-surface hover:border-ink hover:bg-raised"
                  }`}
                >
                  <span className="min-w-0 flex-1 truncate text-left font-bold">+ {row.name}</span>
                  {top && (
                    <span className="shrink-0 text-xs font-semibold opacity-80">Learn next</span>
                  )}
                  <span className="w-9 shrink-0 text-right">
                    <Metric
                      id="stack.moved"
                      params={{ ...params, skill: row.slug }}
                      value={row.moved}
                    />
                    <span className="sr-only"> ads would cross the line</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        {layout &&
          rest.map(
            ({ key, value, text }) =>
              value > 0 && (
                <p
                  key={key}
                  className="pointer-events-none absolute top-0 left-0 text-xs text-ink-2 md:w-52 md:text-sm"
                  style={{ transform: `translateY(${groupTop(key)}px)` }}
                >
                  <span
                    data-number-source="/api/field"
                    className="inline-block w-9 text-right font-bold text-ink md:block md:w-full md:text-left md:text-base"
                  >
                    {formatCount(value)}
                  </span>{" "}
                  {text}
                </p>
              ),
          )}

        {layout && (
          <div className="over-column" style={{ transform: `translateY(${pileBottom + 12}px)` }}>
            {best.length > 0 && (
              <div className="max-md:hidden">
                <h2 className="text-sm font-bold">Best matches</h2>
                <ul className="divide-y divide-hairline">
                  {best.map((ad, n) => (
                    // by place, not by ad: a new list must not push rows around
                    <li key={n}>
                      <AdLink ad={ad} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {shown.over > 0 ? (
              <Button variant="quiet" onClick={() => setList("over")} className="-ml-3.5">
                <span className="max-md:hidden">List all of them</span>
                <span className="md:hidden">List them</span>
              </Button>
            ) : (
              <p className="text-sm text-ink-2">No ad is over the line yet.</p>
            )}
          </div>
        )}

        <div className="field-quiet pointer-events-none absolute inset-x-0 border-t border-hairline pt-2">
          <p className="max-w-xl text-sm text-ink-2">
            <Metric id="ads.unscored" value={shown.unscored} className="font-bold text-ink" /> ads
            name fewer than two technologies, so they get no score.
          </p>
        </div>

        {failed && (
          <div role="alert" className="absolute inset-x-0 top-1/2 w-[70%] pr-4">
            {failed}
          </div>
        )}
      </div>

      <div className="flex flex-col items-start gap-3 pt-6">
        <ShareButton skills={skills} className="md:hidden" />
        <details className="w-full">
          <summary className="flex min-h-11 w-fit cursor-pointer items-center text-sm font-semibold underline underline-offset-4">
            Read the field as a table
          </summary>
          <div className="max-w-2xl pt-2">
            <FieldTable summary={shown} />
          </div>
        </details>
      </div>

      <p role="status" className="sr-only">
        {said.text}
      </p>
      <p aria-live="polite" className="sr-only">
        {selectedLine
          ? `${selectedLine.title}, ${selectedLine.company}. ${
              selectedLine.percent === null ? "No score" : `${selectedLine.percent} % match`
            }.`
          : ""}
      </p>

      {list && landed && (
        <AdList
          key={list}
          title={groupTitle(list)}
          total={groupAds(list).length}
          ad={(n) => adLine(payload!, landed, groupAds(list)[n]!)}
          onClose={() => setList(null)}
        />
      )}
      {landed && opened >= 0 && opened < landed.n && (
        <AdSheet
          ref={sheet}
          payload={payload!}
          model={landed}
          ad={opened}
          owned={owned}
          onAdd={addSkill}
          onClose={close}
        />
      )}
    </main>
  );
}
