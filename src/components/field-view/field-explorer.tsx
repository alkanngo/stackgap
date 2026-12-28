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
  bestAds,
  BEST_SHOWN,
  fieldModel,
  summarize,
  type FieldSummary,
  type SkillName,
} from "@/field/summary";
import { createFieldIndex, skillAdCounts } from "@/lib/match";
import {
  selectCanRedo,
  selectCanUndo,
  selectHydrated,
  selectIsExample,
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

/** A group of dots, or all the ads one more skill would move. */
type ListKey = GroupKey | `skill:${string}`;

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
  const [list, setList] = useState<ListKey | null>(null);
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
    dispatch(simulatorActions.add(slug));
  };
  const startWithMine = () => {
    dispatch(simulatorActions.setAll([]));
    requestAnimationFrame(() => stack.current?.querySelector("input")?.focus());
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

  // What the last change did: told where it was made, until the next one.
  const [said, setSaid] = useState<{ model: FieldModel | null; was: FieldModel | null }>({
    model,
    was: null,
  });
  if (model && said.model !== model) setSaid({ model, was: said.model });
  // once the dots are there: by how much the totals moved, and which ads are new over the line
  const change = useMemo(() => {
    if (!landed || landed !== said.model || !said.was) return null;
    const were = new Set(said.was.over);
    const added = landed.owned.filter((s) => !said.was!.owned.includes(s));
    const removed = said.was.owned.filter((s) => !landed.owned.includes(s));
    const one = added.length + removed.length === 1;
    return {
      delta: landed.over.length - said.was.over.length,
      added: one ? added[0] : undefined,
      removed: one ? removed[0] : undefined,
      before: said.was.owned,
      fresh: landed.over.filter((i) => !were.has(i)),
    };
  }, [landed, said]);
  // the reverse of the change on screen, if the history holds it
  const history = useAppSelector((state) => state.simulator);
  const same = (skills: readonly string[] | undefined) =>
    change !== null && skills?.join() === change.before.join();
  const revert = same(history.past.at(-1)?.skills)
    ? simulatorActions.undo
    : same(history.future.at(-1)?.skills)
      ? simulatorActions.redo
      : null;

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

  const slugOf = (skill: number) => payload!.skills[skill]!.slug;
  const groupAds = (key: ListKey): number[] => {
    if (!landed) return NONE;
    if (key === "over") return landed.over;
    if (key.startsWith("skill:")) {
      return landed.rows.find((row) => slugOf(row.skill) === key.slice(6))?.all ?? NONE;
    }
    if (key.startsWith("row")) return landed.rows[Number(key.slice(3))]?.ads ?? NONE;
    return restGroups(landed)[key as "one" | "two" | "more" | "unscored"];
  };
  const groupTitle = (key: ListKey) => {
    if (key.startsWith("skill:")) return `Ads that ${nameOf(key.slice(6))} moves over the line`;
    if (key === "over") return "Ads over the line";
    if (key === "one") return "One rarer skill short";
    if (key === "two") return "Two skills short";
    if (key === "more") return "Three or more skills short";
    if (key === "unscored") return "Ads without a score";
    return `One skill short: ${shown.rows[Number(key.slice(3))]?.name ?? ""}`;
  };

  // rows that have just changed places would take a tap meant for another skill
  const ranking = shown.rows.map((row) => row.slug).join();
  const ranked = useRef({ ranking, at: -Infinity });
  useLayoutEffect(() => {
    if (ranked.current.ranking !== ranking) ranked.current = { ranking, at: performance.now() };
  }, [ranking]);
  const tooSoon = (e: React.MouseEvent) => e.detail > 0 && e.timeStamp - ranked.current.at < 600;

  // the block over the line is followed by the best of its ads, where there is room
  const pileBottom = layout && landed ? layout.overBottom : 0;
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
    const isNew = new Set(change?.fresh);
    return bestAds(payload, landed, roomFor).map((i) => ({
      ...adLine(payload, landed, i),
      fresh: isNew.has(i),
    }));
  }, [payload, landed, change, roomFor]);
  const groupTop = (key: GroupKey) => layout?.groups.find((g) => g.key === key)?.top;
  const rest = [
    { key: "one", value: shown.rest.one, text: "need just one rarer skill" },
    { key: "two", value: shown.rest.two, text: "need two more skills" },
    { key: "more", value: shown.rest.more, text: "need three or more" },
  ] as const;
  const params = { skills: shown.owned };
  // the drawn pitch, once known: the captions beside the bars are placed by it
  // the longest bar decides how wide every row's name may be, so that rows line up
  const thick = layout?.thick ?? THICK;
  const longest = Math.max(1, ...shown.rows.map((row) => Math.ceil(row.drawn / thick)));
  const rowList = useRef<HTMLUListElement>(null);
  const bestList = useRef<HTMLUListElement>(null);
  useNudge(rowList, ranking, "0 0.75rem");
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
          <h1 className="wide text-xl font-extrabold max-sm:text-base min-[1180px]:text-lg">
            Add your skills. Ads you match move over the line.
          </h1>
          <p className="mt-2 text-sm text-ink-2 max-sm:mt-1 max-sm:text-xs min-[1180px]:text-base">
            Match: you have {formatPercent(70)} or more of what an ad asks for.
          </p>
          <section
            aria-labelledby="skills-heading"
            className="min-w-0 pt-3 pb-2 max-sm:pt-1 max-sm:pb-0"
          >
            <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-2">
              <h2 id="skills-heading" className="wide text-base font-bold">
                {isExample ? "Example, not yours" : "Your skills"}
              </h2>
              {isExample && (
                <Button variant="outline" onClick={startWithMine}>
                  Start with mine
                </Button>
              )}
              {(canUndo || canRedo || !isExample) && (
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
              )}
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
              </span>
              <span className="text-sm font-semibold sm:text-lg">
                <span className="max-sm:sr-only">ads </span>over the line
              </span>
            </p>
          </div>

          <div className="field-how pointer-events-none text-right">
            {shown.rows.length > 0 && <h2 className="text-sm font-bold">One more skill</h2>}
            <p role="status" className="text-xs text-ink-2">
              {change ? (
                <span data-testid="done">
                  <strong className="font-bold text-ink">
                    {change.added
                      ? `${nameOf(change.added)} added: `
                      : change.removed
                        ? `${nameOf(change.removed)} removed: `
                        : ""}
                  </strong>
                  {change.delta === 0 ? (
                    "no ad crossed the line."
                  ) : (
                    <>
                      <strong className="font-bold text-over">
                        {change.added && change.delta > 0 ? (
                          <Metric
                            id="stack.moved"
                            params={{ skills: change.before, skill: change.added }}
                            value={change.delta}
                          />
                        ) : (
                          <span data-number-source="difference">
                            {formatCount(Math.abs(change.delta))}
                          </span>
                        )}
                      </strong>{" "}
                      {change.delta === 1 || change.delta === -1 ? "ad " : "ads "}
                      {change.delta > 0 ? "crossed the line (darker dots)." : "fell back."}
                    </>
                  )}{" "}
                  {revert && (
                    <button
                      type="button"
                      aria-label="Undo this change"
                      onClick={() => dispatch(revert())}
                      className="pointer-events-auto -my-3 inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center font-semibold text-ink underline underline-offset-4"
                    >
                      Undo
                    </button>
                  )}
                </span>
              ) : (
                <>
                  <span className="max-sm:hidden">Add one, and its ads cross the line. </span>
                  Each dot is one live ad.
                  <span className="pointer-coarse:hidden"> Pick one to open it.</span>
                </>
              )}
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
                  <div className="field-words">
                    <button
                      type="button"
                      onClick={(e) => {
                        if (tooSoon(e)) return;
                        chose.current = true;
                        addSkill(row.slug);
                      }}
                      className="field-pill pointer-events-auto min-h-11 min-w-0 flex-1 cursor-pointer rounded-control px-2.5 text-left text-sm leading-tight max-sm:px-2 sm:px-3.5"
                    >
                      <span className="font-bold">Add {row.name}</span>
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
                    </button>
                    <button
                      type="button"
                      onClick={(e) => !tooSoon(e) && setList(`skill:${row.slug}`)}
                      className="pointer-events-auto min-h-11 shrink-0 cursor-pointer px-2.5 text-left text-xs font-semibold whitespace-nowrap underline underline-offset-4 max-sm:px-2 sm:text-sm"
                    >
                      See the{" "}
                      <Metric
                        id="stack.moved"
                        params={{ ...params, skill: row.slug }}
                        value={row.moved}
                      />{" "}
                      ads
                    </button>
                  </div>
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
                  <span className="max-sm:sr-only">ads </span>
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
                  <h2 className="text-sm font-bold">Best matches</h2>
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
              <Metric id="ads.unscored" value={shown.unscored} className="font-bold text-ink" /> of{" "}
              <Metric id="ads.live" value={shown.live} /> live ads, read{" "}
              <time dateTime={shown.generatedAt}>
                {dateFormat.format(new Date(shown.generatedAt))}
              </time>
              , name fewer than two technologies and get no score.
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
