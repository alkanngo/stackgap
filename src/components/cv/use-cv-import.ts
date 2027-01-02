"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { readCvFile, readCvText, type CvProblem, type CvResult, type FoundSkill } from "@/lib/cv";

/** Where an import stands. What was read is here and nowhere else: never stored, never sent. */
export type CvStage =
  | { at: "idle" }
  | { at: "reading" }
  | { at: "problem"; problem: CvProblem }
  | { at: "confirm"; found: FoundSkill[]; pagesRead?: number; pages?: number };

const isPdf = (file: File) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);

/** Of several files the first PDF; with none, the first, so that the reader says what it is. */
export const pickFile = (files: ArrayLike<File>): File | undefined => {
  const all = Array.from(files);
  return all.find(isPdf) ?? all[0];
};

/**
 * The flow from a CV to the skills to confirm: idle, reading, then confirm or a problem. The file
 * is handed to the reader and let go; its name is never kept.
 */
export function useCvImport() {
  const [stage, setStage] = useState<CvStage>({ at: "idle" });
  /** The textarea is open; its words are kept while it is, and dropped with it. */
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState("");
  const running = useRef<AbortController | null>(null);

  const abort = () => {
    running.current?.abort();
    running.current = null;
  };
  useEffect(() => abort, []);

  const run = useCallback(async (read: (signal: AbortSignal) => Promise<CvResult>) => {
    abort();
    const own = new AbortController();
    running.current = own;
    setStage({ at: "reading" });
    let result: CvResult;
    try {
      result = await read(own.signal);
    } catch {
      // cancelled, or the reader itself threw: nothing of the error is logged, it may quote the CV
      if (own.signal.aborted) return;
      result = { ok: false, problem: "broken" };
    }
    if (own.signal.aborted) return;
    running.current = null;
    setStage(
      result.ok
        ? { at: "confirm", found: result.skills, pagesRead: result.pagesRead, pages: result.pages }
        : { at: "problem", problem: result.problem },
    );
  }, []);

  const readFile = useCallback(
    (file: File) => {
      setPasting(false);
      setText("");
      void run((signal) => readCvFile(file, signal));
    },
    [run],
  );
  const readText = useCallback(() => void run(() => readCvText(text)), [run, text]);

  /** Back to the start: a read under way is dropped, and so is whatever was read or pasted. */
  const clear = useCallback(() => {
    abort();
    setStage({ at: "idle" });
    setPasting(false);
    setText("");
  }, []);
  /** Cancel while reading: the pasted words stay, to be changed or sent again. */
  const cancel = useCallback(() => {
    abort();
    setStage({ at: "idle" });
  }, []);

  const paste = useCallback(() => {
    setStage({ at: "idle" });
    setPasting(true);
  }, []);
  const edit = useCallback((value: string) => setText(value), []);

  return { stage, pasting, text, readFile, readText, clear, cancel, paste, edit };
}

export type CvImport = ReturnType<typeof useCvImport>;
