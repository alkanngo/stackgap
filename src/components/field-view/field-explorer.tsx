"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/button";
import { Chip } from "@/components/chip";
import { Metric } from "@/components/metric";
import { formatCount, formatPercent } from "@/lib/format";
import { ShareButton } from "@/components/report/share-button";
import { SkillCombobox, type SkillOption } from "@/components/skill-combobox";
import type { FieldPayload } from "@/contract";
import { FieldCanvas } from "@/field/field-canvas";
import { THICK, type FieldLayout, type GroupKey } from "@/field/layout";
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

  // the block over the line is followed by the best of its ads, where there is room;
  // with space for the outlines of a previewed skill, so that hovering moves nothing
  const most = Math.max(0, ...shown.rows.map((row) => row.moved));
  const pileBottom = layout && landed ? layout.overBottom(most) : 0;
  const roomFor = layout ? Math.max(0, Math.floor((layout.main - pileBottom - 96) / 56)) : 0;
  const best = shown.best.slice(0, roomFor);
  const groupTop = (key: GroupKey) => layout?.groups.find((g) => g.key === key)?.top;
  const rest = [
    { key: "one", value: shown.rest.one, text: "ads are one other skill short" },
    { key: "two", value: shown.rest.two, text: "ads are two skills short" },
    { key: "more", value: shown.rest.more, text: "ads are three or more skills short" },
  ] as const;
  const params = { skills: shown.owned };
  const moving = model !== null && landed !== null && model !== landed;
  // the drawn pitch, once known: the captions beside the bars are placed by it
  const fieldStyle = {
    "--scored": shown.short + shown.over,
    "--unscored": shown.unscored,
    ...(layout && {
      "--px": `${layout.pitch / layout.dpr}px`,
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
          <p className="mt-2 text-sm text-ink-2 min-[1180px]:text-base">
            An ad is over the line when you have at least {formatPercent(70)} of what it asks for.{" "}
            <Metric id="ads.live" value={shown.live} /> live ads, read{" "}
            <time dateTime={shown.generatedAt}>
              {dateFormat.format(new Date(shown.generatedAt))}
            </time>
            .
          </p>
          <section aria-labelledby="skills-heading" className="min-w-0 pt-3 pb-2">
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
            {/* a fixed height: more skills scroll, they do not push the field down */}
            <ul
              ref={chips}
              onScroll={(e) => {
                e.currentTarget.dataset.scrolled = String(e.currentTarget.scrollLeft > 1);
              }}
              aria-label="Skills counted as yours"
              className="chips"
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
              covered={opened >= 0 || list !== null}
              describe={describe}
              preview={preview}
            />
          )}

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
            <Metric
              id="stack.over"
              params={params}
              value={shown.over}
              className="narrow text-display font-bold"
            />
            <span className="text-sm font-semibold sm:text-lg">
              <span className="max-sm:sr-only">ads </span>over the line
            </span>
          </p>

          <div className="field-how pointer-events-none text-right">
            <h2 className="text-sm font-bold">One skill short</h2>
            <p className="text-xs text-ink-2">Choose one and its ads cross the line.</p>
          </div>

          <ul aria-label="Skills that move ads over the line">
            {Array.from({ length: 5 }, (_, slot) => {
              const row = shown.rows[slot];
              if (!row) return null;
              const top = slot === 0;
              const above = row.moved - row.drawn;
              return (
                <li
                  key={slot}
                  className="field-row"
                  style={
                    {
                      "--slot": slot,
                      "--bar": Math.ceil(row.drawn / THICK),
                    } as React.CSSProperties
                  }
                >
                  <button
                    type="button"
                    onClick={() => addSkill(row.slug)}
                    onPointerEnter={(e) => e.pointerType === "mouse" && setPreviewSlug(row.slug)}
                    onPointerLeave={() => setPreviewSlug(null)}
                    onFocus={(e) => e.target.matches(":focus-visible") && setPreviewSlug(row.slug)}
                    onBlur={() => setPreviewSlug(null)}
                    className={`field-pill pointer-events-auto flex h-11 w-full leading-tight items-center gap-2 rounded-control border px-2.5 text-sm whitespace-nowrap transition-colors duration-(--duration-quick) sm:px-3.5 ${
                      top
                        ? "border-ink bg-ink text-surface hover:bg-ink-2"
                        : "border-edge bg-surface hover:border-ink hover:bg-raised"
                    }`}
                  >
                    <span className="min-w-0 flex-1 text-left font-bold whitespace-normal">
                      + {row.name}
                    </span>
                    {top && (
                      <span className="shrink-0 text-xs font-semibold opacity-80">
                        <span className="max-sm:hidden">Learn next</span>
                        <span className="sm:hidden">Next</span>
                      </span>
                    )}
                    {above > 0 && (
                      // the row's dots are fewer than its number: say where the others are
                      <span
                        data-number-source="/api/field"
                        className="ml-auto shrink-0 text-xs opacity-80"
                      >
                        {formatCount(above)} <span className="max-sm:hidden">drawn </span>above
                      </span>
                    )}
                    <span className="w-8 shrink-0 text-right font-semibold">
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

          {rest.map(({ key, value, text }) => {
            const top = groupTop(key);
            return (
              value > 0 &&
              top !== undefined && (
                <p
                  key={key}
                  className="field-caption text-sm text-ink-2"
                  style={{ transform: `translateY(${top}px)` }}
                >
                  <span data-number-source="/api/field" className="font-bold text-ink">
                    {formatCount(value)}
                  </span>{" "}
                  {text}
                </p>
              )
            );
          })}

          {layout && (
            <div className="over-column" style={{ transform: `translateY(${pileBottom + 12}px)` }}>
              {best.length > 0 && (
                // faded while dots fly over it
                <div
                  className={`transition-opacity duration-(--duration-quick) max-sm:hidden ${moving ? "opacity-10" : ""}`}
                >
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
                  <span className="max-sm:hidden">List all of them</span>
                  <span className="sm:hidden">List them</span>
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
