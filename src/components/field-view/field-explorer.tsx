"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { Button } from "@/components/button";
import { Chip } from "@/components/chip";
import { formatCount, Metric } from "@/components/metric";
import { SkillCombobox, type SkillOption } from "@/components/skill-combobox";
import type { FieldPayload } from "@/contract";
import { FieldCanvas } from "@/field/field-canvas";
import type { Variant } from "@/field/layout";
import { buildModel, ZONE, zoneCounts } from "@/field/model";
import {
  createFieldIndex,
  nextBestSkill,
  previewSkill,
  scoreAll,
  skillAdCounts,
} from "@/lib/match";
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
import { LoadingState } from "@/components/states";
import { AdSheet } from "./ad-sheet";
import { FieldTable } from "./field-table";

export type FieldExplorerProps = {
  payload: FieldPayload;
  variant: Variant;
  /** More actions beside Undo and Redo, such as sharing a report. */
  actions?: React.ReactNode;
};

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** The Field page body. Needs a `SimulatorProvider` above it. */
export function FieldExplorer({ payload, variant, actions }: FieldExplorerProps) {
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

  const index = useMemo(() => createFieldIndex(payload), [payload]);
  const scores = useMemo(() => scoreAll(index, owned), [index, owned]);
  const model = useMemo(
    () => buildModel(payload, index, scores, owned),
    [payload, index, scores, owned],
  );
  const counts = useMemo(() => zoneCounts(model), [model]);
  const best = useMemo(() => nextBestSkill(index, owned, scores), [index, owned, scores]);

  const options = useMemo<SkillOption[]>(() => {
    const ads = skillAdCounts(index);
    return payload.skills.map((skill, i) => ({ ...skill, ads: ads[i]! }));
  }, [payload, index]);
  const bySlug = useMemo(() => new Map(options.map((o) => [o.slug, o])), [options]);
  const nameOf = useCallback((skill: number) => payload.skills[skill]!.name, [payload]);

  const [selected, setSelected] = useState(-1);
  const [opened, setOpened] = useState(false);
  const sheet = useRef<HTMLElement>(null);
  // the keyboard starts at the line: the first ad over it, else the first one short
  const [first, last] = useMemo(() => {
    const over = model.zone.indexOf(ZONE.over);
    const short = model.lanes[0]?.ads[0] ?? Math.max(0, model.zone.indexOf(ZONE.short));
    return [over >= 0 ? over : short, short];
  }, [model]);
  const percent = (ad: number) =>
    model.zone[ad] === ZONE.unscored
      ? "No score"
      : `${Math.floor((100 * model.have[ad]!) / model.total[ad]!)} % match, ${
          model.zone[ad] === ZONE.over ? "over" : "short of"
        } the line`;
  const open = (ad: number) => {
    setOpened(ad >= 0);
    // after it has rendered
    if (ad >= 0) requestAnimationFrame(() => sheet.current?.focus({ preventScroll: true }));
  };

  // What the last change did, said once and shown beside the number it moved.
  const [last_, setLast] = useState({ owned, over: counts.over, change: "", said: "", delta: 0 });
  if (last_.owned !== owned) {
    const added = [...owned].filter((s) => !last_.owned.has(s));
    const removed = [...last_.owned].filter((s) => !owned.has(s));
    const name = (slug: string) => bySlug.get(slug)?.name ?? slug;
    const one = (list: string[]) => (list.length === 1 ? name(list[0]!) : null);
    const [plus, minus] = [one(added), one(removed)];
    const delta = counts.over - last_.over;
    const moved =
      delta === 0
        ? "No ad crossed the line."
        : `${formatCount(Math.abs(delta))} ${delta > 0 ? "more" : "fewer"} over the line.`;
    setLast({
      owned,
      over: counts.over,
      change: plus ? `with ${plus}` : minus ? `without ${minus}` : "",
      said: `${plus ? `Added ${plus}. ` : minus ? `Removed ${minus}. ` : ""}${moved}`,
      delta,
    });
  }

  const preview = useMemo(() => {
    if (!previewSlug) return null;
    const mask = new Uint8Array(index.adCount);
    for (const ad of previewSkill(index, owned, previewSlug, scores).crossing) mask[ad] = 1;
    return mask;
  }, [previewSlug, index, owned, scores]);

  const addSkill = (slug: string) => dispatch(simulatorActions.add(slug));

  const summary = `${formatCount(counts.over)} ads over the line, ${formatCount(counts.short)} short of it, ${formatCount(counts.unscored)} without a score.`;
  const picked =
    selected >= 0
      ? `${payload.titles[selected]}, ${payload.companies[selected]}. ${percent(selected)}.`
      : "";
  const spoken = last_.said ? `${last_.said} ${summary}` : summary;

  if (!hydrated) return <LoadingState label="Reading your skills" />;

  return (
    <main className={opened ? "pb-72" : undefined}>
      <div className="split items-end pt-4 pb-4 sm:pt-6">
        <div className="short-side flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
          <div className="sm:pb-1">
            <h1 className="wide text-base font-bold sm:text-xl">How far your skills reach</h1>
            <p className="mt-1 hidden max-w-sm text-sm text-ink-3 md:block">
              An ad is over the line when you have 70 % of the technologies it asks for.{" "}
              <Metric id="field.live" value={model.n} /> live ads, read{" "}
              <time dateTime={payload.generatedAt}>
                {dateFormat.format(new Date(payload.generatedAt))}
              </time>
              .
            </p>
          </div>
          <p className="flex flex-col items-end text-right text-ink-2">
            <Metric
              id="field.short"
              value={counts.short}
              className="narrow text-display font-bold"
            />
            <span className="mt-1 text-sm font-semibold sm:text-lg">ads short of it</span>
          </p>
        </div>
        <p className="over-side flex flex-col items-start text-over">
          <Metric id="field.over" value={counts.over} className="narrow text-display font-bold" />
          <span className="mt-1 text-sm font-semibold sm:text-lg">
            over<span className="hidden sm:inline"> the line</span>
          </span>
        </p>
      </div>

      <div className="split items-start border-t border-hairline pt-3 pb-5">
        <section aria-labelledby="skills-heading" className="short-side relative">
          <h2 id="skills-heading" className="wide flex min-h-11 items-center text-base font-bold">
            Your skills
          </h2>
          {isExample && <p className="mb-1 text-sm text-ink-3">An example stack. Make it yours.</p>}
          <ul className="mt-1 flex flex-wrap items-center gap-1.5">
            {skills.map((slug) => {
              const skill = bySlug.get(slug);
              return (
                <li key={slug}>
                  <Chip
                    pressed
                    onToggle={() => dispatch(simulatorActions.remove(slug))}
                    label={`${skill?.name ?? slug}, in your skills. Remove.`}
                  >
                    {skill?.name ?? slug}
                  </Chip>
                </li>
              );
            })}
            <li className="min-w-48 flex-1">
              <SkillCombobox
                label="Add a skill you know"
                options={options}
                owned={owned}
                onAdd={addSkill}
              />
            </li>
          </ul>
          <div className="mt-1 -ml-3.5 flex sm:absolute sm:top-0 sm:right-1 sm:mt-0 sm:ml-0 md:right-3">
            <Button
              variant="quiet"
              onClick={() => dispatch(simulatorActions.undo())}
              disabled={!canUndo}
            >
              Undo
            </Button>
            <Button
              variant="quiet"
              onClick={() => dispatch(simulatorActions.redo())}
              disabled={!canRedo}
            >
              Redo
            </Button>
            <Button
              variant="quiet"
              onClick={() => dispatch(simulatorActions.reset())}
              disabled={isExample}
            >
              Reset
            </Button>
            {actions}
          </div>
        </section>

        <section aria-labelledby="next-heading" className="over-side">
          <h2
            id="next-heading"
            className="wide flex min-h-11 items-center text-sm font-bold sm:text-base"
          >
            Learn next
          </h2>
          {best ? (
            <button
              type="button"
              onClick={() => addSkill(best.slug)}
              onPointerEnter={() => setPreviewSlug(best.slug)}
              onPointerLeave={() => setPreviewSlug(null)}
              onFocus={() => setPreviewSlug(best.slug)}
              onBlur={() => setPreviewSlug(null)}
              className="mt-1 flex min-h-14 w-full flex-col items-start rounded-control border-2 border-over px-2 py-2 text-left hover:bg-raised sm:px-3.5"
            >
              <span className="text-base leading-tight font-bold wrap-anywhere sm:text-xl">
                + {best.name}
              </span>
              <span className="text-sm font-semibold text-over">
                {best.basis === "line" ? (
                  <>
                    <Metric id="field.next-moved" value={best.adsMoved} /> more over
                  </>
                ) : (
                  "Largest gain, none cross"
                )}
              </span>
            </button>
          ) : (
            <p className="mt-2 text-sm text-ink-3">You have every skill the live ads ask for.</p>
          )}
          {last_.change && (
            <p className="mt-2 text-sm">
              <strong className={last_.delta > 0 ? "text-over" : undefined}>
                <Metric
                  id="field.over-change"
                  value={last_.delta}
                  // a true minus sign: the hyphen is easy to miss
                  format={(v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${formatCount(Math.abs(v))}`}
                />
              </strong>{" "}
              over {last_.change}
            </p>
          )}
        </section>
      </div>

      <div className="split items-end pb-2">
        <ul
          aria-label="Legend"
          className="short-side flex flex-wrap justify-end gap-x-4 gap-y-1 text-xs text-ink-2"
        >
          <li className="mr-auto font-semibold text-ink">
            One {variant === "swarm" ? "dot" : "square"} is one ad. Select it to read it.
          </li>
          <Swatch className="bg-dot-short" shape={variant}>
            short of the line
          </Swatch>
          <Swatch className="bg-dot-quiet" shape={variant}>
            no score
          </Swatch>
        </ul>
        <ul aria-label="Legend, over the line" className="over-side text-xs text-ink-2">
          <Swatch className="bg-over-dot" shape={variant}>
            over the line
          </Swatch>
        </ul>
      </div>

      <FieldCanvas
        model={model}
        variant={variant}
        className={variant === "queue" ? "h-[38rem] sm:h-[36rem]" : "h-[30rem] sm:h-[31rem]"}
        skillName={nameOf}
        label={`Field of live job ads. ${summary}`}
        selected={selected}
        onSelect={setSelected}
        onOpen={open}
        opened={opened}
        first={first}
        last={last}
        describe={(ad) => (
          <>
            <p className="line-clamp-2 leading-snug font-semibold">{payload.titles[ad]}</p>
            <p className="truncate text-ink-2">{payload.companies[ad]}</p>
            <p className={model.zone[ad] === ZONE.over ? "font-semibold text-over" : "text-ink-3"}>
              {percent(ad)}
            </p>
          </>
        )}
        preview={preview}
        onLane={(skill) => addSkill(payload.skills[skill]!.slug)}
        onLanePreview={(skill) =>
          setPreviewSlug(skill === null ? null : payload.skills[skill]!.slug)
        }
      />

      <div className="split mt-10">
        <div className="short-side">
          <details className="group">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold underline underline-offset-4">
              Read the field as a table
            </summary>
            <div className="pt-2">
              <FieldTable model={model} />
            </div>
          </details>
        </div>
      </div>

      <p role="status" className="sr-only">
        {spoken}
      </p>
      <p aria-live="polite" className="sr-only">
        {picked}
      </p>

      {opened && selected >= 0 && selected < model.n && (
        <AdSheet
          ref={sheet}
          payload={payload}
          model={model}
          ad={selected}
          owned={owned}
          onAdd={addSkill}
          onClose={() => {
            setOpened(false);
            setSelected(-1);
          }}
        />
      )}
    </main>
  );
}

/** A legend mark, shaped like the dots of the variant. */
function Swatch({
  className,
  shape,
  children,
}: {
  className: string;
  shape: Variant;
  children: React.ReactNode;
}) {
  return (
    <li className="flex items-center gap-1.5">
      <span
        aria-hidden="true"
        className={`size-2.5 ${shape === "swarm" ? "rounded-full" : ""} ${className}`}
      />
      {children}
    </li>
  );
}
