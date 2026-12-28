/** Read from the schema the server runs, so it cannot fall behind it. */
import { printSchema } from "graphql";
import { schema } from "@/graphql/schema";
import { Code, Disclosure, Sub } from "./layout";

function operations(type: ReturnType<typeof schema.getQueryType>) {
  return Object.values(type?.getFields() ?? {}).map((field) => ({
    name: field.name,
    description: field.description,
    signature: `${field.name}${
      field.args.length
        ? `(${field.args.map((a) => `${a.name}: ${String(a.type)}`).join(", ")})`
        : ""
    }: ${String(field.type)}`,
  }));
}

function Operations({
  title,
  type,
}: {
  title: string;
  type: ReturnType<typeof schema.getQueryType>;
}) {
  return (
    <Sub title={title}>
      <ul>
        {operations(type).map((op) => (
          <li key={op.name} className="border-b border-hairline py-2">
            <code className="text-sm wrap-break-word">{op.signature}</code>
            {op.description && (
              <p className="text-sm text-ink-2" data-number-source="API schema">
                {op.description}
              </p>
            )}
          </li>
        ))}
      </ul>
    </Sub>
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
