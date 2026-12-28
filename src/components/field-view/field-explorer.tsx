"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/button";
import { Chip } from "@/components/chip";
import { Metric } from "@/components/metric";
import { formatCount, formatPercent } from "@/lib/format";
import { plural } from "@/lib/plural";
import { ShareButton } from "@/components/report/share-button";
import { SkillCombobox, type SkillOption } from "@/components/skill-combobox";
import type { FieldPayload } from "@/contract";
import { FieldCanvas } from "@/field/field-canvas";
import { boxShape, isMass, type GroupKey, type Mode } from "@/field/layout";
import { holdModel, MAX_ROWS, restGroups, ZONE, zoneCounts, type FieldModel } from "@/field/model";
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
import { PhonePile, type Point } from "./phone-pile";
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

/** A row as listed: which box of dots it has, and whether its skill has just been taken. */
type Item = { row: SummaryRow; box: number | null; done: string[] | null };

/** How long the rows stay as they were once the last dot has landed: the ring round it fades. */
const SETTLE_MS = 700;

const listFormat = new Intl.ListFormat("en-GB");

const MODE_NAMES: [Mode, string][] = [
  ["phone", "s"],
  ["tablet", "m"],
  ["wide", "w"],
];

/**
 * The empty box of a group of dots: the canvas measures it and fills it. It has its shape for
 * each viewport from the start, so that nothing moves when the dots arrive.
 */
function Dots({ group, n }: { group: GroupKey; n: number }) {
  if (n === 0) return null;
  const style = Object.fromEntries(
    MODE_NAMES.flatMap(([mode, short]) => {
      const { cols, rows, pitch } = boxShape(group, n, mode);
      return [
        [`--c${short}`, cols],
        [`--r${short}`, rows],
        [`--p${short}`, `${pitch}px`],
      ];
    }),
  );
  return (
    <div
      aria-hidden="true"
      data-dots={group}
      className={isMass(group) ? "dots dots-mass" : "dots"}
      style={style}
    />
  );
}

/** The counts under the three headings, as written while the dots are on their way. */
const COUNTED = ["stack.over", "stack.reach.one", "stack.reach.further"] as const;
type Counts = Record<(typeof COUNTED)[number], number>;

