"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { SkillCombobox, type SkillOption } from "@/components/skill-combobox";

/**
 * The last item among the chips. Where there is room it is the box to type in; on a phone it is
 * a chip that opens the box in its place, and closes it again when left empty.
 */
export function AddSkill({
  options,
  owned,
  onAdd,
}: {
  options: readonly SkillOption[];
  owned: ReadonlySet<string>;
  onAdd: (slug: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <div data-add data-open={open || undefined} className="add-skill">
      <button
        ref={button}
        type="button"
        className="add-open"
        aria-label="Add a skill"
        onClick={() => {
          // at once, within the tap: a phone raises its keyboard for no later focus
          flushSync(() => setOpen(true));
          host.current!.querySelector("input")!.focus();
        }}
      >
        <span aria-hidden="true">+</span>
        <span>
          Add<span className="add-rest"> a skill</span>
        </span>
      </button>
      <div
        ref={host}
        className="skills-input"
        onBlur={(e) => {
          if (!(e.target as HTMLInputElement).value) setOpen(false);
        }}
        onKeyDown={(e) => {
          const input = e.target as HTMLInputElement;
          if (e.key !== "Escape" || input.value || input.ariaExpanded === "true") return;
          flushSync(() => setOpen(false));
          button.current!.focus();
        }}
      >
        <SkillCombobox label="Add a skill" options={options} owned={owned} onAdd={onAdd} />
      </div>
    </div>
  );
}
