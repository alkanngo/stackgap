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
import type { Tally } from "@/field/renderer";
import { MASS_SHAPES, massGrid, type BoxKey, type GroupKey } from "@/field/layout";
import { SHORT_GROUPS } from "@/lib/match/short";
import { carriers, closers, movedBy, restGroups, ZONE, type FieldModel } from "@/field/model";
import {
  adLine,
  bestAds,
  closestSteps,
  closestAds,
  openings,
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
import { AdSheet, dockOf, type Dock } from "./ad-sheet";
import { createTallies, Live } from "./live";
import { FieldTable } from "./field-table";
import { LearnNext, type Step } from "./learn-next";
import { SkillChips } from "./skill-chips";
import { SkillTools } from "./skill-tools";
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

const NO_KEYS: string[] = [];
const NONE: number[] = [];

/** How many of the best matches the result names. */
const MATCHES_NAMED = 3;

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

/**
 * The columns of the heads, each ending where its dots do: the layout's own grid, in fractions, so
 * that they stand right before the dots are drawn. Words wider than a group's columns run on into
 * the gap before it.
 */
function headTracks(
  counts: readonly number[],
  total: number,
  shape: (typeof MASS_SHAPES)["phone" | "wide"],
) {
  const { spans, between } = massGrid(counts, total, shape);
  // a head has its group's columns and the gap before them to stand over
  return spans
    .filter((span) => span > 0)
    .map((span, k) => `minmax(0, ${span + (k ? between : 0)}fr)`)
    .join(" ");
}

/** The box of the mass, as wide for its height as its grid, so that no band is left empty. */
function massAspect(
  counts: readonly number[],
  total: number,
  shape: (typeof MASS_SHAPES)["phone" | "wide"],
) {
  const { cols, rows } = massGrid(counts, total, shape);
  return cols / rows;
}

/** Where the layout counts each group: nearest the line first. */
const FAR = { one: 0, two: 1, more: 2 };

/** The ads that have just come to be one skill short, and how many are nearer at all. */
function nearerBy(was: FieldModel, model: FieldModel) {
  const oneAway: number[] = [];
  let nearer = 0;
  for (let i = 0; i < model.n; i++) {
    if (model.zone[i] !== ZONE.short || was.zone[i] !== ZONE.short) continue;
    if (model.need[i]! >= was.need[i]!) continue;
    nearer++;
    if (model.need[i] === 1) oneAway.push(i);
  }
  return { oneAway, nearer };
}

type Held = {
  steps: Step[];
  /** The keys of the steps taken from the row, which say so. */
  done: string[];
  /** The stack those steps lead to: any other change ends the hold. */
  owned: string;
};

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

  /**
   * The row as it was when first pressed. Every step keeps its slot while the pointer or the
   * keyboard stays with the row, so that nothing moves under a finger; the new ranking comes in
   * with the next action elsewhere.
   */
  const [held, setHeld] = useState<Held | null>(null);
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
    if (held && held.owned !== model.owned.join()) setHeld(null);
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
  /** On a wide screen: the top of the column past the line, where one ad's card stands. */
  const [dock, setDock] = useState<Dock>();
  const stack = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLElement>(null);
  const [tallies] = useState(createTallies);

  const closeList = useSheetHistory(list !== null, () => setList(null));
  const closeAd = useSheetHistory(opened >= 0, () => {
    setOpened(-1);
    setSelected(-1);
  });
  const open = (ad: number, at?: { x: number; y: number }) => {
    if (ad < 0) {
      if (opened >= 0) closeAd();
      return;
    }
    setDock(
      at && window.matchMedia("(min-width: 1024px)").matches
        ? dockOf(main.current!, at)
        : undefined,
    );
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

  // the total and the heads move with the dots, one for each that passes the line
  const onProgress = useCallback(
    (to: FieldModel, tally: Tally | null) => {
      if (tally) tallies.set(to, tally);
      else setLandedOn(to);
    },
    [tallies],
  );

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
      // what an add did when it took nothing over: the ads now one skill away, or nearer at all
      ...nearerBy(was, model),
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
            : `${formatPercent(line.percent)} match, ${over ? "over" : "short of"} the 70% line`}
        </p>
      </>
    );
  };
  const selectedLine = model && selected >= 0 ? adLine(payload!, model, selected) : null;

  const slugOf = (skill: number) => payload!.skills[skill]!.slug;
  const groupAds = (key: ListKey): number[] => {
    if (!model) return NONE;
    if (key === "over") return model.over;
    if (key.startsWith("skill:")) return movedBy(payload!, model, [key.slice(6)]);
    return restGroups(model)[key as "one" | "two" | "more" | "unscored"];
  };
  const groupTitle = (key: ListKey) => {
    if (key.startsWith("skill:")) return `Ads that ${nameOf(key.slice(6))} moves over the 70% line`;
    if (key === "over") return "Ads you match";
    if (key === "one") return "1 skill away";
    if (key === "two") return "2 skills away";
    if (key === "more") return "3 or more away";
    return "Ads without a score";
  };

  const best = useMemo(() => {
    if (!payload || !placed) return shown.best.map((ad) => ({ ...ad, fresh: false, openings: 1 }));
    const isNew = new Set(flying ? NONE : change?.fresh);
    return bestAds(payload, placed, BEST_SHOWN).map((i) => ({
      ...adLine(payload, placed, i),
      fresh: isNew.has(i),
      openings: openings(payload, placed, i),
    }));
  }, [payload, placed, flying, change, shown]);
  // while dots are on their way, everything written around them is as it was before the change
  const view = useMemo(
    () => (payload && placed && flying ? summarize(payload, placed) : shown),
    [payload, placed, flying, shown],
  );

  // when no single skill moves an ad, the nearest step that does
  const stuck = view.rows.length === 0;
  const thin = view.owned.length > 0 && (stuck || view.rows[0]!.moved < FEW);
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
  // when no skill alone moves an ad over: which bring the most to one skill short
  const near = useMemo(
    () => (payload && placed && placed.owned.length > 0 ? closers(payload, placed) : null),
    [payload, placed],
  );
  const closer = (slug: string, name: string, count: number): Step => ({
    key: slug,
    name,
    added: [slug],
    count,
    metric: { id: "closer" },
  });
  const skillIndex = (slug: string) => payload!.skills.findIndex((skill) => skill.slug === slug);

  // one measure in a row: ads over the line while any skill has some, else ads brought closer.
  // Two that only count together stand apart, and only after a first skill
  const singles =
    view.rows.length > 0 || empty || !near
      ? view.rows.map(single)
      : [...near]
          .map(([skill, ads]) => closer(slugOf(skill), nameOf(slugOf(skill)), ads.length))
          .sort((a, b) => b.count - a.count || (a.key < b.key ? -1 : 1))
          .slice(0, STEPS);
  const listedSteps = (
    empty
      ? starters
      : pairs.length === 0
        ? singles
        : [...singles.slice(0, STEPS - 2), ...pairs.slice(0, singles.length ? 2 : STEPS)]
  ).slice(0, STEPS);

  /** A held row: every step in its slot, counted against the stack as it now is. */
  const recount = (row: Held): Step[] => {
    const open = row.steps.filter((step) => !row.done.includes(step.key));
    const over = new Map(open.map((s) => [s.key, movedBy(payload!, placed!, s.added).length]));
    const gains = [...over.values()].some((count) => count > 0);
    const counted = row.steps.map((step): Step => {
      if (row.done.includes(step.key)) return step;
      const [first, second] = step.added;
      if (!gains && !second) {
        return closer(first!, step.name, near?.get(skillIndex(first!))?.length ?? 0);
      }
      return {
        ...step,
        count: over.get(step.key)!,
        metric: second
          ? { id: "stack.pair", params: { skills: view.owned, first: first!, second } }
          : { id: "stack.moved", params: { skills: view.owned, skill: first! } },
      };
    });
    // a step that would bring nothing does not stand while another would bring something: the
    // best one not in the row takes its slot, so that no other slot moves
    const offered = (step: Step) => !row.done.includes(step.key);
    if (!counted.some((step) => offered(step) && step.count > 0)) return counted;
    const others = listedSteps.filter(
      (step) => step.count > 0 && !counted.some((shown) => shown.key === step.key),
    );
    return counted.flatMap((step) => {
      if (!offered(step) || step.count > 0) return [step];
      return others.splice(0, 1);
    });
  };
  const steps: Step[] = !held ? listedSteps : flying ? held.steps : recount(held);
  const done = held?.done ?? NO_KEYS;
  const take = (step: Step) => {
    // the most asked for are not held: what follows the first skill is another list, by what
    // each one moves
    if (model && !empty) {
      setHeld({
        steps,
        done: [...done, step.key],
        owned: [...model.owned, ...step.added].join(),
      });
    }
    dispatch(
      step.added.length === 1
        ? simulatorActions.add(step.added[0]!)
        : simulatorActions.addAll(step.added),
    );
  };
  const release = useCallback(() => setHeld(null), []);

  /** The skill under the pointer or the keyboard. */
  const [pointed, setPointed] = useState<Step | null>(null);
  const preview =
    !flying && pointed?.metric.id === "stack.moved" && !model?.owned.includes(pointed.added[0]!)
      ? movedBy(payload!, model!, pointed.added)
      : null;

  // behind the ads one skill away: which skill, and what each ad would then be
  const sections = useMemo(() => {
    if (list !== "one" || !payload || !model) return undefined;
    return carriers(payload, model).map(({ skill, ads }) => {
      const { slug, name } = payload.skills[skill]!;
      return {
        key: slug,
        name,
        count: (
          <span>
            <Metric
              id="stack.moved"
              params={{ skills: model.owned, skill: slug }}
              value={ads.length}
            />{" "}
            {plural(ads.length, "ad", "ads")}
          </span>
        ),
        total: ads.length,
        ad: (n: number) => ({ line: adLine(payload, model, ads[n]!.ad), reaches: ads[n]!.percent }),
        slug,
      };
    });
  }, [list, payload, model]);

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
  /** Nothing matches: the column past the line says what would, instead of a nought. */
  const none = (model ? model.over.length : shown.over) === 0;
  const hero =
    none && !empty
      ? view.rows.length > 0
        ? { ...single(view.rows[0]!), verb: "brings" }
        : pairs.length > 0
          ? { ...pairs[0]!, verb: "bring" }
          : undefined
      : undefined;
  const closest = useMemo(
    () =>
      payload && model && none && model.owned.length > 0
        ? closestAds(payload, model, MATCHES_NAMED)
        : [],
    [payload, model, none],
  );
  const further = view.rest.two + view.rest.more;
  const oneAway = view.short - further;
  const counts = SHORT_GROUPS.map(([key]) => view.rest[key]);
  // the lists of the row's skills, one tab each
  const tabs = steps.flatMap((step) =>
    step.metric.id === "stack.moved" && step.count > 0 && !done.includes(step.key)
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
  // said when the last dot is in, as the total is
  const landed = landedOn === model;
  const gained = change && !flying && landed;
  /** An add that took nothing over the line. */
  const onlyNearer =
    gained && change.delta === 0 && change.added.length > 0 && change.removed.length === 0
      ? change
      : null;
  // the newly near stand out for a moment; newcomers over the line stand as their own block
  const marked = onlyNearer ? onlyNearer.oneAway : NONE;

  /** A group's head: how many ads it holds, as the dots stand, and how far they are. */
  const head = (key: (typeof SHORT_GROUPS)[number][0], words: readonly string[], count: number) => (
    <>
      <Live tallies={tallies} of={model} landed={landed} pick={(t) => t.heads[FAR[key]]!}>
        {(moving) => (
          <span className="group-count">
            {key === "one" ? (
              <Metric
                id="stack.reach.one"
                params={{ skills: view.owned }}
                value={moving ?? oneAway}
              />
            ) : (
              <span data-number-source="/api/field">{formatCount(moving ?? count)}</span>
            )}
          </span>
        )}
      </Live>{" "}
      {/* broken between the two only, where the column is narrow */}
      <span data-number-source="definition" className="group-words">
        <span>{words[0]}</span> <span>{words[1]}</span>
      </span>
    </>
  );

  /** By how many the total moved, and with what: the figure and the words after it. */
  const moved = (by: NonNullable<typeof change>) => ({
    figure: `${by.delta < 0 ? "−" : "+"}${formatCount(Math.abs(by.delta))}`,
    words:
      by.added.length > 0 && by.removed.length === 0
        ? `from ${listFormat.format(by.added.map(nameOf))}`
        : by.removed.length === 1 && by.added.length === 0
          ? `without ${nameOf(by.removed[0]!)}`
          : "",
  });
  /** An add that takes ads over and loses none: they get a block of their own, and words over it. */
  const adding = change && change.delta > 0 && change.fresh.length === change.delta ? change : null;

  return (
    <main ref={main} data-own-line>
      <div className="field-top">
        <h1 className="wide field-title">How far do your skills reach?</h1>
        <p className="field-lede">
          Each dot is one of <Metric id="ads.live" value={shown.live} /> live tech job ads, mostly
          in Sweden
          <span className="max-sm:hidden">
            ,{" "}
            <time className="whitespace-nowrap" dateTime={shown.generatedAt}>
              {dateFormat.format(new Date(shown.generatedAt))}
            </time>
          </span>
          .
          <span className="max-sm:hidden">
            {" "}
            See which you match, and which skill to learn next.
          </span>
        </p>
        <section
          ref={stack}
          aria-labelledby="skills-heading"
          data-example={isExample || undefined}
          className="skills"
        >
          <h2 id="skills-heading" className="text-xs font-bold sm:text-sm">
            {isExample ? "These are example skills." : "My skills"}
          </h2>
          <SkillChips skills={skills} nameOf={nameOf} onRemove={removeSkill} />
          <div className="skills-input">
            <SkillCombobox label="Add a skill" options={options} owned={owned} onAdd={addSkill} />
          </div>
          {isExample && (
            <>
              <Button variant="solid" className="skills-start" onClick={startWithMine}>
                Use mine
              </Button>
              <button
                type="button"
                className="skills-keep"
                onClick={() => dispatch(simulatorActions.keep())}
              >
                Keep these
              </button>
            </>
          )}
        </section>
        <p className="field-rule">
          An ad matches when you have{" "}
          <span data-number-source="definition">{formatPercent(70)}</span> of what it asks for. The
          darker its dot, the closer it is.
        </p>
      </div>

      <div className="stage">
        {/* first, so that the words are painted over it where they take a pointer */}
        {model && placed && (
          <FieldCanvas
            model={model}
            placed={placed}
            marked={marked}
            preview={preview ?? NONE}
            label={`Field of live job ads. ${formatCount(model.over.length)} you match, ${formatCount(model.n - model.over.length - initial.unscored)} short of the 70% line, ${formatCount(initial.unscored)} without a score.`}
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
              <div className="group-row">
                {Object.entries(MASS_SHAPES).map(([name, shape]) => (
                  <ul
                    key={name}
                    className={`group-labels ${name === "phone" ? "sm:hidden" : "max-sm:hidden"}`}
                    style={{
                      gridTemplateColumns: headTracks(counts, shown.live - shown.unscored, shape),
                    }}
                  >
                    {SHORT_GROUPS.map(([key, ...words], at) => ({ key, words, at }))
                      .filter(({ at }) => counts[at]! > 0)
                      .map(({ key, words, at }, k) => (
                        <li key={key} className="group-label" style={{ gridColumn: 1 + k }}>
                          {key === "one" && model && oneAway > 0 ? (
                            // the pointer's and the keyboard's way to what a finger gets from the dots
                            <button
                              type="button"
                              className="group-open"
                              onClick={() => openList("one")}
                            >
                              {head(key, words, counts[at]!)}
                              <span className="sr-only">: list these ads</span>
                            </button>
                          ) : (
                            head(key, words, counts[at]!)
                          )}
                        </li>
                      ))}
                  </ul>
                ))}
              </div>
              <div
                aria-hidden="true"
                data-dots="mass"
                className="dots dots-mass"
                style={
                  {
                    "--phone": massAspect(counts, shown.live - shown.unscored, MASS_SHAPES.phone),
                    "--wide": massAspect(counts, shown.live - shown.unscored, MASS_SHAPES.wide),
                  } as React.CSSProperties
                }
              />
            </div>
            <div data-flow data-none={none || undefined} className="goal">
              <p className="line-label">
                <span data-number-source="definition">{formatPercent(70)}</span> match line
              </p>
              <h2 className="sr-only">Ads you match</h2>
              <p
                // said to a screen reader only where the eye has words instead of a nought
                className={none ? "sr-only" : "reach-total"}
                style={{ "--chars": formatCount(shown.over).length } as React.CSSProperties}
              >
                <Live tallies={tallies} of={model} landed={landed} pick={(t) => t.total}>
                  {(n) => <Metric id="stack.over" params={params} value={n ?? shown.over} />}
                </Live>
              </p>
              <p className={none ? "sr-only" : "goal-name"}>
                {plural(shown.over, "ad you match", "ads you match")}
              </p>
              {none && (
                <>
                  <p className="none-title">{empty ? "Add the skills you know" : "No match yet"}</p>
                  {hero && (
                    <p className="none-hero">
                      {hero.name} {hero.verb} your first{" "}
                      <span className="text-over">
                        <Metric {...hero.metric} value={hero.count} />
                      </span>
                    </p>
                  )}
                </>
              )}
              <div className="goal-said">
                <p
                  role="status"
                  className={
                    none
                      ? "sr-only"
                      : gained && adding
                        ? "goal-news"
                        : preview
                          ? "goal-delta invisible"
                          : "goal-delta"
                  }
                >
                  {onlyNearer ? (
                    <span data-testid="done">
                      {onlyNearer.nearer > 0 ? (
                        <span data-testid="nearer">
                          <span data-number-source="difference" className="font-bold">
                            {formatCount(onlyNearer.oneAway.length || onlyNearer.nearer)}
                          </span>{" "}
                          {onlyNearer.oneAway.length > 0
                            ? `${plural(onlyNearer.oneAway.length, "ad is", "ads are")} now 1 skill away`
                            : `${plural(onlyNearer.nearer, "ad is", "ads are")} a skill closer`}
                        </span>
                      ) : (
                        `No ad is closer with ${listFormat.format(onlyNearer.added.map(nameOf))}`
                      )}
                    </span>
                  ) : (
                    gained &&
                    (change.delta === 0 ? (
                      <span data-testid="done">As many ads match as before</span>
                    ) : (
                      <span data-testid="done">
                        <span data-testid="delta" className="goal-gain">
                          {moved(change).figure.slice(0, 1)}
                          <span data-number-source="difference">
                            {moved(change).figure.slice(1)}
                          </span>
                        </span>{" "}
                        {moved(change).words}
                      </span>
                    ))
                  )}
                </p>
                {none && !empty && oneAway > 0 && (
                  <p className={preview ? "none-near invisible" : "none-near"}>
                    <span data-number-source="/api/field" className="font-bold">
                      {formatCount(oneAway)}
                    </span>{" "}
                    {plural(oneAway, "ad is", "ads are")} 1 skill away
                  </p>
                )}
                <p data-testid="preview" className="goal-preview">
                  {preview && model && (
                    <>
                      With {nameOf(pointed!.added[0]!)}:{" "}
                      <span data-number-source="sum" className="font-bold">
                        {formatCount(model.over.length + preview.length)}
                      </span>
                    </>
                  )}
                </p>
              </div>
              <div className="over-slot">
                <Dots group="over" />
                {adding && (
                  // unseen, so that the room between the two blocks is as high as these words are
                  <p
                    aria-hidden="true"
                    data-news-size
                    data-figure={moved(adding).figure}
                    data-words={moved(adding).words}
                    className="goal-news-size"
                  />
                )}
              </div>
            </div>
          </div>

          <LearnNext
            title={
              empty
                ? "Most asked for"
                : steps.length > 0 && steps.every((step) => step.metric.id === "stack.pair")
                  ? "Two together"
                  : "Learn next"
            }
            hint={
              empty
                ? ""
                : steps.some((step) => step.metric.id === "closer")
                  ? "ads brought to 1 skill away"
                  : "ads it moves over"
            }
            steps={steps}
            done={done}
            settled={landed}
            held={held !== null}
            onRelease={release}
            busy={flying}
            onTake={take}
            onSee={(skill) => openList(`skill:${skill}`)}
            onPoint={setPointed}
            tools={
              <SkillTools
                note={
                  isExample
                    ? `This is an example${amended}.`
                    : skills.length === 0
                      ? ""
                      : "Saved in this browser."
                }
                actions={[
                  [
                    "Undo",
                    "M9 7 4 12l5 5M4 12h10a5 5 0 0 1 0 10h-2",
                    canUndo,
                    simulatorActions.undo,
                  ],
                  [
                    "Redo",
                    "m15 7 5 5-5 5M20 12H10a5 5 0 0 0 0 10h2",
                    canRedo,
                    simulatorActions.redo,
                  ],
                  [
                    "Reset",
                    "M4 4v6h6M5.5 15a7.5 7.5 0 1 0 .9-7",
                    !isExample || changed,
                    simulatorActions.reset,
                  ],
                ]}
                onAction={(action) => dispatch(action())}
              />
            }
          />

          {/* the matches by name; until there are any, the ads that come nearest */}
          <section
            data-flow
            data-below
            data-over={view.over}
            hidden={none && empty}
            aria-labelledby="best-heading"
            className="result"
          >
            <h2 id="best-heading" className="result-head">
              {none ? "Closest ads" : "Best matches"}
            </h2>
            {none
              ? closest.length > 0 && (
                  <ul aria-label="Closest ads" className="best-list">
                    {closest.map(({ ad, missing }) => (
                      <li key={ad} className="border-b border-hairline">
                        <AdLink
                          ad={adLine(payload!, model!, ad)}
                          openings={openings(payload!, model!, ad)}
                          best
                          note={
                            <span className="result-missing">
                              Missing{" "}
                              <span data-number-source="skill names">
                                {listFormat.format(
                                  missing.map((skill) => payload!.skills[skill]!.name),
                                )}
                              </span>
                            </span>
                          }
                        />
                      </li>
                    ))}
                  </ul>
                )
              : best.length > 0 && (
                  <ul aria-label="Best matches" className="best-list">
                    {best.slice(0, MATCHES_NAMED).map((ad, slot) => (
                      <li
                        key={ad.id}
                        data-key={ad.id}
                        data-slot={slot}
                        className="border-b border-hairline"
                      >
                        <AdLink ad={ad} fresh={ad.fresh} openings={ad.openings} best />
                      </li>
                    ))}
                  </ul>
                )}
            <div className="result-actions">
              {view.over > 0 && (
                <Button variant="quiet" onClick={() => openList("over")} className="-ml-3.5">
                  <Live tallies={tallies} of={model} landed={landed} pick={(t) => t.total}>
                    {(n) => (
                      <span>
                        See all{" "}
                        <span data-number-source="stack">{formatCount(n ?? view.over)}</span>
                      </span>
                    )}
                  </Live>
                </Button>
              )}
              <ShareButton skills={skills} className="share" />
            </div>
          </section>

          <section data-flow aria-labelledby="noscore" className="noscore">
            <h2 id="noscore" className="sr-only">
              No score
            </h2>
            <p className="text-xs text-ink-2">
              <Metric id="ads.unscored" value={shown.unscored} className="font-bold text-ink" />{" "}
              more {plural(shown.unscored, "ad names", "ads name")} fewer than two skills
              {/* one line on a phone */}
              <span className="max-sm:hidden">
                , so {plural(shown.unscored, "it has", "they have")}
              </span>
              <span className="sm:hidden">:</span> no score.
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

      <div className="best">
        <p className="field-source">
          Each dot is one real job ad: <Metric id="ads.live" value={shown.live} /> live on{" "}
          <time dateTime={shown.generatedAt}>{dateFormat.format(new Date(shown.generatedAt))}</time>
          <span className="max-sm:sr-only">
            , from{" "}
            {SOURCE_NAMES.map(([source, name], i) => (
              <span key={source}>
                {i > 0 && ", "}
                {name} (<Metric id={`ads.live.${source}`} value={shown.sources[source]} />)
              </span>
            ))}
          </span>
          .
        </p>
        {!none && stuck && next && next.steps.pairs.length === 0 && next.steps.ads.length > 0 && (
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
          key={list.startsWith("skill:") ? "skill" : list}
          tabs={list.startsWith("skill:") ? tabs : undefined}
          title={groupTitle(list)}
          total={sorted.length}
          ad={listLine}
          adding={list.startsWith("skill:") ? nameOf(list.slice(6)) : undefined}
          panel={panel}
          sections={sections?.map((section) => ({
            ...section,
            onAdd: () => {
              closeList();
              addSkill(section.slug);
            },
          }))}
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
          dock={dock}
          onClose={close}
        />
      )}
    </main>
  );
}
