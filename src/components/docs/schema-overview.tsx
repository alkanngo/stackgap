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

/** What goes in stays short of the line; what comes back sits past it. */
function Operations({
  title,
  type,
}: {
  title: string;
  type: ReturnType<typeof schema.getQueryType>;
}) {
  return (
    <div className="mb-6">
      <div className="split border-b border-ink">
        <h3 className="short-side pb-2 text-lg font-semibold">{title}</h3>
        <p aria-hidden="true" className="over-side self-end pb-2 text-sm text-ink-3">
          Returns
        </p>
      </div>
      <ul>
        {operations(type).map((op) => (
          <li key={op.name} className="split border-b border-hairline">
            <div className="short-side py-2">
              <code className="text-sm wrap-break-word">{op.takes}</code>
              {op.description && (
                <p className="text-sm text-ink-2" data-number-source="API schema">
                  {op.description}
                </p>
              )}
            </div>
            <p className="over-side py-2 max-md:border-l-[1.5px] max-md:border-ink">
              <span className="sr-only">returns </span>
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