function countsOf(model: FieldModel): Counts {
  const { short, over } = zoneCounts(model);
  let further = 0;
  for (let i = 0; i < model.n; i++) {
    if (model.zone[i] === ZONE.short && model.need[i]! >= 2) further++;
  }
  return { "stack.over": over, "stack.reach.one": short - further, "stack.reach.further": further };
}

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

  const [selected, setSelected] = useState(-1);
  const [opened, setOpened] = useState(-1);
  const [list, setList] = useState<ListKey | null>(null);
  /** On a wide screen: where the field's left side is, for a list to stand on it. */
  const [panel, setPanel] = useState<{ left: number; width: number }>();
  const sheet = useRef<HTMLElement>(null);
  const chips = useRef<HTMLUListElement>(null);
  const totals = useRef<HTMLDivElement>(null);
  /** What the two totals say, and what they said when the dots set out. */
  const written = useRef<Counts | null>(null);
  const counted = useRef<Counts>({
    "stack.over": 0,
    "stack.reach.one": 0,
    "stack.reach.further": 0,
  });
  const stack = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLElement>(null);
  if (written.current === null) {
    const further = initial.rest.two + initial.rest.more;
    written.current = {
      "stack.over": initial.over,
      "stack.reach.one": initial.short - further,
      "stack.reach.further": further,
    };
  }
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
      const left = chips.current?.querySelectorAll("button");
      const next = left?.[Math.min(at, left.length - 1)];
      (next ?? stack.current?.querySelector("input"))?.focus();
    });
  };

  /**
   * A skill taken from a row or a pair. Until its dots have landed the rows stay as they were read,
   * so that what moves is seen to come from the button that was pressed. After that the pressed
   * row stays in its place, saying what it did, until the next change: nothing else moves in under
   * a finger that taps twice.
   */
  const [holding, setHolding] = useState<{
    from: FieldModel;
    /** The rows as they were listed, and the place of the pressed one, or -1 for a pair. */
    items: Item[];
    at: number;
    added: string[];
    landed: boolean;
  } | null>(null);
  // any other change of skills ends it
  const hold =
    holding && model && model.owned.join() === [...holding.from.owned, ...holding.added].join()
      ? holding
      : null;
  // once ended it must not come back with an undo and a redo
  if (holding?.landed && model && !hold) setHolding(null);
  const flying = hold !== null && !hold.landed;
  const drawnModel = useMemo(() => {
    if (!hold || !model) return model;
    if (!hold.landed) return holdModel(hold.from, model);
    // the pressed row takes the place of one row: the dots of the last go back under the others
    const rows = hold.at < 0 ? model.rows : model.rows.slice(0, MAX_ROWS - 1);
    return { ...model, rows, calm: true };
  }, [hold, model]);
  /** True while dots are on their way. */
  const [airborne, setAirborne] = useState(false);
  useEffect(() => {
    if (!flying || airborne) return;
    const release = window.setTimeout(
      () => setHolding((held) => held && { ...held, landed: true }),
      SETTLE_MS,
    );
    return () => clearTimeout(release);
  }, [flying, airborne]);
  /** Where the dots that have just crossed were, for a phone's pile to send them on from. */
  const departedRef = useRef<Point[] | null>(null);
  const onDepart = useCallback((from: Point[]) => {
    departedRef.current = from;
  }, []);

  // the totals count with the dots as they land; written straight into their text, as this
  // happens on every frame
  const onProgress = useCallback((to: FieldModel, share: number) => {
    if (!to.calm) setAirborne(share < 1);
    const goal = countsOf(to);
    for (const id of COUNTED) {
      const node = main.current?.querySelector(`.hero [data-metric="${id}"]`)?.firstChild;
      if (!node) continue;
      if (share === 0) counted.current[id] = written.current![id];
      const from = counted.current[id];
      const now = Math.round(from + (goal[id] - from) * share);
      written.current![id] = now;
      node.nodeValue = formatCount(now);
    }
  }, []);

  // What the last change did: told where it was made, until the next one.
  const [said, setSaid] = useState<{ model: FieldModel | null; was: FieldModel | null }>({
    model,
    was: null,
  });
  if (model && said.model !== model) setSaid({ model, was: said.model });
  // by how much the totals move, and which ads are new over the line
  const change = useMemo(() => {
    // emptying the stack is a fresh start, not a loss to report
    if (!model || model !== said.model || !said.was || model.owned.length === 0) return null;
    const were = new Set(said.was.over);
    const added = model.owned.filter((s) => !said.was!.owned.includes(s));
    const removed = said.was.owned.filter((s) => !model.owned.includes(s));
    const one = added.length + removed.length === 1;
    return {
      delta: model.over.length - said.was.over.length,
      added: one ? added[0] : undefined,
      removed: one ? removed[0] : undefined,
      before: said.was.owned,
      fresh: model.over.filter((i) => !were.has(i)),
    };
  }, [model, said]);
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
  const groupAds = (key: ListKey): number[] => {
    if (!model) return NONE;
    if (key === "over") return model.over;
    if (key.startsWith("skill:")) {
      return model.rows.find((row) => slugOf(row.skill) === key.slice(6))?.all ?? NONE;
    }
    if (key.startsWith("row")) return model.rows[Number(key.slice(3))]?.ads ?? NONE;
    return restGroups(model)[key as "one" | "two" | "more" | "unscored"];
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

  const best = useMemo(() => {
    if (!payload || !model) return shown.best.map((ad) => ({ ...ad, fresh: false }));
    const isNew = new Set(change?.fresh);
    return bestAds(payload, model, BEST_SHOWN).map((i) => ({
      ...adLine(payload, model, i),
      fresh: isNew.has(i),
    }));
  }, [payload, model, change, shown]);
  // while dots are on their way, the rows are those before the change
  const before = useMemo(
    () => (payload && hold ? summarize(payload, hold.from) : null),
    [payload, hold],
  );
  const settled = useMemo(
    () => (payload && drawnModel?.calm ? summarize(payload, drawnModel) : null),
    [payload, drawnModel],
  );
  const view = settled ?? before ?? shown;
  // what stands between the heading and the rows stays for as long as the pressed one does
  const basisView = before ?? shown;
  const basis = hold ? hold.from : model;
  const listedRows: Item[] = view.rows.map((row, box) => ({ row, box, done: null }));
  const pressed = hold?.landed && hold.at >= 0 ? hold : null;
  const items: Item[] = flying
    ? hold!.items
    : pressed
      ? [
          ...listedRows.slice(0, pressed.at),
          { ...pressed.items[pressed.at]!, box: null, done: pressed.from.owned },
          ...listedRows.slice(pressed.at),
        ]
      : listedRows;
  /** The place of the best skill to take next. */
  const lead = items.findIndex((item) => !item.done);
  // rows that have just changed places would take a tap meant for another skill
  const ranking = items.map((item) => item.row.slug).join();
  const ranked = useRef({ ranking, at: -Infinity });
  useLayoutEffect(() => {
    if (ranked.current.ranking !== ranking) ranked.current = { ranking, at: performance.now() };
  }, [ranking]);
  const tooSoon = (e: React.MouseEvent) => e.detail > 0 && e.timeStamp - ranked.current.at < 600;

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
  const rest = [
    {
      key: "one",
      value: view.rest.one,
      text: plural(view.rest.one, "needs", "need") + " just one rarer skill",
    },
    {
      key: "two",
      value: view.rest.two,
      text: plural(view.rest.two, "needs", "need") + " two more skills",
    },
    {
      key: "more",
      value: view.rest.more,
      text: plural(view.rest.more, "needs", "need") + " three or more",
    },
  ] as const;
  const params = { skills: shown.owned };
  /** What the numbers of the rows and pairs on screen were counted for. */
  const rowParams = { skills: view.owned };
  /** A row or a pair: one tap, one step, and the rows held until it has been seen. */
  const take = (added: string[], at: number) => {
    if (drawnModel) {
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      setHolding({ from: drawnModel, items, at, added, landed: still });
    }
    dispatch(added.length === 1 ? simulatorActions.add(added[0]!) : simulatorActions.addAll(added));
  };
  const further = shown.rest.two + shown.rest.more;
  const oneAway = shown.short - further;
  const starters = basisView.owned.length === 0 && (skills.length === 0 || hold !== null);
  const common = [...options].sort((a, b) => b.ads - a.ads).slice(0, 6);
  // when no single skill moves an ad, the nearest step that does
  const stuck = basisView.rows.length === 0;
  const thin = stuck || basisView.rows[0]!.moved < FEW;
  // pairing every skill with every other takes a while: in a task of its own, and only when the
  // rows offer little
  const [paired, setPaired] = useState<{ steps: Closest; owned: string[] } | null>(null);
  useEffect(() => {
    if (!payload || !basis || !thin) return;
    const later = window.setTimeout(() =>
      setPaired({ steps: closestSteps(payload, basis), owned: basis.owned }),
    );
    return () => clearTimeout(later);
  }, [payload, basis, thin]);
  const next = thin ? paired?.steps : undefined;
  const skillName = (skill: number) => payload!.skills[skill]!.name;
  const ownedNames = listFormat.format(basisView.owned.map(nameOf));
  // the example is someone else's, however many skills of their own the visitor has put to it
  const extra = skills.filter((slug) => !example.includes(slug));
  const dropped = example.some((slug) => !skills.includes(slug));
  const changed = extra.length > 0 || dropped;
  const whose = !isExample
    ? "Your skills"
    : !changed
      ? "Example, not yours"
      : !dropped && extra.length <= 2
        ? `Example, with ${listFormat.format(extra.map(nameOf))} added`
        : "Example, changed";
  const [one, two, more] = rest;
  const caption = ({ key, value, text }: (typeof rest)[number]) =>
    value > 0 && (
      <>
        <p className="field-caption text-xs text-ink-2 sm:text-sm">
          <span data-number-source="/api/field" className="font-bold text-ink">
            {formatCount(value)}
          </span>{" "}
          <span className="max-sm:sr-only">{plural(value, "ad", "ads")} </span>
          {text}
        </p>
        <Dots group={key} n={value} />
      </>
    );

  return (
    <main ref={main} data-own-line>
      <div className="stage">
        {/* first, so that the words are painted over it where they take a pointer */}
        {model && drawnModel && (
          <FieldCanvas
            model={drawnModel}
            label={`Field of live job ads. ${formatCount(model.over.length)} over the line, ${formatCount(model.n - model.over.length - initial.unscored)} short of it, ${formatCount(initial.unscored)} without a score.`}
            selected={selected}
            onSelect={setSelected}
            onOpen={open}
            onGroup={openList}
            onDepart={onDepart}
            onProgress={onProgress}
            covered={opened >= 0 || list !== null}
            describe={describe}
          />
        )}
        {/* beside the bars on wide screens, above the field otherwise */}
        <div ref={stack} data-flow className="words">
          <div className="words-head">
            <h1 className="wide text-xl font-extrabold max-sm:text-base min-[1180px]:text-lg">
              Add your skills. Ads you match move over the line.
            </h1>
            <p className="mt-2 text-sm text-balance text-ink-2 max-sm:mt-1 max-sm:text-xs">
              Match: you have {formatPercent(70)} or more of what an ad asks for.
            </p>
          </div>
          <section aria-labelledby="skills-heading" className="skills min-w-0">
            <div className="skills-head">
              <h2 id="skills-heading" className="wide text-base font-bold">
                {whose}
              </h2>
              <div className="skills-actions">
                {isExample && (
                  <Button variant="solid" className="skills-start" onClick={startWithMine}>
                    Start with mine
                  </Button>
                )}
                {isExample && changed && (
                  <Button
                    variant="quiet"
                    className="skills-keep underline underline-offset-4"
                    onClick={() => dispatch(simulatorActions.keep())}
                  >
                    Keep these as mine
                  </Button>
                )}
                {(canUndo || canRedo || !isExample) && (
                  <div className="skills-history -mr-2 flex">
                    {(
                      [
                        ["Undo", canUndo, simulatorActions.undo],
                        ["Redo", canRedo, simulatorActions.redo],
                        ["Reset", !isExample || changed, simulatorActions.reset],
                      ] as const
                    ).map(([label, can, action]) => (
                      <Button
                        key={label}
                        variant="quiet"
                        aria-disabled={!can}
                        onClick={() => can && dispatch(action())}
                        className={`px-2 aria-disabled:opacity-40 ${label === "Undo" ? "max-sm:hidden" : ""}`}
                      >
                        {label}
                      </Button>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="skills-input">
              <SkillCombobox
                label="Add a skill you know"
                options={options}
                owned={owned}
                onAdd={addSkill}
              />
            </div>
            <ul ref={chips} aria-label="Skills counted as yours" className="chips">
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
            </ul>
          </section>
        </div>

        <div ref={totals} className="contents">
          <div className="short-column">
            <div data-flow data-line className="on-field head-short">
              <h2 className="column-head">One skill away</h2>
              <p className="hero count-row text-ink-2">
                <Metric
                  id="stack.reach.one"
                  params={params}
                  value={oneAway}
                  className="narrow text-xl font-bold"
                />
                <span className="text-xs font-semibold sm:text-sm">
                  {plural(oneAway, "ad", "ads")}
                </span>
              </p>
              {canUndo && (
                // a phone's one way back: it stays with the totals, however far down the row was
                <button
                  type="button"
                  onClick={() => dispatch(simulatorActions.undo())}
                  className="head-undo"
                >
                  Undo
                </button>
              )}
            </div>

            <div data-flow className="on-field choices">
              <div className="field-how">
                <p role="status" className="text-sm text-ink-2">
                  {change && airborne ? null : change ? (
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
                          {plural(Math.abs(change.delta), "ad", "ads")}{" "}
                          {change.delta > 0 ? "crossed the line." : "fell back."}
                        </>
                      )}{" "}
                      {revert && (
                        <button
                          type="button"
                          aria-label="Undo this change"
                          onClick={() => dispatch(revert())}
                          className="pointer-events-auto -my-3 inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center font-semibold text-ink underline underline-offset-4 max-sm:hidden"
                        >
                          Undo
                        </button>
                      )}
                    </span>
                  ) : (
                    <>
                      {!stuck && (
                        <span className="max-sm:hidden">Add one, and its ads cross the line. </span>
                      )}
                      Each dot is one live ad.
                      <span className="pointer-coarse:hidden"> Pick one to open it.</span>
                    </>
                  )}
                </p>
              </div>

              {next && (
                <div data-testid="next-steps" className="field-next">
                  {starters && (
                    <>
                      <p id="starters" className="text-base font-bold">
                        Tap the ones you know. These are asked for most:
                      </p>
                      <ul aria-labelledby="starters" className="mt-2 flex flex-wrap gap-2">
                        {common.map((skill) => (
                          <li key={skill.slug}>
                            <Chip pressed={false} onToggle={() => addSkill(skill.slug)}>
                              {skill.name}
                            </Chip>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  {next.pairs.length > 0 ? (
                    <>
                      <p id="pairs" className="mt-4 text-sm text-ink-2">
                        {stuck
                          ? "No single skill takes an ad over the line yet. Two together do:"
                          : `With ${basisView.owned.length > 3 ? "your skills" : ownedNames}, two more together do more:`}
                      </p>
                      <ul aria-labelledby="pairs" className="mt-1">
                        {next.pairs.map((pair) => {
                          const [a, b] = [slugOf(pair.first), slugOf(pair.second)];
                          const added = hold?.added.join() === `${a},${b}`;
                          return (
                            <li key={`${a} ${b}`} className="field-pair">
                              <button
                                type="button"
                                className="field-pill"
                                aria-disabled={hold ? true : undefined}
                                onClick={() => !hold && take([a, b], -1)}
                              >
                                <span aria-hidden="true">{added ? "✓" : "+"}</span>
                                <span className="min-w-0 font-bold wrap-anywhere">
                                  {skillName(pair.first)} and {skillName(pair.second)}
                                  {added && " added"}
                                </span>
                              </button>
                              <span className="text-sm whitespace-nowrap text-ink-2">
                                <Metric
                                  id="stack.pair"
                                  params={{ skills: paired!.owned, first: a, second: b }}
                                  value={pair.ads}
                                  className="font-bold text-ink"
                                />{" "}
                                {plural(pair.ads, "ad", "ads")}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </>
                  ) : (
                    stuck &&
                    next.ads.length > 0 && (
                      <>
                        <p id="closest" className="mt-4 text-sm text-ink-2">
                          The closest ads, and what they still ask for:
                        </p>
                        <ul aria-labelledby="closest" className="mt-1">
                          {next.ads.map(({ ad, missing }) => (
                            <li key={ad} className="border-b border-hairline">
                              <AdLink ad={adLine(payload!, model!, ad)} />
                              <p className="pb-2 text-xs text-ink-2">
                                Also asks for {missing.map(skillName).join(", ")}
                              </p>
                            </li>
                          ))}
                        </ul>
                      </>
                    )
                  )}
                </div>
              )}

              <ul aria-label="Skills that move ads over the line">
                {items.map(({ row, box, done }, slot) => {
                  const shared = row.moved - row.drawn;
                  const added = done !== null || (flying && hold!.at === slot);
                  return (
                    <li
                      key={row.slug}
                      data-slot={slot}
                      className="field-row"
                      data-best={slot === lead || undefined}
                    >
                      <div className="field-words">
                        <div className="min-w-0">
                          <button
                            type="button"
                            aria-disabled={flying || done ? true : undefined}
                            onClick={(e) =>
                              !flying && !done && !tooSoon(e) && take([row.slug], slot)
                            }
                            className="field-pill"
                          >
                            <span aria-hidden="true">{added ? "✓" : "+"}</span>
                            <span className="min-w-0">
                              <span className="mr-1.5 font-bold wrap-anywhere">
                                {added ? `${row.name} added` : `Add ${row.name}`}
                              </span>
                              {slot === lead && (
                                <span className="inline-block rounded-control bg-ink px-1.5 text-xs font-semibold text-surface">
                                  best
                                </span>
                              )}
                            </span>
                          </button>
                          {shared > 0 && !done && (
                            // the dots here are fewer than the number: say where the others are
                            <span
                              data-number-source="/api/field"
                              className="field-shared block text-xs text-ink-3"
                            >
                              {formatCount(shared)} shared with {row.also ?? "rows above"}
                            </span>
                          )}
                        </div>
                        {done ? (
                          <span className="field-crossed">
                            <span data-number-source="/api/field">{formatCount(row.moved)}</span>{" "}
                            {plural(row.moved, "ad", "ads")} crossed
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => !flying && !tooSoon(e) && openList(`skill:${row.slug}`)}
                            className="field-see"
                          >
                            <span>
                              See the{" "}
                              <Metric
                                id="stack.moved"
                                params={{ ...rowParams, skill: row.slug }}
                                value={row.moved}
                              />{" "}
                              {plural(row.moved, "ad", "ads")}
                            </span>
                          </button>
                        )}
                      </div>
                      <div className="field-bar">
                        {box !== null && <Dots group={`row${box}`} n={row.drawn} />}
                      </div>
                    </li>
                  );
                })}
                {one.value > 0 && <li className="field-rare">{caption(one)}</li>}
              </ul>
            </div>
          </div>

          <div className="over-column">
            <div data-flow className="head-over">
              <span data-number-source="definition" className="line-label">
                {formatPercent(70)}
              </span>
              <h2 className="column-head">Over the line</h2>
              <p className="hero items-start text-over">
                <span className="flex flex-wrap items-baseline gap-x-1.5">
                  <Metric
                    id="stack.over"
                    params={params}
                    value={shown.over}
                    className="narrow text-display font-bold"
                  />
                  {change && !airborne && change.delta !== 0 && (
                    <span data-testid="delta" className="text-base font-bold sm:text-xl">
                      {change.delta > 0 ? "+" : "−"}
                      <span data-number-source="difference">
                        {formatCount(Math.abs(change.delta))}
                      </span>
                    </span>
                  )}
                </span>
                <span className="text-sm font-semibold max-sm:sr-only sm:text-lg">
                  {plural(shown.over, "ad matches", "ads match")}
                </span>
              </p>
              <PhonePile n={shown.over} departedRef={departedRef} onOpen={() => openList("over")} />
            </div>

            <div data-flow className="pile">
              <Dots group="over" n={shown.over} />
              <ShareButton skills={skills} className="share" />
            </div>

            <div data-flow className="best">
              {best.length > 0 && (
                <>
                  <h3 className="text-sm font-bold">Best matches</h3>
                  <ul aria-label="Best matches" className="best-list">
                    {best.map((ad, slot) => (
                      <li
                        key={ad.id}
                        data-key={ad.id}
                        data-slot={slot}
                        className="best-row border-b border-hairline"
                      >
                        <AdLink ad={ad} fresh={ad.fresh} />
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {shown.over > 0 ? (
                <Button variant="quiet" onClick={() => openList("over")} className="-ml-3.5">
                  <span className="max-sm:hidden">List all of them</span>
                  <span className="sm:hidden">List all</span>
                </Button>
              ) : (
                <p className="text-sm text-ink-2">No ad is over the line yet.</p>
              )}
            </div>
          </div>
        </div>

        <div className="away">
          <section data-flow aria-labelledby="further" className="further">
            <h2 id="further" className="column-head">
              Further away <span className="text-xs font-normal">smaller dots</span>
            </h2>
            <p className="hero count-row">
              <Metric
                id="stack.reach.further"
                params={params}
                value={further}
                className="narrow text-xl font-bold"
              />
              <span className="text-xs font-semibold sm:text-sm">
                {plural(further, "ad", "ads")}
              </span>
            </p>
            <div className="band">{caption(two)}</div>
            <div className="band">{caption(more)}</div>
          </section>

          {/* not one of the three distances: these have no distance from the line */}
          <section data-flow aria-labelledby="noscore" className="noscore">
            <h2 id="noscore" className="column-head">
              No score
            </h2>
            <p className="field-caption text-xs text-ink-2 sm:text-sm">
              <Metric id="ads.unscored" value={shown.unscored} className="font-bold text-ink" /> of{" "}
              <Metric id="ads.live" value={shown.live} /> live {plural(shown.live, "ad", "ads")},
              read{" "}
              <time dateTime={shown.generatedAt}>
                {dateFormat.format(new Date(shown.generatedAt))}
              </time>
              , {plural(shown.unscored, "names", "name")} fewer than two technologies and{" "}
              {plural(shown.unscored, "gets", "get")} no score.
            </p>
            <Dots group="unscored" n={shown.unscored} />
          </section>
        </div>

        {failed && (
          <div role="alert" className="field-failed">
            {failed}
          </div>
        )}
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

      {list && model && (
        <AdList
          key={list}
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
