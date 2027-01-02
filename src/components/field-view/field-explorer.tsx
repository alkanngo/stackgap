"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/button";
import { CvBox, useFileDrop } from "@/components/cv/cv-box";
import { CvConfirm } from "@/components/cv/cv-confirm";
import { pickFile, useCvImport } from "@/components/cv/use-cv-import";
import { BEST_MATCHES, CLOSEST_ADS, LEARN_ONE, LEARN_TWO } from "@/components/list-words";
import { Metric } from "@/components/metric";
import { formatCount, formatPercent } from "@/lib/format";
import { plural } from "@/lib/plural";
import { ShareButton } from "@/components/report/share-button";
import type { SkillOption } from "@/components/skill-combobox";
import type { FieldPayload, Region, Source } from "@/contract";
import { REGION_NAMES } from "@/lib/regions";
import { noAdvice as noAdviceText } from "@/lib/match/advice";
import { FieldCanvas, type Spot } from "@/field/field-canvas";
import type { Tally } from "@/field/renderer";
import { MASS_SHAPE, massGrid, type BoxKey, type GroupKey } from "@/field/layout";
import { SHORT_GROUPS } from "@/lib/match/short";
import { bestStep } from "@/field/offer";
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
import { sourceNote } from "@/components/source-note";
import { FULL_SKILLS, skillAdCounts } from "@/lib/match";
import { SKILLS_BY_SLUG } from "@/lib/skills/taxonomy";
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
import { RegionLink as Link } from "@/components/region-link";
import { AdList, AdLink } from "./ad-list";
import { AdSheet, dockOf, type Dock } from "./ad-sheet";
import { AdTitle } from "./ad-title";
import { createTallies, Live } from "./live";
import { FieldTable } from "./field-table";
import { LearnNext, type Step } from "./learn-next";
import { SkillChips } from "./skill-chips";
import { SkillTools } from "./skill-tools";
import { AddSkill } from "./add-skill";
import { Starter } from "./starter";
import { useSheetHistory } from "./use-sheet-history";

/** Where the ads of each region are, as the sentence under the headline says it. */
const WHERE: Record<Region, string> = {
  worldwide: "from around the world",
  "north-america": "in North America",
  europe: "in Europe",
  sweden: "in Sweden",
  "asia-pacific": "in Asia-Pacific",
  remote: "for remote work",
};

