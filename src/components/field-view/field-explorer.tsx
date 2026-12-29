"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/button";
import { Metric } from "@/components/metric";
import { formatCount, formatPercent } from "@/lib/format";
import { plural } from "@/lib/plural";
import { ShareButton } from "@/components/report/share-button";
import { SkillCombobox, type SkillOption } from "@/components/skill-combobox";
import type { FieldPayload, Source } from "@/contract";
import { FieldCanvas } from "@/field/field-canvas";
import { MASS_SHAPES, type BoxKey, type GroupKey } from "@/field/layout";
import { labelTracks, mass } from "@/lib/dot-grid";
import { SHORT_GROUPS } from "@/lib/match/short";
import { restGroups, ZONE, type FieldModel } from "@/field/model";
import {
  adLine,
  bestAds,
  closestSteps,
  type Closest,
  FEW,
  BEST_SHOWN,
  fieldIndex,
  fieldModel,
  summarize,
  type FieldSummary,
  type SkillName,
  type SummaryRow,
} from "@/field/summary";
import { skillAdCounts } from "@/lib/match";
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
import { LearnNext, type Step } from "./learn-next";
import { SkillChips } from "./skill-chips";
import { useSheetHistory } from "./use-sheet-history";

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

/** How many next steps the row holds. */
const STEPS = 5;

const listFormat = new Intl.ListFormat("en-GB");

const SOURCE_NAMES: [Source, string][] = [
  ["platsbanken", "Platsbanken"],
  ["greenhouse", "Greenhouse"],
  ["ashby", "Ashby"],
];

/** The empty box of a group of dots: the canvas measures it and fills it. */
function Dots({ group }: { group: BoxKey }) {
  return <div aria-hidden="true" data-dots={group} className={`dots dots-${group}`} />;
}

/** Whether `model` is what the pressed step leads to. */
const gives = (taken: { steps: Step[]; at: number; from: FieldModel }, model: FieldModel) =>
  model.owned.join() === [...taken.from.owned, ...taken.steps[taken.at]!.added].join();

