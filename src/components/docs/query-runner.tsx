"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/button";
import { SegmentedFilter } from "@/components/filters";
import { EXAMPLES } from "./examples";
import { describeReply, runQuery } from "./run-query";
import { formatInstant } from "./values";

/** `first` is the default example's reply, as the server got it while rendering the page. */
export function QueryRunner({ first }: { first: { body: string; at: string } }) {
  const [example, setExample] = useState(EXAMPLES[0]!.id);
  const [query, setQuery] = useState(EXAMPLES[0]!.query);
  // The reply on show, and the query it answers.
  const [answer, setAnswer] = useState({ ...first, query: EXAMPLES[0]!.query });
  const run = useMutation({
    mutationFn: (text: string) => runQuery(text),
    onSuccess: ({ body }, text) => setAnswer({ body, query: text, at: new Date().toISOString() }),
  });

  const choose = (id: string) => {
    setExample(id);
    setQuery(EXAMPLES.find((e) => e.id === id)!.query);
    run.reset();
  };

  const status = run.isPending
    ? "Running…"
    : run.isError
      ? "The request did not reach the server. Check your connection and run it again."
      : run.data
        ? describeReply(run.data)
        : "";

  return (
    <div className="md:grid md:grid-cols-2 md:gap-x-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run.mutate(query);
        }}
        className="min-w-0 space-y-3"
      >
        <SegmentedFilter
          legend="Example"
          name="example"
          value={example}
          onChange={choose}
          options={EXAMPLES.map((e) => ({ value: e.id, label: e.label }))}
        />
        <label className="block text-sm font-semibold" htmlFor="query">
          Query (editable)
        </label>
        <textarea
          id="query"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              run.mutate(query);
            }
          }}
          rows={12}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          className="block w-full resize-y rounded-control border border-edge bg-raised p-3 font-mono text-base md:text-sm"
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="solid" disabled={run.isPending || query.trim() === ""}>
            Run query
          </Button>
          <Button variant="quiet" onClick={() => choose(example)}>
            Reset
          </Button>
        </div>
      </form>
      <div className="mt-4 flex min-w-0 flex-col gap-3 md:mt-0">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <p className="text-sm font-semibold">
            {answer.query === query ? "Reply" : "Reply to the previous query"}
            <span className="font-normal text-ink-3">
              , <time dateTime={answer.at}>{formatInstant(answer.at)}</time>
            </span>
          </p>
          <p role="status" className="text-sm font-medium" data-number-source="the reply">
            {status}
          </p>
        </div>
        <pre
          tabIndex={0}
          role="region"
          aria-label="Reply"
          data-number-source="the API's reply to the query"
          className="max-h-96 overflow-auto rounded-control border border-hairline bg-raised p-3 font-mono text-xs leading-[1.25] md:max-h-none md:min-h-40 md:flex-1 md:basis-0"
        >
          <code>{answer.body}</code>
        </pre>
      </div>
    </div>
  );
}
