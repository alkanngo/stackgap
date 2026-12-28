"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/button";
import { Chip } from "@/components/chip";
import { Metric } from "@/components/metric";
import { formatCount, formatPercent } from "@/lib/format";
import { ShareButton } from "@/components/report/share-button";
import { SkillCombobox, type SkillOption } from "@/components/skill-combobox";
import type { FieldPayload } from "@/contract";
import { FieldCanvas } from "@/field/field-canvas";
import { THICK, type FieldLayout, type GroupKey } from "@/field/layout";
import { restGroups, ZONE, zoneCounts, type FieldModel } from "@/field/model";
import {
  adLine,
  BEST_SHOWN,
  fieldModel,
  summarize,
  type FieldSummary,
  type SkillName,
} from "@/field/summary";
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
import { useNudge } from "./use-nudge";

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
  const totals = useRef<HTMLDivElement>(null);
  /** What the two totals read when the dots set out. */
  const counted = useRef({ over: 0, short: 0 });
  const wordsBottom = useCallback(() => stack.current?.getBoundingClientRect().bottom ?? 0, []);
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

  // the totals count with the dots as they land; written straight into their text, as this
  // happens on every frame
  const onProgress = useCallback((to: FieldModel, share: number) => {
    const text = (id: "over" | "short") =>
      totals.current?.querySelector(`[data-metric="stack.${id}"]`)?.firstChild;
    const goal = { over: to.over.length, short: zoneCounts(to).short };
    for (const id of ["over", "short"] as const) {
      const node = text(id);
      if (!node) continue;
      if (share === 0) counted.current[id] = Number(node.nodeValue!.replace(/\D/g, ""));
      const from = counted.current[id];
      node.nodeValue = formatCount(Math.round(from + (goal[id] - from) * share));
    }
  }, []);

  // a chosen row leaves the list once its dots have landed: hand focus to the new first row
  const chose = useRef(false);
  useLayoutEffect(() => {
    if (!chose.current) return;
    chose.current = false;
    if (document.activeElement === document.body) {
      field.current?.querySelector<HTMLElement>(".field-pill")?.focus({ preventScroll: true });
    }
  }, [landed]);

  const preview = useMemo(
    () =>
      previewSlug && index && model
        ? Array.from(previewSkill(index, owned, previewSlug).crossing)
        : NONE,
    [previewSlug, index, owned, model],
  );

  // What the last change did: said once for those who cannot see it, and shown until the next.
  const [said, setSaid] = useState<{
    model: FieldModel | null;
    was: FieldModel | null;
    text: string;
  }>({ model, was: null, text: "" });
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
    setSaid({ model, was: before, text });
  }
  // once the dots are there: by how much the totals moved, and which ads are new over the line
  const change = useMemo(() => {
    if (!landed || landed !== said.model || !said.was) return null;
    const were = new Set(said.was.over);
    const added = landed.owned.filter((s) => !said.was!.owned.includes(s));
    return {
      delta: landed.over.length - said.was.over.length,
      // one skill added to the stack: the difference is a number the database can check
      skill:
        added.length === 1 && landed.owned.length === said.was.owned.length + 1 ? added[0]! : null,
      before: said.was.owned,
      fresh: landed.over.filter((i) => !were.has(i)),
    };
  }, [landed, said]);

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
            : `${formatPercent(line.percent)} match, ${over ? "over" : "short of"} the line`}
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

  // the block over the line is followed by the best of its ads, where there is room, the new
  // ones first; with space for the outlines of a previewed skill, so that hovering moves nothing
  const most = Math.max(0, ...shown.rows.map((row) => row.moved));
  const pileBottom = layout && landed ? layout.overBottom(layout.mode === "phone" ? 0 : most) : 0;
  const phone = layout?.mode === "phone";
  // on a phone the titles take two lines, and there are three of them at the least
  const roomFor = layout
    ? Math.min(
        phone ? 6 : BEST_SHOWN,
        Math.max(phone ? 3 : 0, Math.floor((layout.main - pileBottom - 96) / 56)),
      )
    : 0;
  const best = useMemo(() => {
    if (!payload || !landed) return [];
    const fresh = change?.fresh ?? [];
    const isNew = new Set(fresh);
    // landed.over is already best first
    const first = landed.over.filter((i) => isNew.has(i)).slice(0, 3);
    const rest = landed.over.filter((i) => !first.includes(i));
    return [...first, ...rest]
      .slice(0, roomFor)
      .map((i) => ({ ...adLine(payload, landed, i), fresh: isNew.has(i) }));
  }, [payload, landed, change, roomFor]);
  const groupTop = (key: GroupKey) => layout?.groups.find((g) => g.key === key)?.top;
  const rest = [
    { key: "one", value: shown.rest.one, text: "one other skill short" },
    { key: "two", value: shown.rest.two, text: "two skills short" },
    { key: "more", value: shown.rest.more, text: "three or more skills short" },
  ] as const;
  const params = { skills: shown.owned };
  // the drawn pitch, once known: the captions beside the bars are placed by it
  // the longest bar decides how wide every row's name may be, so that rows line up
  const thick = layout?.thick ?? THICK;
  const longest = Math.max(1, ...shown.rows.map((row) => Math.ceil(row.drawn / thick)));
  const rowList = useRef<HTMLUListElement>(null);
  const bestList = useRef<HTMLUListElement>(null);
  useNudge(rowList, shown.rows.map((row) => row.slug).join(), "0 0.75rem");
  useNudge(bestList, best.map((ad) => ad.id).join(), "0.75rem 0");
  const starters = shown.owned.length === 0 && skills.length === 0;
  const common = [...options].sort((a, b) => b.ads - a.ads).slice(0, 6);
  const fieldStyle = {
    "--scored": shown.short + shown.over,
    "--unscored": shown.unscored,
    ...(layout && {
      // the bars' grid step, the length of the longest bar and the height of a row
      "--px": `${layout.bigPitch / layout.dpr}px`,
      "--barw": `${(longest * layout.bigPitch) / layout.dpr}px`,
      "--row": `${layout.rowHeight}px`,
      "--foot": `${layout.main}px`,
      height: layout.height,
    }),
  } as React.CSSProperties;

  return (
    <main data-own-line>
      <div className="stage">
        {/* beside the bars on wide screens, above the field otherwise */}
        <div ref={stack} className="words">
          <h1 className="wide text-xl font-extrabold">How far your skills reach</h1>
          <p className="mt-2 text-sm text-ink-2 max-sm:mt-1 max-sm:text-xs min-[1180px]:text-base">
            An ad is over the line when you have at least {formatPercent(70)} of what it asks for.{" "}
            <Metric id="ads.live" value={shown.live} /> live ads, read{" "}
            <time dateTime={shown.generatedAt}>
              {dateFormat.format(new Date(shown.generatedAt))}
            </time>
            .
          </p>
          <section
            aria-labelledby="skills-heading"
            className="min-w-0 pt-3 pb-2 max-sm:pt-1 max-sm:pb-0"
          >
            <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-2">
              <h2 id="skills-heading" className="wide text-base font-bold">
                {isExample ? "Example skills" : "Your skills"}
              </h2>
              <div className="-mr-2 flex">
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
                    className="px-2 aria-disabled:opacity-40"
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </div>
            <div className="mt-1 flex items-start gap-2">
              <div className="min-w-0 flex-1 sm:max-w-72">
                <SkillCombobox
                  label="Add a skill you know"
                  options={options}
                  owned={owned}
                  onAdd={addSkill}
                />
              </div>
              <ShareButton skills={skills} className="shrink-0 pt-0.5" />
            </div>
            <ul
              ref={chips}
              aria-label="Skills counted as yours"
              className="chips"
              data-starters={starters || undefined}
            >
              {skills.map((slug, at) => (
                <li key={slug}>
                  <Chip
                    pressed
                    onToggle={() => removeSkill(slug, at)}
                    label={`Remove ${nameOf(slug)}`}
                  >
                    {nameOf(slug)}
                  </Chip>
                </li>
              ))}
              {starters && (
                <li className="w-full max-sm:pt-1">
                  <p id="starters" className="text-sm font-semibold">
                    Tap the ones you know. These are asked for most:
                  </p>
                  <ul aria-labelledby="starters" className="mt-1 flex flex-wrap gap-1">
                    {common.map((skill) => (
                      <li key={skill.slug}>
                        <Chip pressed={false} onToggle={() => addSkill(skill.slug)}>
                          {skill.name}
                        </Chip>
                      </li>
                    ))}
                  </ul>
                </li>
              )}
            </ul>
          </section>
        </div>

        <div ref={field} className="field relative" style={fieldStyle}>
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
              onProgress={onProgress}
              wordsBottom={wordsBottom}
              covered={opened >= 0 || list !== null}
              describe={describe}
              preview={preview}
            />
          )}

          <div ref={totals}>
            <p className="hero hero-short pointer-events-none text-ink-2">
              <Metric
                id="stack.short"
                params={params}
                value={shown.short}
                className="narrow text-display font-bold"
              />
              <span className="text-sm font-semibold sm:text-lg">ads short of the line</span>
            </p>
            <p className="hero hero-over pointer-events-none text-over">
              <span className="flex items-baseline gap-1.5">
                <Metric
                  id="stack.over"
                  params={params}
                  value={shown.over}
                  className="narrow text-display font-bold"
                />
                {change && change.delta !== 0 && (
                  <span data-testid="delta" className="text-lg font-bold sm:text-xl">
                    {change.delta > 0 ? "+" : "−"}
                    {change.skill ? (
                      <Metric
                        id="stack.moved"
                        params={{ skills: change.before, skill: change.skill }}
                        value={change.delta}
                      />
                    ) : (
                      <span data-number-source="difference">
                        {formatCount(Math.abs(change.delta))}
                      </span>
                    )}
                  </span>
                )}
              </span>
              <span className="text-sm font-semibold sm:text-lg">
                <span className="max-sm:sr-only">ads </span>over the line
              </span>
            </p>
          </div>

          <div className="field-how pointer-events-none text-right">
            {shown.rows.length > 0 && <h2 className="text-sm font-bold">One more skill</h2>}
            <p className="text-xs text-ink-2">
              Each dot is one live ad.{" "}
              <span className="pointer-coarse:hidden">Pick one to open it.</span>
              <span className="hidden pointer-coarse:inline">Tap a group to open its ads.</span>
            </p>
          </div>

          <ul ref={rowList} aria-label="Skills that move ads over the line">
            {shown.rows.map((row, slot) => {
              const shared = row.moved - row.drawn;
              return (
                <li
                  key={row.slug}
                  data-key={row.slug}
                  data-slot={slot}
                  className="field-row"
                  data-best={slot === 0 || undefined}
                  style={{ "--slot": slot, "--bar": longest } as React.CSSProperties}
                >
                  <button
                    type="button"
                    onClick={() => {
                      chose.current = true;
                      addSkill(row.slug);
                    }}
                    onPointerEnter={(e) => e.pointerType === "mouse" && setPreviewSlug(row.slug)}
                    onPointerLeave={() => setPreviewSlug(null)}
                    onFocus={(e) => e.target.matches(":focus-visible") && setPreviewSlug(row.slug)}
                    onBlur={() => setPreviewSlug(null)}
                    className="field-pill pointer-events-auto flex min-h-11 items-center gap-2 rounded-control px-2.5 text-left text-sm leading-tight max-sm:flex-col max-sm:items-start max-sm:justify-center max-sm:gap-0 max-sm:px-2 sm:px-3.5"
                  >
                    <span className="min-w-0 flex-1 max-sm:flex-none">
                      <span className="font-bold">Learn {row.name}</span>{" "}
                      {slot === 0 && (
                        <span className="ml-2 rounded-control bg-ink px-1.5 text-xs font-semibold text-surface max-sm:sr-only">
                          best
                        </span>
                      )}
                      {shared > 0 && (
                        // the dots here are fewer than the number: say where the others are
                        <span data-number-source="/api/field" className="block text-xs text-ink-3">
                          {formatCount(shared)} shared with {row.also ?? "rows above"}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 font-semibold whitespace-nowrap">
                      +
                      <Metric
                        id="stack.moved"
                        params={{ ...params, skill: row.slug }}
                        value={row.moved}
                      />{" "}
                      ads
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          {rest.map(({ key, value, text }) => {
            const top = groupTop(key);
            return (
              value > 0 &&
              top !== undefined && (
                <p
                  key={key}
                  data-moving={said.was ? true : undefined}
                  className="field-caption text-xs text-ink-2 sm:text-sm"
                  style={{ transform: `translateY(${top}px)` }}
                >
                  <span data-number-source="/api/field" className="font-bold text-ink">
                    {formatCount(value)}
                  </span>{" "}
                  <span className="max-sm:sr-only">ads are </span>
                  {text}
                </p>
              )
            );
          })}

          {layout && (
            <div
              className="over-column"
              style={{ transform: `translateY(${pileBottom + (phone ? 8 : 12)}px)` }}
            >
              {best.length > 0 && (
                <div>
                  <h2 className="text-sm font-bold">
                    {best.some((ad) => ad.fresh) ? "New and best" : "Best matches"}
                  </h2>
                  <ul
                    ref={bestList}
                    aria-label="Best matches"
                    className="relative [--best-row:3.5rem]"
                    style={{ height: `calc(${best.length} * var(--best-row))` }}
                  >
                    {/* in the order of the ids, so that the document never reorders */}
                    {best
                      .map((ad, slot) => ({ ad, slot }))
                      .sort((a, b) => (a.ad.id < b.ad.id ? -1 : 1))
                      .map(({ ad, slot }) => (
                        <li
                          key={ad.id}
                          data-key={ad.id}
                          className="best-row border-b border-hairline"
                          data-slot={slot}
                          style={{ "--slot": slot } as React.CSSProperties}
                        >
                          <AdLink ad={ad} fresh={ad.fresh} />
                        </li>
                      ))}
                  </ul>
                </div>
              )}
              {shown.over > 0 ? (
                <Button variant="quiet" onClick={() => setList("over")} className="-ml-3.5">
                  <span className="max-sm:hidden">List all of them</span>
                  <span className="sm:hidden">List all</span>
                </Button>
              ) : (
                <p className="text-sm text-ink-2">No ad is over the line yet.</p>
              )}
            </div>
          )}

          <div
            // it travels with the dots below it, but not when the page first sets itself
            data-moving={said.was ? true : undefined}
            className="field-quiet pointer-events-none absolute inset-x-0 border-t border-hairline pt-2"
          >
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
      </div>

      <div className="pt-2">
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
              selectedLine.percent === null
                ? "No score"
                : `${formatPercent(selectedLine.percent)} match`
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
