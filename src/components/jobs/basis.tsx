"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/button";
import { SKILLS_BY_SLUG } from "@/lib/skills/taxonomy";
import { EXAMPLE_SKILLS, selectSkills, simulatorActions } from "@/simulator";
import { useAppDispatch, useAppSelector } from "@/simulator";

const EXAMPLE = [...EXAMPLE_SKILLS].sort().join();

export const isExampleStack = (mine: readonly string[]) => [...mine].sort().join() === EXAMPLE;

/** The Field's skill field, which is there a few frames after the address is. */
function focusSkillInput(frames = 0) {
  const input = document.querySelector<HTMLInputElement>(
    "section[aria-labelledby=skills-heading] input",
  );
  if (input && window.location.pathname === "/") input.focus();
  else if (frames < 600) requestAnimationFrame(() => focusSkillInput(frames + 1));
}

/** Whose skills the matches are for, and the way to make them the visitor's own. */
export function Basis() {
  const stack = useAppSelector(selectSkills);
  const dispatch = useAppDispatch();
  const router = useRouter();
  const example = isExampleStack(stack);
  const start = () => {
    dispatch(simulatorActions.setAll([]));
    router.push("/");
    focusSkillInput();
  };
  return (
    <div data-match className="flex flex-wrap items-center gap-x-4">
      <p className="text-sm text-ink-2" data-number-source="skill names">
        {example ? "Matched against an example stack: " : "Matched against your skills: "}
        <span className="font-semibold text-ink">
          {stack.length
            ? [...stack]
                .sort()
                .map((s) => SKILLS_BY_SLUG.get(s)?.name ?? s)
                .join(", ")
            : "none yet"}
        </span>
        .
      </p>
      {example ? (
        <Button className="needs-js" onClick={start}>
          Start with mine
        </Button>
      ) : (
        <Link
          href="/"
          className="flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
        >
          Change skills
        </Link>
      )}
    </div>
  );
}
