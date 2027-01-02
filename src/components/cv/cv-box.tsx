"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/button";
import type { CvProblem } from "@/lib/cv";
import { modalOpen } from "@/simulator/modal-open";
import { pickFile, type CvImport } from "./use-cv-import";

/** What went wrong, in plain words, and what to do about it. */
const PROBLEMS: Record<CvProblem, string> = {
  "not-pdf": "That file is not a PDF. Save your CV as a PDF, or paste its text.",
  "too-big": "That is over 10 MB. Choose a smaller PDF, or paste the text of your CV.",
  locked: "That PDF is locked with a password. Save a copy without one, or paste the text.",
  broken: "That file could not be read: it may be damaged. Try another, or paste the text.",
  "no-text": "There is no text in that file, so it is probably a scan. Paste the text instead.",
  "no-skills": "We found no skills that job ads ask for. You can type your skills instead.",
  unavailable: "The CV reader could not be loaded. Check your connection and try again.",
};

type Way = "choose" | "paste" | "type";

const WAYS: Record<CvProblem, Way[]> = {
  "not-pdf": ["choose", "paste"],
  "too-big": ["choose", "paste"],
  locked: ["choose", "paste"],
  broken: ["choose", "paste"],
  "no-text": ["paste", "choose", "type"],
  "no-skills": ["type", "choose", "paste"],
  unavailable: ["choose", "type"],
};

/**
 * The way in: a bordered area to drop a PDF on, the button that chooses one, and beside it the
 * promise that it stays here. While a CV is read, and when it could not be, that is said in the
 * same place. The file input itself is the caller's, so that it outlives the box.
 */
