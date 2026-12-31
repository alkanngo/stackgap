"use client";

import { keepRegion } from "@/components/use-region";
import { RegionLink } from "@/components/region-link";
import { useRouter } from "next/navigation";
import { SKILLS_BY_SLUG } from "@/lib/skills/taxonomy";
import { EXAMPLE_SKILLS, selectSkills, simulatorActions } from "@/simulator";
import { useAppDispatch, useAppSelector } from "@/simulator";

const EXAMPLE = [...EXAMPLE_SKILLS].sort().join();

export const isExampleStack = (mine: readonly string[]) => [...mine].sort().join() === EXAMPLE;

/**
 * The box a visitor with no skills types their first into: the field's starter, which is there a
 * few frames after the address is. Its chips' own box would go when the stack is seen as empty.
 */
function focusSkillInput(frames = 0) {
  const input = document.querySelector<HTMLInputElement>(
    "section[aria-labelledby=starter-heading] input",
  );
  if (input && window.location.pathname === "/") input.focus();
  else if (frames < 600) requestAnimationFrame(() => focusSkillInput(frames + 1));
}

/** How many names go on one line of a narrow screen: as many as fit about 18 letters, at least one. */
function shown(names: readonly string[]) {
  let count = 1;
  while (count < names.length && names.slice(0, count + 1).join(", ").length <= 18) count += 1;
  return count;
}

const TEXT_LINK =
  "inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4";

/** Whose skills the matches are for, and the way to make them the visitor's own. */
export function Basis() {
  const stack = useAppSelector(selectSkills);
  const dispatch = useAppDispatch();
  const router = useRouter();
  const example = isExampleStack(stack);
  const start = () => {
    dispatch(simulatorActions.setAll([]));
    router.push(keepRegion("/"));
    focusSkillInput();
  };
  const names = [...stack].sort().map((s) => SKILLS_BY_SLUG.get(s)?.name ?? s);
  const first = names.slice(0, shown(names));
  const rest = names.slice(first.length);
  return (
    <div data-match className="flex flex-wrap items-center gap-x-1.5">
      <p className="min-w-0 text-sm text-ink-2" data-number-source="skill names">
        {example ? "Example stack: " : "Your skills: "}
        <span className="font-semibold text-ink">
          {names.length ? first.join(", ") : "none yet"}
          {rest.length > 0 && (
            <>
              {/* A narrow screen counts the rest; a screen reader still hears them. */}
              <span className="max-lg:sr-only">, {rest.join(", ")}</span>
              <span aria-hidden="true" className="lg:hidden">
                {" "}
                +{rest.length}
              </span>
            </>
          )}
        </span>
      </p>
      {/* The dot goes where the link goes, should they need a second line. */}
      <span className="flex items-center gap-x-1.5">
        <span aria-hidden="true" className="text-sm text-ink-3 max-[379px]:hidden">
          ·
        </span>
        {example ? (
          <button type="button" className={`needs-js cursor-pointer ${TEXT_LINK}`} onClick={start}>
            Start with mine
          </button>
        ) : (
          <RegionLink href="/" className={TEXT_LINK}>
            Change skills
          </RegionLink>
        )}
      </span>
    </div>
  );
}
