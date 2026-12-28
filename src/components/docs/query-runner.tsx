"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/button";
import { SegmentedFilter } from "@/components/filters";
import { EXAMPLES } from "./examples";
import { describeReply, runQuery } from "./run-query";

export function QueryRunner() {
  const [example, setExample] = useState(EXAMPLES[0]!.id);
  const [query, setQuery] = useState(EXAMPLES[0]!.query);
  const run = useMutation({ mutationFn: (text: string) => runQuery(text) });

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
        : "Run the query to see the reply.";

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
        <p role="status" className="text-sm font-medium" data-number-source="the reply">
          {status}
        </p>
        {!run.data && (
          // Holds the reply's place, so that the column is not bare before the first run.
          <div
            aria-hidden="true"
            className="min-h-40 flex-1 rounded-control border border-dashed border-edge max-md:hidden"
          />
        )}
        {run.data && (
          <pre
            tabIndex={0}
            role="region"
            aria-label="Reply"
            className="max-h-96 overflow-auto rounded-control border border-hairline bg-raised p-3 font-mono text-xs"
          >
            <code>{run.data.body}</code>
          </pre>
        )}
      </div>
    </div>
  );
}