export function CvBox({
  cv,
  onChoose,
  onType,
  onClose,
  standing,
  dragging,
}: {
  cv: CvImport;
  /** Opens the file chooser. */
  onChoose: () => void;
  /** Starts on one's own skills by typing them. */
  onType: () => void;
  /** Folds the box away again, where it was opened from its one button. */
  onClose?: () => void;
  /** The box is there of itself, not only for a dropped file or a paste under way. */
  standing: boolean;
  dragging: boolean;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const { stage, pasting } = cv;
  /** "Find my skills" pressed on an empty box: said, not sent. */
  const [empty, setEmpty] = useState(false);

  // what the visitor pressed has gone with the state before: the focus goes on to what is next.
  // A box that a dropped file brought is new in the middle of the flow, so it starts from idle.
  const seen = useRef<{ at: typeof stage.at; pasting: boolean }>({ at: "idle", pasting: false });
  useEffect(() => {
    const was = seen.current;
    seen.current = { at: stage.at, pasting };
    if (was.at === stage.at && was.pasting === pasting) return;
    if (stage.at === "confirm") return;
    const to =
      stage.at !== "idle"
        ? "[data-next]"
        : pasting
          ? "textarea"
          : was.pasting
            ? "[data-paste]"
            : "[data-choose]";
    box.current?.querySelector<HTMLElement>(to)?.focus({ preventScroll: true });
    // a file may be dropped far down the page: what comes of it is said where it can be seen
    box.current?.scrollIntoView({ block: "nearest" });
  }, [stage.at, pasting]);

  // a box that only a drop or a paste held open goes with it, and hands the focus on as it folds
  const close = () => {
    setEmpty(false);
    if (standing) cv.clear();
    else onClose?.();
  };
  const cancel = () => {
    if (standing || pasting) cv.cancel();
    else onClose?.();
  };
  const submit = () => {
    if (cv.text.trim()) return cv.readText();
    setEmpty(true);
    box.current?.querySelector("textarea")?.focus();
  };

  const way = (name: Way, first: boolean) => {
    // the words are already being typed in: no way to where one is
    if (name === "paste" && pasting) return null;
    const [label, act] = {
      choose: [
        stage.at === "problem" && stage.problem === "unavailable"
          ? "Try again"
          : "Choose another file",
        onChoose,
      ],
      paste: ["Paste text instead", cv.paste],
      type: ["Type my skills", onType],
    }[name] as [string, () => void];
    return (
      <Button key={name} data-next={first || undefined} onClick={act}>
        {label}
      </Button>
    );
  };

  return (
    <div
      ref={box}
      className="cv-box needs-js"
      data-drag={dragging || undefined}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || stage.at === "confirm") return;
        if (stage.at === "reading") cancel();
        else if (pasting || stage.at === "problem") close();
        else onClose?.();
      }}
    >
      {stage.at === "reading" ? (
        <div className="cv-row">
          <p role="status" className="cv-reading">
            Reading your CV…
          </p>
          <Button data-next onClick={cancel}>
            Cancel
          </Button>
        </div>
      ) : (
        <>
          {stage.at === "problem" && (
            <div className="cv-problem">
              <p role="alert">{PROBLEMS[stage.problem]}</p>
              <div className="cv-ways">
                {WAYS[stage.problem]
                  // pasted words that gave nothing are still in the box below, to be changed
                  .filter((name) => !(pasting && name === "choose"))
                  .map((name, i) => way(name, i === 0))}
              </div>
            </div>
          )}
          {pasting ? (
            <form
              className="cv-paste"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <label htmlFor={id}>Paste the text of your CV</label>
              <textarea
                id={id}
                rows={6}
                value={cv.text}
                // nothing of it may be sent away: some browsers' spell checkers do
                spellCheck={false}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                aria-describedby={`${id}-privacy${empty ? ` ${id}-empty` : ""}`}
                onChange={(e) => {
                  setEmpty(false);
                  cv.edit(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    submit();
                  }
                }}
              />
              {empty && (
                <p id={`${id}-empty`} role="alert" className="cv-empty">
                  Paste the text of your CV into the box first.
                </p>
              )}
              <div className="cv-row">
                <Button type="submit" variant="solid">
                  Find my skills
                </Button>
                <p id={`${id}-privacy`} className="cv-privacy">
                  Your CV never leaves your browser.
                </p>
                <Button variant="quiet" className="cv-end" onClick={close}>
                  Close
                </Button>
              </div>
            </form>
          ) : (
            stage.at !== "problem" && (
              <div className="cv-row">
                <Button variant="solid" className="cv-choose" data-choose onClick={onChoose}>
                  Choose your CV (PDF)
                </Button>
                <p className="cv-drop">or drop it here</p>
                <p className="cv-privacy">Your CV never leaves your browser.</p>
                <div className="cv-others">
                  <button type="button" className="cv-link" data-paste onClick={cv.paste}>
                    Paste text instead
                  </button>
                  {onClose ? (
                    <button type="button" className="cv-link" onClick={onClose}>
                      Close
                    </button>
                  ) : (
                    <button type="button" className="cv-link" onClick={onType}>
                      Type my skills
                    </button>
                  )}
                </div>
              </div>
            )
          )}
        </>
      )}
    </div>
  );
}

const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");

/**
 * A file dropped anywhere on the page is the CV: left to itself the browser would leave the page to
 * show it. Returns true while one is dragged over the window.
 */
export function useFileDrop(take: (file: File) => void) {
  const [dragging, setDragging] = useState(false);
  const latest = useRef(take);
  useEffect(() => {
    latest.current = take;
  }, [take]);
  useEffect(() => {
    // entered and left come in pairs for every element passed over
    let depth = 0;
    const end = () => {
      depth = 0;
      setDragging(false);
    };
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      // no invitation where the drop will be refused
      setDragging(!modalOpen());
    };
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer!.dropEffect = modalOpen() ? "none" : "copy";
    };
    const leave = (e: DragEvent) => {
      if (hasFiles(e) && --depth <= 0) end();
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      end();
      if (modalOpen()) return;
      const file = pickFile(e.dataTransfer!.files);
      if (file) latest.current(file);
    };
    const events = { dragenter: enter, dragover: over, dragleave: leave, drop, dragend: end };
    for (const [name, handler] of Object.entries(events))
      window.addEventListener(name, handler as EventListener);
    return () => {
      for (const [name, handler] of Object.entries(events))
        window.removeEventListener(name, handler as EventListener);
    };
  }, []);
  return dragging;
}