/** The Field page body. Needs the providers above it. */
export function FieldExplorer({ payload, initial, names, failed }: FieldExplorerProps) {
  const dispatch = useAppDispatch();
  useUndoRedoShortcuts();
  const skills = useAppSelector(selectSkills);
  const owned = useAppSelector(selectSkillSet);
  const isExample = useAppSelector(selectIsExample);
  const example = useAppSelector((state) => state.simulator.example);
  const hydrated = useAppSelector(selectHydrated);
  const canUndo = useAppSelector(selectCanUndo);
  const canRedo = useAppSelector(selectCanRedo);

  const index = useMemo(() => payload && fieldIndex(payload), [payload]);
  const model = useMemo(
    // not before the saved stack is read: the dots would set out from the example
    () => (payload && hydrated ? fieldModel(payload, owned) : null),
    [payload, hydrated, owned],
  );
  const shown = useMemo(
    () => (payload && model ? summarize(payload, model) : initial),
    [payload, model, initial],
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

  /** The pressed button: it keeps its place until the next action, so nothing moves under it. */
  const [taken, setTaken] = useState<{ steps: Step[]; at: number; from: FieldModel } | null>(null);
  /**
   * The change in steps. While ads are only gained, the page stays laid out as before (`held`)
   * until they have landed, so the mass closes up after the flight, not under it.
   */
  const [track, setTrack] = useState<{
    model: FieldModel | null;
    was: FieldModel | null;
    held: FieldModel | null;
  }>({ model, was: null, held: null });
  /** The model whose dots have landed. */
  const [landedOn, setLandedOn] = useState<FieldModel | null>(null);
  if (model && track.model !== model) {
    const was = track.model;
    const gain =
      was !== null &&
      was.n === model.n &&
      model.over.length > was.over.length &&
      was.over.every((i) => model.zone[i] === ZONE.over);
    const before = track.held && landedOn !== was ? track.held : was;
    setTrack({ model, was, held: gain ? before : null });
    // any other change ends it, and nothing brings it back
    if (taken && !gives(taken, model)) setTaken(null);
    setLandedOn(null);
  }
  const placed = model && track.held && landedOn !== model ? track.held : model;
  const flying = placed !== model;

  const [selected, setSelected] = useState(-1);
  const [opened, setOpened] = useState(-1);
  const [list, setList] = useState<ListKey | null>(null);
  /** On a wide screen: where the field's left side is, for a list to stand on it. */
  const [panel, setPanel] = useState<{ left: number; width: number }>();
  const sheet = useRef<HTMLElement>(null);
  const stack = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLElement>(null);
  /** What the total says, and what it said when the dots set out. */
  const written = useRef(initial.over);
  const counted = useRef(initial.over);

  const closeList = useSheetHistory(list !== null, () => setList(null));
  const closeAd = useSheetHistory(opened >= 0, () => {
    setOpened(-1);
    setSelected(-1);
  });
  const open = (ad: number) => {
    if (ad < 0) {
      if (opened >= 0) closeAd();
      return;
    }
    setOpened(ad);
    // after it has rendered
    requestAnimationFrame(() => sheet.current?.focus({ preventScroll: true }));
  };
  const close = () => {
    closeAd();
    main.current?.querySelector<HTMLElement>("[role=application]")?.focus({ preventScroll: true });
  };

  const openList = (key: ListKey) => {
    const line = main.current!.querySelector("[data-line]")!.getBoundingClientRect();
    const left = main.current!.querySelector(".stage")!.getBoundingClientRect().left;
    setPanel({ left, width: line.right - left });
    setList(key);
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
      const left = stack.current?.querySelectorAll<HTMLButtonElement>("li[data-chip] button");
      const next = left?.[Math.min(at, left.length - 1)];
      (next ?? stack.current?.querySelector("input"))?.focus();
    });
  };

  // the total counts with the dots as they land; written straight into its text, as this happens
  // on every frame
  const onProgress = useCallback((to: FieldModel, share: number) => {
    const node = main.current?.querySelector('.goal [data-metric="stack.over"]')?.firstChild;
    if (node) {
      if (share === 0) counted.current = written.current;
      const goal = to.over.length;
      const now = Math.round(counted.current + (goal - counted.current) * share);
      written.current = now;
      node.nodeValue = formatCount(now);
    }
    if (share === 1) setLandedOn(to);
  }, []);

  // by how much the total moves, and which ads are new over the line
  const change = useMemo(() => {
    const { was } = track;
    // emptying the stack is a fresh start, not a loss to report
    if (!model || model !== track.model || !was || model.owned.length === 0) return null;
    const were = new Set(was.over);
    const added = model.owned.filter((s) => !was.owned.includes(s));
    const removed = was.owned.filter((s) => !model.owned.includes(s));
    return {
      delta: model.over.length - was.over.length,
      added,
      removed,
      before: was.owned,
      fresh: model.over.filter((i) => !were.has(i)),
    };
  }, [model, track]);

  const describe = (ad: number) => {
    const line = adLine(payload!, model!, ad);
    const over = model!.zone[ad] === ZONE.over;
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
  const selectedLine = model && selected >= 0 ? adLine(payload!, model, selected) : null;

  const slugOf = (skill: number) => payload!.skills[skill]!.slug;
  const rowFor = (slug: string) => model?.rows.find((row) => slugOf(row.skill) === slug);
  const groupAds = (key: ListKey): number[] => {
    if (!model) return NONE;
    if (key === "over") return model.over;
    if (key.startsWith("skill:")) return rowFor(key.slice(6))?.all ?? NONE;
    return restGroups(model)[key as "one" | "two" | "more" | "unscored"];
  };
  const groupTitle = (key: ListKey) => {
    if (key.startsWith("skill:")) return `Ads that ${nameOf(key.slice(6))} moves over the line`;
    if (key === "over") return "Ads over the line";
    if (key === "one") return "One skill short";
    if (key === "two") return "Two skills short";
    if (key === "more") return "Three or more skills short";
    return "Ads without a score";
  };

  const best = useMemo(() => {
    if (!payload || !model) return shown.best.map((ad) => ({ ...ad, fresh: false }));
    const isNew = new Set(change?.fresh);
    return bestAds(payload, model, BEST_SHOWN).map((i) => ({
      ...adLine(payload, model, i),
      fresh: isNew.has(i),
    }));
  }, [payload, model, change, shown]);
  // while dots are on their way, everything written around them is as it was before the change
  const view = useMemo(
    () => (payload && placed && flying ? summarize(payload, placed) : shown),
    [payload, placed, flying, shown],
  );

  // when no single skill moves an ad, the nearest step that does
  const stuck = view.rows.length === 0;
  const thin = stuck || view.rows[0]!.moved < FEW;
  // pairing every skill with every other takes a while: in a task of its own, and only when the
  // single skills offer little
  const [paired, setPaired] = useState<{ steps: Closest; owned: string[] } | null>(null);
  const basis = placed;
  useEffect(() => {
    if (!payload || !basis || !thin) return;
    const later = window.setTimeout(() =>
      setPaired({ steps: closestSteps(payload, basis), owned: basis.owned }),
    );
    return () => clearTimeout(later);
  }, [payload, basis, thin]);
  const next = thin && paired?.owned.join() === view.owned.join() ? paired : null;

  const empty = view.owned.length === 0;
  const single = (row: SummaryRow): Step => ({
    key: row.slug,
    name: row.name,
    added: [row.slug],
    count: row.moved,
    metric: { id: "stack.moved", params: { skills: view.owned, skill: row.slug } },
  });
  const pairs = (next?.steps.pairs ?? []).map((pair): Step => {
    const [first, second] = [slugOf(pair.first), slugOf(pair.second)];
    return {
      key: `${first} ${second}`,
      name: `${nameOf(first)} and ${nameOf(second)}`,
      added: [first, second],
      count: pair.ads,
      metric: { id: "stack.pair", params: { skills: next!.owned, first, second } },
    };
  });
  // with no skills yet, the ones asked for most; one alone moves nothing, so two pairs with them
  const starters = [...options]
    .sort((a, b) => b.ads - a.ads)
    .slice(0, STEPS - Math.min(2, pairs.length))
    .map((skill): Step => ({
      key: skill.slug,
      name: skill.name,
      added: [skill.slug],
      count: skill.ads,
      metric: { id: "skill.ads", params: { skill: skill.slug } },
    }));
  const listedSteps = (
    empty ? [...starters, ...pairs.slice(0, 2)] : [...view.rows.map(single), ...pairs]
  ).slice(0, STEPS);

  const pressed = model && taken && gives(taken, model) ? taken : null;
  const steps: Step[] = !pressed
    ? listedSteps
    : flying
      ? pressed.steps
      : [
          ...listedSteps.slice(0, pressed.at),
          pressed.steps[pressed.at]!,
          ...listedSteps.slice(pressed.at),
        ].slice(0, STEPS);
  const take = (step: Step, at: number) => {
    if (model) setTaken({ steps, at, from: model });
    dispatch(
      step.added.length === 1
        ? simulatorActions.add(step.added[0]!)
        : simulatorActions.addAll(step.added),
    );
  };

  /** The skill under the pointer or the keyboard. */
  const [pointed, setPointed] = useState<Step | null>(null);
  const preview =
    !flying && pointed?.metric.id === "stack.moved" && !model?.owned.includes(pointed.added[0]!)
      ? (rowFor(pointed.added[0]!) ?? null)
      : null;

  // the list behind a row says what each match is now and what the skill would make of it
  const after = useMemo(() => {
    if (!payload || !list?.startsWith("skill:")) return null;
    return fieldModel(payload, [...owned, list.slice(6)]);
  }, [payload, owned, list]);
  const listed = list ? groupAds(list) : NONE;
  const sorted = after
    ? [...listed].sort(
        (a, b) => after.have[b]! * after.total[a]! - after.have[a]! * after.total[b]!,
      )
    : listed;
  const listLine = (n: number) => {
    const line = adLine(payload!, model!, sorted[n]!);
    return after ? { ...line, after: adLine(payload!, after, sorted[n]!).percent! } : line;
  };

  // the example is someone else's, however many skills of their own the visitor has put to it
  const extra = skills.filter((slug) => !example.includes(slug));
  const dropped = example.some((slug) => !skills.includes(slug));
  const changed = extra.length > 0 || dropped;
  /** What was added to or taken from the example, where that can be said in a few words. */
  const amended = !changed
    ? ""
    : !dropped && extra.length <= 2
      ? `, with ${listFormat.format(extra.map(nameOf))} added`
      : ", changed";

  const params = { skills: shown.owned };
  const further = view.rest.two + view.rest.more;
  const oneAway = view.short - further;
  const counts = SHORT_GROUPS.map(([key]) => view.rest[key]);
  // the lists of the row's skills, one tab each
  const tabs = steps.flatMap((step) =>
    step.metric.id === "stack.moved" && step.key !== pressed?.steps[pressed.at]!.key
      ? [
          {
            key: step.key,
            selected: list === `skill:${step.key}`,
            onSelect: () => setList(`skill:${step.key}`),
            label: (
              <>
                {step.name} +<Metric {...step.metric} value={step.count} />
              </>
            ),
          },
        ]
      : [],
  );
  const gained = change && !flying;
  const marked = gained ? change.fresh : NONE;

  return (
    <main ref={main} data-own-line>
      <div className="field-top">
        <h1 className="wide field-title">How far do your skills reach?</h1>
        <p className="field-lede">
          Each dot is one real job ad: <Metric id="ads.live" value={shown.live} /> live on{" "}
          <time dateTime={shown.generatedAt}>{dateFormat.format(new Date(shown.generatedAt))}</time>
          , from{" "}
          {SOURCE_NAMES.map(([source, name], i) => (
            <span key={source}>
              {i > 0 && ", "}
              {name} (<Metric id={`ads.live.${source}`} value={shown.sources[source]} />)
            </span>
          ))}
          .
        </p>
        <section ref={stack} aria-labelledby="skills-heading" className="skills">
          <h2 id="skills-heading" className="text-sm font-bold">
            My skills
          </h2>
          <SkillChips skills={skills} nameOf={nameOf} onRemove={removeSkill} />
          <div className="skills-input">
            <SkillCombobox label="Add a skill" options={options} owned={owned} onAdd={addSkill} />
          </div>
          <div className="skills-history">
            {(
              [
                ["Undo", true, canUndo, simulatorActions.undo],
                ["Redo", canRedo, canRedo, simulatorActions.redo],
                [
                  "Reset",
                  canUndo || canRedo || !isExample,
                  !isExample || changed,
                  simulatorActions.reset,
                ],
              ] as const
            ).map(
              ([label, there, can, action]) =>
                there && (
                  <Button
                    key={label}
                    variant="quiet"
                    aria-disabled={!can}
                    onClick={() => can && dispatch(action())}
                    className="aria-disabled:opacity-40"
                  >
                    {label}
                  </Button>
                ),
            )}
          </div>
          <div className="skills-note">
            <p>
              {isExample ? (
                <>
                  This is an example<span className="max-sm:sr-only">{amended}</span>.
                </>
              ) : skills.length === 0 ? (
                "Add the skills you know."
              ) : (
                "Saved in this browser."
              )}
            </p>
            {isExample && (
              <>
                <button type="button" className="skills-link" onClick={startWithMine}>
                  Start with mine
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  className="skills-link"
                  onClick={() => dispatch(simulatorActions.keep())}
                >
                  Keep these as mine
                </button>
              </>
            )}
          </div>
          <ShareButton skills={skills} className="share" />
        </section>
      </div>

      <div className="stage">
        {/* first, so that the words are painted over it where they take a pointer */}
        {model && placed && (
          <FieldCanvas
            model={model}
            placed={placed}
            marked={marked}
            preview={preview?.all ?? NONE}
            label={`Field of live job ads. ${formatCount(model.over.length)} over the line, ${formatCount(model.n - model.over.length - initial.unscored)} short of it, ${formatCount(initial.unscored)} without a score.`}
            selected={selected}
            onSelect={setSelected}
            onOpen={open}
            onGroup={openList}
            onProgress={onProgress}
            covered={opened >= 0 || list !== null}
            describe={describe}
          />
        )}
        <div className="on-field">
          <div className="reach">
            <div data-flow data-line className="mass">
              {Object.entries(MASS_SHAPES).map(([name, { aspect, gap, minRows }]) => (
                <ul
                  key={name}
                  className={`group-labels ${name === "phone" ? "sm:hidden" : "max-sm:hidden"}`}
                  style={{
                    gridTemplateColumns: labelTracks(mass(counts, aspect, gap, minRows, true)),
                  }}
                >
                  {SHORT_GROUPS.map(([key, long, brief], at) => ({ key, long, brief, at }))
                    .filter(({ at }) => counts[at]! > 0)
                    .map(({ key, long, brief, at }, k) => (
                      <li key={key} className="group-label" style={{ gridColumn: 2 + 2 * k }}>
                        <span className="group-count">
                          {key === "one" ? (
                            <Metric
                              id="stack.reach.one"
                              params={{ skills: view.owned }}
                              value={oneAway}
                            />
                          ) : (
                            <span data-number-source="/api/field">{formatCount(counts[at]!)}</span>
                          )}
                        </span>
                        <span data-number-source="definition">
                          {name === "phone" ? brief : long}
                        </span>
                      </li>
                    ))}
                </ul>
              ))}
              <div
                aria-hidden="true"
                data-dots="mass"
                className="dots dots-mass"
                style={
                  {
                    "--phone": MASS_SHAPES.phone.aspect,
                    "--wide": MASS_SHAPES.wide.aspect,
                  } as React.CSSProperties
                }
              />
            </div>
            <div data-flow className="goal">
              <p className="line-label">
                <span data-number-source="definition">{formatPercent(70)}</span> match or more
              </p>
              <h2 className="sr-only">Ads you match</h2>
              <p
                className="reach-total"
                style={{ "--chars": formatCount(shown.over).length } as React.CSSProperties}
              >
                <Metric id="stack.over" params={params} value={shown.over} />
              </p>
              <p className="goal-name">{plural(shown.over, "ad you match", "ads you match")}</p>
              <p className="goal-rule">
                you cover at least <span data-number-source="definition">{formatPercent(70)}</span>{" "}
                of what they ask
              </p>
              <p role="status" className="goal-delta">
                {gained && (
                  <span data-testid="done">
                    <span data-testid="delta" className="font-bold text-over">
                      {change.delta < 0 ? "−" : "+"}
                      <span data-number-source="difference">
                        {formatCount(Math.abs(change.delta))}
                      </span>
                    </span>{" "}
                    {change.added.length > 0 && change.removed.length === 0
                      ? `from ${listFormat.format(change.added.map(nameOf))}`
                      : change.removed.length === 1 && change.added.length === 0
                        ? `without ${nameOf(change.removed[0]!)}`
                        : ""}
                  </span>
                )}
              </p>
              <p data-testid="preview" className="goal-preview">
                {preview && model && (
                  <>
                    With {nameOf(pointed!.added[0]!)}:{" "}
                    <span data-number-source="sum" className="font-bold">
                      {formatCount(model.over.length + preview.moved)}
                    </span>
                  </>
                )}
              </p>
              <Dots group="over" />
            </div>
          </div>

          <LearnNext
            title={empty ? "Tap the ones you know" : "Learn next"}
            hint={empty ? "asked for most" : "ads it moves over"}
            steps={steps}
            done={pressed ? pressed.steps[pressed.at]!.key : null}
            busy={flying}
            onTake={take}
            onSee={(skill) => openList(`skill:${skill}`)}
            onPoint={setPointed}
          />

          <section data-flow aria-labelledby="noscore" className="noscore">
            <h2 id="noscore" className="sr-only">
              No score
            </h2>
            <p className="text-xs text-ink-2">
              <Metric id="ads.unscored" value={shown.unscored} className="font-bold text-ink" />{" "}
              more {plural(shown.unscored, "ad names", "ads name")} fewer than two skills, so{" "}
              {plural(shown.unscored, "it has", "they have")} no score.
            </p>
            <Dots group="unscored" />
          </section>
        </div>

        {failed && (
          <div role="alert" className="field-failed">
            {failed}
          </div>
        )}
      </div>

      <section aria-labelledby="best-heading" className="best">
        <h2 id="best-heading" className="column-head">
          Best matches
        </h2>
        {best.length > 0 && (
          <ul aria-label="Best matches" className="best-list">
            {best.map((ad, slot) => (
              <li
                key={ad.id}
                data-key={ad.id}
                data-slot={slot}
                className="best-row border-b border-hairline"
              >
                <AdLink ad={ad} fresh={ad.fresh} even />
              </li>
            ))}
          </ul>
        )}
        {shown.over > 0 ? (
          <Button variant="quiet" onClick={() => openList("over")} className="-ml-3.5">
            List all
          </Button>
        ) : (
          <p className="text-sm text-ink-2">No ad is over the line yet.</p>
        )}
        {stuck && next && next.steps.pairs.length === 0 && next.steps.ads.length > 0 && (
          <div data-testid="next-steps" className="max-w-2xl pt-4">
            <p id="closest" className="text-sm text-ink-2">
              The closest ads, and what they still ask for:
            </p>
            <ul aria-labelledby="closest" className="mt-1">
              {next.steps.ads.map(({ ad, missing }) => (
                <li key={ad} className="border-b border-hairline">
                  <AdLink ad={adLine(payload!, model!, ad)} />
                  <p className="pb-2 text-xs text-ink-2">
                    Also asks for {missing.map((skill) => payload!.skills[skill]!.name).join(", ")}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        )}
        <details className="w-full pt-4">
          <summary className="flex min-h-11 w-fit cursor-pointer items-center text-sm font-semibold underline underline-offset-4">
            Read the field as a table
          </summary>
          <div className="max-w-2xl pt-2">
            <FieldTable summary={shown} />
          </div>
        </details>
      </section>

      <p aria-live="polite" className="sr-only">
        {selectedLine
          ? `${selectedLine.title}, ${selectedLine.company}. ${
              selectedLine.percent === null
                ? "No score"
                : `${formatPercent(selectedLine.percent)} match`
            }.`
          : ""}
      </p>

      {list && model && (
        <AdList
          key={list.startsWith("skill:") ? "skill" : list}
          tabs={list.startsWith("skill:") ? tabs : undefined}
          title={groupTitle(list)}
          total={sorted.length}
          ad={listLine}
          adding={list.startsWith("skill:") ? nameOf(list.slice(6)) : undefined}
          panel={panel}
          onClose={closeList}
        />
      )}
      {model && opened >= 0 && opened < model.n && (
        <AdSheet
          ref={sheet}
          payload={payload!}
          model={model}
          ad={opened}
          owned={owned}
          onAdd={addSkill}
          onClose={close}
        />
      )}
    </main>
  );
}
