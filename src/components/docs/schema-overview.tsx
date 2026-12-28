/** Read from the schema the server runs, so it cannot fall behind it. */
import { printSchema } from "graphql";
import { Fragment } from "react";
import { schema } from "@/graphql/schema";
import { Code, Disclosure } from "./layout";

function operations(type: ReturnType<typeof schema.getQueryType>) {
  return Object.values(type?.getFields() ?? {}).map((field) => ({
    name: field.name,
    description: field.description,
    takes: `${field.name}${
      field.args.length
        ? `(${field.args.map((a) => `${a.name}: ${String(a.type)}`).join(", ")})`
        : ""
    }`,
    gives: String(field.type),
  }));
}

/** Each call with what it takes, and beside it what comes back. */
function Operations({
  title,
  type,
}: {
  title: string;
  type: ReturnType<typeof schema.getQueryType>;
}) {
  const columns = "md:grid md:grid-cols-[minmax(0,1fr)_16rem] md:gap-x-8";
  return (
    <div className="mb-6">
      <div className={`border-b border-ink ${columns}`}>
        <h3 className="pb-2 text-lg font-semibold">{title}</h3>
        <p aria-hidden="true" className="self-end pb-2 text-sm text-ink-3 max-md:hidden">
          Returns
        </p>
      </div>
      <ul>
        {operations(type).map((op) => (
          <li key={op.name} className={`border-b border-hairline py-2 ${columns}`}>
            <div className="min-w-0">
              <code className="text-sm wrap-break-word">{op.takes}</code>
              {op.description && (
                <p className="text-sm text-ink-2" data-number-source="API schema">
                  {op.description}
                </p>
              )}
            </div>
            <p className="min-w-0 text-ink-2">
              <span className="sr-only">returns </span>
              <span aria-hidden="true" className="text-sm text-ink-3 md:hidden">
                Returns{" "}
              </span>
              <code className="text-sm wrap-break-word">
                {/* A long type name breaks between its words, not inside one. */}
                {op.gives.split(/(?<=[a-z])(?=[A-Z])/).map((word, i) => (
                  <Fragment key={i}>
                    {i > 0 && <wbr />}
                    {word}
                  </Fragment>
                ))}
              </code>
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SchemaOverview() {
  return (
    <>
      <Operations title="Queries" type={schema.getQueryType()} />
      <Operations title="Mutations" type={schema.getMutationType()} />
      <Disclosure summary="The whole schema">
        <Code label="GraphQL schema">{printSchema(schema)}</Code>
      </Disclosure>
    </>
  );
}