export type FieldExplorerProps = {
  region: Region;
  /** The region that `initial` and `bare` were made for. */
  serverRegion: Region;
  /** The way to choose the region, in the head of the page. */
  selector: React.ReactNode;
  /** When the ads were published, and what lies outside the regions: said again on a phone. */
  note: React.ReactNode;
  /** The dots' data, of the region; absent until it has loaded. */
  payload?: FieldPayload;
  /** The example stack's field, computed on the server: what is shown until then. */
  initial: FieldSummary;
  /** The same for no skills, shown until the data to a visitor who has none. */
  bare: FieldSummary;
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
/** The skills of a `skill:` list: one, or the two of a pair. */
const addedBy = (key: string) => key.slice("skill:".length).split(" ");

const NONE: number[] = [];

/** How many of the best matches the result names. */
const MATCHES_NAMED = 5;

/** How many next steps the row holds. */
const STEPS = 4;

const listFormat = new Intl.ListFormat("en-GB");
/**
 * How long the name beside the rings is, for a stacked screen: from which width its whole words have
 * room beside the group's head. From the name alone, so nothing is measured.
 */
const ringFit = (name: string) =>
  name.length <= 6
    ? undefined
    : name.length <= 10
      ? "m"
      : name.length <= 18
        ? "l"
        : name.length <= 30
          ? "xl"
          : "xxl";
/** What an ad lacks is named in full up to this many; past it two are named and the rest counted. */
const NAMED_MISSING = 3;
const missingNames = (names: string[]) =>
  names.length > NAMED_MISSING ? names.slice(0, 2).join(", ") : listFormat.format(names);

const SOURCE_NAMES: [Source, string][] = [
  ["platsbanken", "Platsbanken"],
  ["greenhouse", "Greenhouse"],
  ["ashby", "Ashby"],
  ["lever", "Lever"],
];

/** How many skills are offered to start with. */
const ASKED = 10;

/** Where the panel past the line is wide enough for the way in. */
const ROOMY = "(min-width: 1024px)";
const onRoom = (changed: () => void) => {
  const query = window.matchMedia(ROOMY);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};
const useRoomy = () =>
  useSyncExternalStore(
    onRoom,
    () => window.matchMedia(ROOMY).matches,
    () => false,
  );

const sameSkills = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((slug) => b.includes(slug));

/** The empty box of a group of dots: the canvas measures it and fills it. */
function Dots({ group }: { group: BoxKey }) {
  return <div aria-hidden="true" data-dots={group} className={`dots dots-${group}`} />;
}

/** The groups short of the line, far to near. */
const GROUPS = SHORT_GROUPS;

/**
 * The columns of the heads, each ending where its dots do: the layout's own grid, in fractions, so
 * that they stand right before the dots are drawn. Words wider than a group's columns run on into
 * the gap before it.
 */
function headTracks(counts: readonly number[], total: number) {
  const { spans, between } = massGrid(counts, total, MASS_SHAPE);
  // a head has its group's columns and the gap before them to stand over
  return (
    spans
      .filter((span) => span > 0)
      // never narrower than its words: one digit more, or a wider font, moves a head instead of
      // printing it over its neighbour
      .map((span, k) => `minmax(min-content, ${span + (k ? between : 0)}fr)`)
      .join(" ")
  );
}

/** The box of the mass, as wide for its height as its grid, so that no band is left empty. */
function massAspect(counts: readonly number[], total: number) {
  const { cols, rows } = massGrid(counts, total, MASS_SHAPE);
  return cols / rows;
}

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

/** The Field page body. Needs the providers above it. */
export function FieldExplorer({
  region,
  serverRegion,
  selector,
  note,
  payload,
  initial,
  bare,
  names,
  failed,
}: FieldExplorerProps) {
  /** What every count of this page was counted within: nothing for Worldwide. */
  const at = useMemo(() => (region === "worldwide" ? {} : { region }), [region]);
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
    // without the dots the server's summary stands: the empty one for a visitor who has no skills
    () =>
      payload && model
        ? summarize(payload, model)
        : hydrated && skills.length === 0
          ? bare
          : initial,
    [payload, model, initial, bare, hydrated, skills],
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
      // a skill from a CV may stand in no live ad
      SKILLS_BY_SLUG.get(slug)?.name ??
      slug,
    [options, names],
  );
  const namesOf = (slugs: readonly string[]) => slugs.map(nameOf).join(" and ");

  /** The model before this one, for what the change did. */
  const [track, setTrack] = useState<{
    model: FieldModel | null;
    was: FieldModel | null;
    region: Region;
  }>({ model, was: null, region });
  /** The model whose dots have landed. */
  const [landedOn, setLandedOn] = useState<FieldModel | null>(null);
  if (model && track.model !== model) {
    // another region is other ads and no movement: a cut, with nothing gained or lost
    setTrack({ model, was: track.region === region ? track.model : null, region });
    setLandedOn(null);
  }
  /** True from a change until its dots are where they belong. */
  const busy = track.was !== null && landedOn !== model;

  const [selected, setSelected] = useState(-1);
  const [opened, setOpened] = useState(-1);
  const [list, setList] = useState<ListKey | null>(null);
  /** The group of the dot a finger came down on, while its sheet is open. */
  const [tapped, setTapped] = useState<{ group: GroupKey; around: Spot[] } | null>(null);
  /** On a wide screen: where the field's left side is, for a list to stand on it. */
  const [panel, setPanel] = useState<{ left: number; width: number; inline?: boolean }>();
  const sheet = useRef<HTMLElement>(null);
  /** On a wide screen: the top of the column past the line, where one ad's card stands. */
  const [dock, setDock] = useState<Dock>();
  const stack = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLElement>(null);
  const [tallies] = useState(createTallies);

  // an ad and a list are of one region's dots
  const [seenRegion, setSeenRegion] = useState(region);
  if (seenRegion !== region) {
    setSeenRegion(region);
    setSelected(-1);
    setOpened(-1);
    setTapped(null);
    setList(null);
  }

  const router = useRouter();
  const follow = (href: string) => router.push(href);
  const closeList = useSheetHistory(list !== null, () => setList(null), follow);
  const closeAd = useSheetHistory(
    opened >= 0,
    () => {
      setOpened(-1);
      setSelected(-1);
      setTapped(null);
    },
    follow,
  );
  const open = (ad: number, at?: { x: number; y: number }) => {
    if (ad < 0) {
      if (opened >= 0) closeAd();
      return;
    }
    setTapped(null);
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
    // a skill's ads are dots on the field: their list takes the matches' list's place in the
    // panel, so that none of them is covered
    const inline = key.startsWith("skill:") && window.matchMedia("(min-width: 1280px)").matches;
    setPanel({ left, width: line.right - left, inline });
    setList(key);
  };

  /** The sheet stands over the foot of the window: the chosen dot has to stay above it. */
  const inSight = (spot: Spot) =>
    requestAnimationFrame(() => {
      const top = sheet.current?.getBoundingClientRect().top ?? window.innerHeight;
      const y = spot.y - window.scrollY;
      if (y > top - 24 || y < 24) window.scrollBy({ top: y - top + 72, behavior: "instant" });
    });
  const choose = (spot: Spot) => {
    setSelected(spot.ad);
    setOpened(spot.ad);
    inSight(spot);
  };
  const tap = (ad: number, group: GroupKey, around: Spot[]) => {
    setDock(undefined);
    setTapped({ group, around });
    choose(around.find((spot) => spot.ad === ad)!);
    requestAnimationFrame(() => sheet.current?.focus({ preventScroll: true }));
  };

  const roomy = useRoomy();
  const addSkill = (slug: string) => {
    dispatch(simulatorActions.add(slug));
  };
  /** The box to type in, or on a phone the chip that opens it: whichever is shown. */
  const focusAdd = () =>
    requestAnimationFrame(() => {
      const ways = main.current!.querySelectorAll<HTMLElement>("[data-add] :is(input, button)");
      [...ways].find((way) => way.checkVisibility())?.focus();
    });
  const startWithMine = () => {
    dispatch(simulatorActions.setAll([]));
    focusAdd();
  };
  const cv = useCvImport();
  const file = useRef<HTMLInputElement>(null);
  const chooseFile = () => file.current?.click();
  /** The folded way in has been pressed open. */
  const [cvOpen, setCvOpen] = useState(false);
  const foldButton = useRef<HTMLButtonElement>(null);
  const dragging = useFileDrop(cv.readFile);
  /**
   * The stack the last import brought, until anything changes it: said once, to those who cannot
   * see the page move.
   */
  const [imported, setImported] = useState<{ count: number; stack: string }>();
  /** What follows the dialog's closing, once it has handed the focus back. */
  const afterConfirm = useRef<() => void>(undefined);
  /** The way in that is there: its button, or the one that unfolds it. */
  const focusChoose = () =>
    (
      main.current?.querySelector<HTMLElement>(".cv-box :is([data-choose], textarea)") ??
      foldButton.current
    )?.focus();
  const closeConfirm = useSheetHistory(cv.stage.at === "confirm", () => {
    // taken: what was read is dropped. Turned down: pasted words stay, to be changed
    if (afterConfirm.current) cv.clear();
    else cv.cancel();
    const then = afterConfirm.current ?? focusChoose;
    afterConfirm.current = undefined;
    // after the dialog has gone and the frame that gives the focus back
    requestAnimationFrame(() => requestAnimationFrame(then));
  });
  /** One step, so that one Undo takes it back. Only the skills' names are kept. */
  const confirmImport = (found: string[]) => {
    // the same skills in another order are no change, and no step for Undo to take back
    const same = sameSkills(found, skills);
    dispatch(same ? simulatorActions.keep() : simulatorActions.setAll(found));
    setImported({ count: found.length, stack: `${region} ${(same ? skills : found).join()}` });
    setCvOpen(false);
    afterConfirm.current = () => {
      const heading = main.current?.querySelector<HTMLElement>("#skills-heading");
      heading?.focus({ preventScroll: true });
      // from the top, where the chips and the count both stand and nothing is cut in half
      window.scrollTo({ top: 0, behavior: "instant" });
    };
    closeConfirm();
  };
  const typeMine = () => {
    cv.clear();
    setCvOpen(false);
    // a stack of one's own is not thrown away by a way out of a problem
    if (isExample) startWithMine();
    else focusAdd();
  };
  /** The box opens over its button: the focus goes up to it, where Tab would never lead. */
  const openCv = () => {
    setCvOpen(true);
    requestAnimationFrame(focusChoose);
  };
  const closeCv = () => {
    cv.clear();
    setCvOpen(false);
    requestAnimationFrame(() => foldButton.current?.focus());
  };

  const removeSkill = (slug: string, at: number) => {
    dispatch(simulatorActions.remove(slug));
    requestAnimationFrame(() => {
      const left = stack.current?.querySelectorAll<HTMLButtonElement>("li[data-chip] button");
      const next = left?.[Math.min(at, left.length - 1)];
      if (next) next.focus();
      else focusAdd();
    });
  };

  // the total moves with the dots, one for each that passes the line
  const onProgress = useCallback(
    (to: FieldModel, tally: Tally | null) => {
      if (tally) tallies.set(to, tally);
      else setLandedOn(to);
    },
    [tallies],
  );

  // the next change of any kind, an Undo too, has its own words
  if (imported && imported.stack !== `${region} ${skills.join()}`) setImported(undefined);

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
        <p className="leading-snug font-semibold wrap-anywhere">
          <AdTitle title={line.title} language={line.language} />
        </p>
        <p className="wrap-anywhere text-ink-2">{line.company}</p>
        <p className={over ? "font-semibold text-over" : "text-ink-3"}>
          {line.percent === null
            ? "No score"
            : `${formatPercent(line.percent)} match, ${over ? "over" : "short of"} the 70% line`}
        </p>
      </>
    );
  };
  const selectedLine = model && selected >= 0 ? adLine(payload!, model, selected) : null;

  /** To the dot before or after the chosen one, as the tapped group reads. */
  const step = (by: number) => {
    if (!tapped) return;
    const spot = tapped.around[tapped.around.findIndex((s) => s.ad === opened) + by];
    if (spot) choose(spot);
  };
  const listGroup = () => {
    if (!tapped) return;
    main.current?.querySelector<HTMLElement>("[role=application]")?.focus({ preventScroll: true });
    setOpened(-1);
    setSelected(-1);
    setTapped(null);
    openList(tapped.group);
  };

  const slugOf = (skill: number) => payload!.skills[skill]!.slug;
  const groupAds = (key: ListKey): number[] => {
    if (!model) return NONE;
    if (key === "over") return model.over;
    if (key.startsWith("skill:")) return movedBy(payload!, model, addedBy(key));
    return restGroups(model)[key as "one" | "two" | "more" | "unscored"];
  };
  const groupTitle = (key: ListKey) => {
    if (key.startsWith("skill:"))
      return `Ads naming four skills or more that ${namesOf(addedBy(key))} ${
        addedBy(key).length > 1 ? "together move" : "moves"
      } over the 70% line`;
    if (key === "over") return isExample ? "Ads that match" : "Ads you match";
    if (key === "one") return "1 skill away";
    if (key === "two") return "2 skills away";
    if (key === "more") return "3 or more away";
    return "Ads without a score";
  };

  const best = useMemo(() => {
    if (!payload || !model) return shown.best.map((ad) => ({ ...ad, fresh: false, openings: 1 }));
    const isNew = new Set(change?.fresh);
    return bestAds(payload, model, BEST_SHOWN).map((i) => ({
      ...adLine(payload, model, i),
      fresh: isNew.has(i),
      openings: openings(payload, model, i),
    }));
  }, [payload, model, change, shown]);
  const view = shown;

  // when no single skill moves an ad, the nearest step that does
  const stuck = view.rows.length === 0;
  const thin = view.owned.length > 0 && (stuck || view.rows[0]!.moved < FEW);
  // pairing every skill with every other takes a while: in a task of its own, and only when the
  // single skills offer little
  const [paired, setPaired] = useState<{
    steps: Closest;
    owned: string[];
    of: FieldPayload;
  } | null>(null);
  const basis = model;
  useEffect(() => {
    if (!payload || !basis || !thin) return;
    const later = window.setTimeout(() =>
      setPaired({ steps: closestSteps(payload, basis), owned: basis.owned, of: payload }),
    );
    return () => clearTimeout(later);
  }, [payload, basis, thin]);
  const next =
    thin && paired?.of === payload && paired?.owned.join() === view.owned.join() ? paired : null;

  // a visitor's own stack is shown when it is whole: the pairs, where they are offered, come a
  // task after the dots, and a row that arrived later would move what is under it
  const unready =
    !model &&
    (region !== serverRegion || (hydrated && skills.length > 0 && !sameSkills(skills, example)));
  const pairing = !!model && thin && !next && skills.length > 0 && !sameSkills(skills, example);
  const [shownOnce, setShownOnce] = useState(false);
  if (model && !pairing && !shownOnce) setShownOnce(true);

  const empty = view.owned.length === 0;
  /** A first visit: the way in stands large. With skills of one's own it folds to one button. */
  const big = isExample && !empty;
  const busyCv = cv.pasting || cv.stage.at === "reading" || cv.stage.at === "problem" || cvOpen;
  const foldCv = !big && (
    <button
      ref={foldButton}
      type="button"
      className="cv-fold needs-js"
      aria-expanded={busyCv}
      onClick={() => (busyCv ? closeCv() : openCv())}
    >
      {empty ? "Import a CV" : "Replace with a CV"}
    </button>
  );
  /** No one skill and no two together reach a match: said where the offer would be named. */
  const noAdvice =
    !empty && view.live > 0 && view.rows.length === 0 && next?.steps.pairs.length === 0;
  const single = (row: SummaryRow): Step => ({
    key: row.slug,
    name: row.name,
    added: [row.slug],
    count: row.moved,
    metric: { id: "stack.moved", params: { skills: view.owned, skill: row.slug, ...at } },
  });
  const pairs = (next?.steps.pairs ?? []).map((pair): Step => {
    const [first, second] = [slugOf(pair.first), slugOf(pair.second)];
    return {
      key: `${first} ${second}`,
      name: `${nameOf(first)} and ${nameOf(second)}`,
      added: [first, second],
      count: pair.ads,
      metric: { id: "stack.pair", params: { skills: next!.owned, first, second, ...at } },
    };
  });
  // with no skills yet, the ones asked for most
  const asked = [...options].sort((a, b) => b.ads - a.ads).slice(0, ASKED);
  // when no skill alone moves an ad over: which bring the most to one skill short
  // worked out only then: it takes a slow phone a tenth of a second
  const stalled = view.rows.length === 0;
  const near = useMemo(
    () => (stalled && payload && model && model.owned.length > 0 ? closers(payload, model) : null),
    [stalled, payload, model],
  );
  const closer = (slug: string, name: string, count: number): Step => ({
    key: slug,
    name,
    added: [slug],
    count,
    metric: { id: "closer" },
  });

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
    pairs.length === 0
      ? singles
      : // a pair's name is two names: three cards in the row when one stands in it
        [
          ...singles.slice(0, STEPS - 1 - Math.min(2, pairs.length)),
          ...pairs.slice(0, singles.length ? 2 : STEPS - 1),
        ]
  ).slice(0, STEPS);

  const steps: Step[] = listedSteps;
  const take = (step: Step) =>
    dispatch(
      step.added.length === 1
        ? simulatorActions.add(step.added[0]!)
        : simulatorActions.addAll(step.added),
    );

  /** The skill under the pointer or the keyboard. */
  const [pointed, setPointed] = useState<Step | null>(null);
  // and of the skill whose ads are listed beside the field
  const docked = list?.startsWith("skill:") && panel?.inline ? list.slice(6) : undefined;
  // the rings are of the skill pointed at, and else of the best one on offer
  const brings = (step: Step) =>
    (step.metric.id === "stack.moved" || step.metric.id === "stack.pair") &&
    step.count > 0 &&
    !step.added.some((slug) => model?.owned.includes(slug));
  const offered = !model
    ? undefined
    : pointed && brings(pointed)
      ? pointed
      : bestStep(steps.filter(brings));
  // those on offer are ringed where they stand; with a skill's list beside the field, its own
  const onShow = (docked && steps.find((step) => step.added.join(" ") === docked)) || offered;
  const offeredKey = docked ?? onShow?.added.join(" ") ?? "";
  const ringed = useMemo(
    () => (payload && model && offeredKey ? movedBy(payload, model, offeredKey.split(" ")) : NONE),
    [payload, model, offeredKey],
  );
  const inTwo = model ? ringed.filter((i) => model.need[i]! > 1).length : 0;
  const ringGroup = inTwo > ringed.length / 2 ? "two" : "one";
  // room for the largest offer, so that pointing at another moves nothing
  const reserve = Math.max(0, ...steps.filter(brings).map((step) => step.count));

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
              params={{ skills: model.owned, skill: slug, ...at }}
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
  }, [list, payload, model, at]);

  // and those no offer counts, naming two or three skills: no skill is offered for them
  const thinAds = sections
    ? restGroups(model!)
        .one.filter((i) => model!.skillCount[i]! < FULL_SKILLS)
        .sort(
          (a, b) =>
            (adLine(payload!, model!, b).percent ?? 0) - (adLine(payload!, model!, a).percent ?? 0),
        )
    : NONE;
  const thinOneAway = {
    title: "Naming only two or three skills",
    total: thinAds.length,
    ad: (n: number) => adLine(payload!, model!, thinAds[n]!),
  };

  // the list behind a row says what each match is now and what the skill would make of it
  const after = useMemo(() => {
    if (!payload || !list?.startsWith("skill:")) return null;
    return fieldModel(payload, [...owned, ...addedBy(list)]);
  }, [payload, owned, list]);
  const listed = list ? groupAds(list) : NONE;
  // a group short of the line, and the ads a skill would move, read from the closest down
  const by = after ?? (list === "one" || list === "two" || list === "more" ? model : null);
  const sorted = by
    ? [...listed].sort(
        (a, b) =>
          by.have[b]! * by.total[a]! - by.have[a]! * by.total[b]! || by.need[a]! - by.need[b]!,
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
  const params = { skills: view.owned, ...at };
  /** Nothing matches: the column past the line says what would, instead of a nought. */
  const none = (model ? model.over.length : shown.over) === 0;
  const unmatched = (model ? model.over.length : shown.over) === 0;
  // where there are fewer matches than rows for them, the ads that come nearest take the rest
  const spare = unmatched ? 3 : MATCHES_NAMED - Math.min(MATCHES_NAMED, best.length);
  const closest = useMemo(
    () =>
      payload && model && spare > 0 && model.owned.length > 0
        ? closestAds(payload, model, spare)
        : [],
    [payload, model, spare],
  );
  /** At least this many skills are named by most of the scored ads. */
  const typical = useMemo(() => {
    if (!model) return 0;
    const named = [...model.skillCount].filter((_, i) => model.zone[i] !== ZONE.unscored);
    return named.sort((a, b) => b - a)[Math.floor(named.length / 2)] ?? 0;
  }, [model]);
  const further = view.rest.two + view.rest.more;
  const oneAway = view.short - further;
  const counts = GROUPS.map(([key]) => view.rest[key]);
  const scored = view.live - view.unscored;
  // the lists of the row's skills, one tab each
  const tabs = steps.flatMap((step) =>
    (step.metric.id === "stack.moved" || step.metric.id === "stack.pair") && step.count > 0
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
  const gained = change && landed;
  /** An add that took nothing over the line. */
  const onlyNearer =
    gained && change.delta === 0 && change.added.length > 0 && change.removed.length === 0
      ? change
      : null;
  // ads naming two or three skills cross too, though no offer counted them: said apart (§11.4)
  const thinCrossed =
    gained && change.added.length > 0 && change.removed.length === 0
      ? change.fresh.filter((i) => model!.skillCount[i]! < FULL_SKILLS).length
      : 0;
  const thinFigure =
    thinCrossed > 0 && change!.added.length <= 2 ? (
      change!.added.length === 1 ? (
        <Metric
          id="stack.moved.thin"
          params={{ skills: change!.before, skill: change!.added[0]!, ...at }}
          value={thinCrossed}
        />
      ) : (
        <Metric
          id="stack.pair.thin"
          params={{
            skills: change!.before,
            first: change!.added[0]!,
            second: change!.added[1]!,
            ...at,
          }}
          value={thinCrossed}
        />
      )
    ) : (
      <span data-number-source="difference">{formatCount(thinCrossed)}</span>
    );
  // the newly near stand out for a moment; at rest the dots over the line are all one size
  const marked = onlyNearer ? onlyNearer.oneAway : NONE;

  /** A group's head: how many ads it holds, and how far they are. */
  const head = (key: (typeof GROUPS)[number][0], words: readonly string[], count: number) => (
    // one box: it moves with its block, and what flies over the block passes behind it
    <span className="group-head">
      <span className="group-count">
        <Live tallies={tallies} of={model} landed={landed} pick={(t) => t[key]}>
          {(n) =>
            key === "one" ? (
              <Metric id="stack.reach.one" params={params} value={n ?? oneAway} />
            ) : (
              <span data-number-source="/api/field">{formatCount(n ?? count)}</span>
            )
          }
        </Live>
      </span>{" "}
      {/* broken between the two only, where the column is narrow */}
      <span data-number-source="definition" className="group-words">
        <span>{words[0]}</span> <span>{words[1]}</span>
      </span>
    </span>
  );

  /** By how many the total moved, and with what: the figure and the words after it. */
  const moved = (by: NonNullable<typeof change>) => ({
    figure: `${by.delta < 0 ? "−" : "+"}${formatCount(Math.abs(by.delta))}`,
    words:
      by.added.length > 0 && by.removed.length === 0
        ? `from ${listFormat.format(by.added.map(nameOf))}`
        : by.removed.length > 0 && by.added.length === 0
          ? `without ${listFormat.format(by.removed.map(nameOf))}`
          : "",
  });
  /** The head of a group: the way to the list of its ads. */
  const openable = (key: (typeof GROUPS)[number][0], words: string[], count: number) =>
    model && count > 0 ? (
      <button type="button" className="group-open" onClick={() => openList(key)}>
        {head(key, words, count)}
        <span className="sr-only">: list these ads</span>
      </button>
    ) : (
      head(key, words, count)
    );

  /** What the rings are, said by the group they stand in. */
  // the next step is not named before the dots are in: until then the last words stay, faded out
  const toName = landed && ringed.length > 0 ? onShow : undefined;
  const [named, setNamed] = useState<Step>();
  if (landed && (toName?.key !== named?.key || toName?.count !== named?.count)) setNamed(toName);
  const ringKey = named && (
    <span
      data-testid="preview"
      className="ring-key"
      data-fit={ringFit(named.name)}
      data-pair={named.added.length > 1 || undefined}
    >
      <span aria-hidden="true" className="ring-mark" />
      <span className="font-bold text-over">
        <Metric {...named.metric} value={named.count} />
      </span>{" "}
      more<span className="ring-with"> if you learn {named.name}</span>
    </span>
  );
  const starter = (
    <Starter
      options={options}
      owned={owned}
      asked={asked}
      at={at}
      onAdd={(slug) => {
        addSkill(slug);
        focusAdd();
      }}
    />
  );

  return (
    <main
      ref={main}
      data-own-line
      data-empty={empty || undefined}
      data-example={isExample || undefined}
      // a stack of one's own, and only the example's figures to show until the dots are in
      data-waiting={unready || (pairing && !shownOnce) || undefined}
    >
      <div className="field-top">
        <h1 className="wide field-title">
          See which tech jobs your CV matches, and what to learn next.
        </h1>
        {(big || busyCv) && (
          <CvBox
            cv={cv}
            onChoose={chooseFile}
            onType={typeMine}
            onClose={big ? undefined : closeCv}
            standing={big || cvOpen}
            dragging={dragging}
          />
        )}
        {big && (
          <noscript>
            <p className="cv-noscript">
              Reading a CV needs JavaScript. You can <Link href="/jobs">browse the job ads</Link>{" "}
              without it.
            </p>
          </noscript>
        )}
        <input
          ref={file}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          hidden
          onChange={(e) => {
            const chosen = pickFile(e.target.files!);
            // so that the same file can be chosen again
            e.target.value = "";
            if (chosen) cv.readFile(chosen);
          }}
        />
        <section
          ref={stack}
          aria-labelledby="skills-heading"
          data-example={isExample || undefined}
          className="skills"
          hidden={empty}
        >
          <h2 id="skills-heading" tabIndex={-1} className="text-xs font-bold sm:text-sm">
            {!isExample
              ? "My skills"
              : changed
                ? "Example, edited"
                : "Example: a frontend developer"}
          </h2>
          <SkillChips
            skills={skills}
            nameOf={nameOf}
            onRemove={removeSkill}
            // an example that has only been added to: one whose own skills were taken is being
            // worked on, and shows them all
            short={isExample && !dropped}
            last={!empty && <AddSkill options={options} owned={owned} onAdd={addSkill} />}
          />
          {isExample && changed && (
            <button
              type="button"
              className="skills-keep max-sm:hidden"
              onClick={() => dispatch(simulatorActions.keep())}
            >
              Keep this example
            </button>
          )}
          {!empty && foldCv}
        </section>
        {empty && <div className="cv-quiet">{foldCv}</div>}
        <p className="field-lede">
          Each dot is one of <Metric id="ads.live" params={at} value={shown.live} /> live tech job
          ads {WHERE[region]},{" "}
          <time className="inline-block whitespace-nowrap" dateTime={shown.generatedAt}>
            {dateFormat.format(new Date(shown.generatedAt))}
          </time>
          .<span className="cue-point"> Point at a dot to read its ad.</span>
          <span className="cue-tap"> Tap a dot to read its ad.</span>
        </p>
        <div className="field-region">{selector}</div>
        {empty && !roomy && starter}
      </div>

      <div className="stage">
        {/* first, so that the words are painted over it where they take a pointer */}
        {model && (
          <FieldCanvas
            key={region}
            model={model}
            marked={marked}
            offered={ringed}
            reserve={reserve}
            label={`Field of live job ads. ${formatCount(model.over.length)} ${isExample ? "match" : "you match"}, ${formatCount(model.n - model.over.length - shown.unscored)} short of the 70% line, ${formatCount(shown.unscored)} without a score.`}
            selected={selected}
            onSelect={setSelected}
            onOpen={open}
            onTap={tap}
            lifted={tapped !== null}
            onProgress={onProgress}
            covered={opened >= 0 || list !== null}
            describe={describe}
          />
        )}
        <div className="on-field">
          <LearnNext
            // with no skills the way in is above; here only what takes a change back
            title={
              // no offer at all: what there is to say stands where an offer is named
              empty || (noAdvice && steps.length === 0)
                ? ""
                : steps.length > 0 && steps.every((step) => step.metric.id === "stack.pair")
                  ? LEARN_TWO
                  : LEARN_ONE
            }
            steps={empty ? [] : steps}
            busy={busy}
            onTake={take}
            onSee={(step) => openList(`skill:${step}`)}
            onPoint={setPointed}
            ringed={offered?.key}
            tools={
              <SkillTools
                // the example is named once, over the chips
                note={isExample || skills.length === 0 ? "" : "Saved in this browser."}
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
                back={empty ? simulatorActions.reset : undefined}
              />
            }
          />

          <div className="reach">
            <div data-flow data-line className="mass">
              <div className="mass-columns">
                <div className="group-row">
                  <ul
                    className="group-labels"
                    style={{
                      gridTemplateColumns: headTracks(counts, scored),
                    }}
                  >
                    {GROUPS.map(([key, ...words], at) => ({ key, words, at }))
                      .filter(({ at }) => counts[at]! > 0)
                      .map(({ key, words, at }, k) => (
                        <li
                          key={key}
                          data-group={key}
                          className="group-label"
                          style={{ gridColumn: 1 + k }}
                        >
                          {openable(key, words, counts[at]!)}
                        </li>
                      ))}
                  </ul>
                  <div
                    className="ring-row"
                    style={{ gridTemplateColumns: headTracks(counts, scored) }}
                  >
                    {GROUPS.map(([key], at) => ({ key, at }))
                      .filter(({ at }) => counts[at]! > 0)
                      .map(({ key }, k) => (
                        <span key={key} style={{ gridColumn: 1 + k }}>
                          {roomy && key === ringGroup && ringKey}
                        </span>
                      ))}
                  </div>
                </div>
                <div
                  aria-hidden="true"
                  data-dots="mass"
                  className="dots dots-mass"
                  style={{ aspectRatio: massAspect(counts, scored) }}
                />
              </div>
              {/* on a phone: the nearest group first, under the line that lies across */}
              <ul className="mass-rows">
                {GROUPS.map(([key, ...words], at) => ({ key, words, at }))
                  .reverse()
                  .map(({ key, words, at }) => (
                    // an empty group keeps its place, unseen: no step moves what follows
                    <li
                      key={key}
                      data-group={key}
                      data-none={counts[at] === 0 || undefined}
                      className="group-label"
                    >
                      {openable(key, words, counts[at]!)}
                      {!roomy && key === ringGroup && ringKey}
                      <div
                        aria-hidden="true"
                        data-dots={key}
                        className="dots"
                        // until the dots are drawn, about as high as they will be
                        style={{
                          height: `var(--h-${key}, ${Math.ceil(counts[at]! / 48) * 7.5}px)`,
                        }}
                      />
                    </li>
                  ))}
              </ul>
            </div>
          </div>

          {/* the matches: their number, their dots, and under them the best by name */}
          <div className="side">
            <div
              data-flow
              data-none={none || undefined}
              data-empty={empty || undefined}
              className="goal"
            >
              {/* the line's name and what it means: on the line, or on a phone under it */}
              <p className="line-label">
                <span className="line-name">
                  <span data-number-source="definition">{formatPercent(70)}</span> match line
                </span>{" "}
                <span className="line-rule">
                  You match an ad when you have{" "}
                  <span data-number-source="definition">{formatPercent(70)}</span> of the skills it
                  asks for. <span className="line-weigh">Must-haves weigh most.</span>
                </span>
              </p>
              <div className="answer">
                <h2 className="sr-only">{isExample ? "Ads that match" : "Ads you match"}</h2>
                {view.live === 0 ? (
                  <p className="none-title">No live ads in {REGION_NAMES[region]} now</p>
                ) : (
                  none && !empty && <p className="none-title">No match yet</p>
                )}
                <div className="number-row">
                  <p
                    // said to a screen reader only where the eye has words instead of a nought
                    className={none ? "sr-only" : "reach-total"}
                    style={{ "--chars": formatCount(view.over).length } as React.CSSProperties}
                  >
                    <Live tallies={tallies} of={model} landed={landed} pick={(t) => t.total}>
                      {(n) => <Metric id="stack.over" params={params} value={n ?? view.over} />}
                    </Live>
                  </p>
                  <div className="goal-said">
                    <p role="status" className={none ? "sr-only" : "goal-delta"}>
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
                          // a figure without its cause says nothing
                          moved(change).words && (
                            <span data-testid="done">
                              <span data-testid="delta" className="goal-gain">
                                {moved(change).figure.slice(0, 1)}
                                <span data-number-source="difference">
                                  {moved(change).figure.slice(1)}
                                </span>
                              </span>{" "}
                              {moved(change).words}
                              {thinCrossed > 0 && (
                                <span data-testid="thin" className="goal-thin">
                                  {thinFigure} of them {plural(thinCrossed, "names", "name")} only
                                  two or three skills
                                </span>
                              )}
                            </span>
                          )
                        ))
                      )}
                    </p>
                    {none && !empty && oneAway > 0 && (
                      <p className="none-near">
                        <span data-number-source="/api/field" className="font-bold">
                          {formatCount(oneAway)}
                        </span>{" "}
                        {plural(oneAway, "ad is", "ads are")} 1 skill away
                      </p>
                    )}
                  </div>
                </div>
                <p className={none ? "sr-only" : "goal-name"}>
                  {/* once edited the heading says whose it is, and what changed needs the room */}
                  {isExample && changed
                    ? plural(view.over, "ad matches", "ads match")
                    : isExample
                      ? plural(view.over, "ad matches this example", "ads match this example")
                      : plural(view.over, "ad you match", "ads you match")}
                </p>
                {!empty && (
                  <button
                    style={view.over ? undefined : { visibility: "hidden" }}
                    type="button"
                    className="field-see goal-see"
                    onClick={() => openList("over")}
                  >
                    <Live tallies={tallies} of={model} landed={landed} pick={(t) => t.total}>
                      {(n) => (
                        <>
                          See all{" "}
                          <span data-number-source="stack">{formatCount(n ?? view.over)}</span>
                        </>
                      )}
                    </Live>
                  </button>
                )}
                {empty && roomy && starter}
                {!empty && noAdvice && (
                  <p className="ring-label" data-number-source="skill names">
                    {noAdviceText(view.owned.map(nameOf))}
                  </p>
                )}
                {none && !empty && !noAdvice && view.owned.length <= 2 && typical > 0 && (
                  <p className="few">
                    Half of the scored ads name{" "}
                    <span data-number-source="/api/field">{formatCount(typical)}</span> skills or
                    more, so add the others you know.
                  </p>
                )}
              </div>
              {/* a phone's words for a dot, at the dots; a wide screen has them over the field */}
              <p className="match-key phone-key">
                {view.over > 0 && <span aria-hidden="true" className="key-dot" />}
                Each dot is one of <Metric id="ads.live" params={at} value={shown.live} /> live job
                ads.<span className="cue-point"> Point at one to read it.</span>
                <span className="cue-tap"> Tap one to read it.</span>
              </p>
              <div className="over-slot" data-line-across>
                <Dots group="over" />
                {none && !empty && view.live > 0 && (
                  <p className="nothing-over">Nothing over the line yet</p>
                )}
              </div>
            </div>

            {/* the matches by name; until there are any, the ads that come nearest */}
            {docked && model && (
              <AdList
                inline
                tabs={tabs}
                title={groupTitle(list!)}
                total={sorted.length}
                ad={listLine}
                adding={namesOf(docked.split(" "))}
                onClose={closeList}
              />
            )}
            <section
              data-flow
              data-below
              data-over={view.over}
              hidden={(unmatched && empty) || docked !== undefined}
              aria-labelledby="best-heading"
              className="result"
            >
              <h2 id="best-heading" className="result-head">
                {unmatched ? CLOSEST_ADS : BEST_MATCHES}
              </h2>
              {!unmatched && best.length > 0 && (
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
              {closest.length > 0 && (
                <>
                  {!unmatched && <h3 className="result-head pt-2">{CLOSEST_ADS}</h3>}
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
                                {missingNames(missing.map((skill) => payload!.skills[skill]!.name))}
                              </span>
                              {missing.length > NAMED_MISSING && (
                                <>
                                  {" +"}
                                  <span data-number-source="difference">
                                    {missing.length - 2}
                                  </span>{" "}
                                  more
                                </>
                              )}
                            </span>
                          }
                        />
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <div className="result-actions">
                {view.over > 0 && (
                  <Button
                    variant="quiet"
                    onClick={() => openList("over")}
                    className="result-all -ml-3.5"
                  >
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
                {/* a phone's chips have no room for it, and a row of its own would move the steps */}
                {isExample && changed && (
                  <button
                    type="button"
                    className="skills-keep sm:hidden"
                    onClick={() => dispatch(simulatorActions.keep())}
                  >
                    Keep this example
                  </button>
                )}
                <ShareButton skills={skills} className="share" />
              </div>
            </section>
          </div>

          {/* every live ad is a dot: those with nothing to score, under the field */}
          <div data-flow className="far-all">
            <p>
              <Metric id="ads.unscored" params={at} value={view.unscored} /> more ads name fewer
              than two skills, so they have no score
            </p>
            <Dots group="unscored" />
          </div>
        </div>

        {failed && (
          <div role="alert" className="field-failed">
            {failed}
          </div>
        )}
      </div>

      <div className="best">
        {note}
        <p className="field-source">
          <span className="max-sm:hidden">
            From {/* a source with no ads in the region is left out */}
            {SOURCE_NAMES.filter(([source]) => shown.sources[source] > 0).map(
              ([source, name], i) => (
                <span key={source}>
                  {i > 0 && ", "}
                  {name} (
                  <Metric id={`ads.live.${source}`} params={at} value={shown.sources[source]} />)
                </span>
              ),
            )}
            .{" "}
          </span>
          {sourceNote(shown.sources.platsbanken > 0)}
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
            <FieldTable summary={shown} example={isExample} at={at} />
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

      {dragging && (
        <div aria-hidden="true" className="cv-over">
          <p>Drop your CV (PDF) to read it here</p>
        </div>
      )}
      <p role="status" className="sr-only">
        {imported && model && !busy
          ? `${imported.count} ${plural(imported.count, "skill", "skills")} from your CV. You match ${formatCount(model.over.length)} ${plural(model.over.length, "ad", "ads")}.`
          : ""}
      </p>
      {cv.stage.at === "confirm" && (
        <CvConfirm
          found={cv.stage.found}
          pagesRead={cv.stage.pagesRead}
          pages={cv.stage.pages}
          nameOf={nameOf}
          options={options}
          present={isExample ? [] : skills}
          onUse={confirmImport}
          onCancel={closeConfirm}
        />
      )}

      {list && model && !docked && (
        <AdList
          key={list.startsWith("skill:") ? "skill" : list}
          tabs={list.startsWith("skill:") ? tabs : undefined}
          title={groupTitle(list)}
          total={sorted.length}
          ad={listLine}
          adding={list.startsWith("skill:") ? namesOf(addedBy(list)) : undefined}
          panel={panel}
          sections={sections?.map((section) => ({
            ...section,
            onAdd: () => {
              closeList();
              addSkill(section.slug);
            },
          }))}
          others={sections && thinOneAway}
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
          tap={
            tapped
              ? {
                  line: adLine(payload!, model, opened),
                  at: tapped.around.findIndex((s) => s.ad === opened),
                  around: tapped.around.length,
                  total: groupAds(tapped.group).length,
                }
              : undefined
          }
          onStep={step}
          onAll={listGroup}
        />
      )}
    </main>
  );
}
