/**
 * Static limits checked before execution. The result depends on the document only, never on
 * variables, so that validation can be cached: a variable `first` counts as the largest page.
 */
import {
  getNamedType,
  getNullableType,
  GraphQLError,
  isInterfaceType,
  isListType,
  isObjectType,
  Kind,
  type FieldNode,
  type GraphQLNamedType,
  type SelectionSetNode,
  type ValidationContext,
  type ValidationRule,
} from "graphql";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from "@/server/jobs";

export const MAX_DEPTH = 8;
export const MAX_COST = 6000;
export const MAX_ALIASES = 15;
export const MAX_TOKENS = 1000;
export const MAX_BODY_BYTES = 32 * 1024;

/** Assumed length of a list whose size the query does not choose. */
const LIST_SIZE = 10;
/** Fields that cost a database round trip or more each time they are asked for. */
const WEIGHTS: Record<string, number> = {
  "Query.stats": 50,
  "Query.skills": 50,
  "Query.jobs": 100,
  "Query.job": 10,
  "Query.savedJobs": 50,
  "Query.trends": 100,
  "Query.hiringTrends": 100,
  "Query.report": 20,
  "Mutation.saveJob": 50,
  "Mutation.unsaveJob": 50,
  "Mutation.createReport": 1000,
};

type Measure = { cost: number; depth: number };

function pageSize(field: FieldNode): number {
  const first = field.arguments?.find((a) => a.name.value === "first")?.value;
  if (!first) return DEFAULT_PAGE_SIZE;
  if (first.kind !== Kind.INT) return MAX_PAGE_SIZE;
  return Math.min(Math.max(Number(first.value), 1), MAX_PAGE_SIZE);
}

function measurer(context: ValidationContext) {
  // Each fragment is measured once per page size, so nested spreads cannot blow up.
  const memo = new Map<string, Measure>();
  const active = new Set<string>();

  function measure(set: SelectionSetNode, type: GraphQLNamedType, page: number): Measure {
    let cost = 0;
    let depth = 0;
    const add = (m: Measure) => {
      cost += m.cost;
      depth = Math.max(depth, m.depth);
    };
    for (const node of set.selections) {
      if (node.kind === Kind.FIELD) {
        // Introspection is bounded by the token, alias and graphql's own introspection rules.
        if (node.name.value.startsWith("__")) continue;
        if (!isObjectType(type) && !isInterfaceType(type)) continue;
        const field = type.getFields()[node.name.value];
        if (!field) continue;
        const key = `${type.name}.${field.name}`;
        const childPage = key === "Query.jobs" ? pageSize(node) : page;
        const child = node.selectionSet
          ? measure(node.selectionSet, getNamedType(field.type), childPage)
          : { cost: 0, depth: 0 };
        let size = 1;
        if (isListType(getNullableType(field.type))) {
          if (key === "JobConnection.edges") size = page;
          else if (key === "Query.savedJobs") size = MAX_PAGE_SIZE;
          else size = LIST_SIZE;
        }
        add({ cost: (WEIGHTS[key] ?? 1) + size * child.cost, depth: 1 + child.depth });
      } else if (node.kind === Kind.INLINE_FRAGMENT) {
        const on = node.typeCondition
          ? context.getSchema().getType(node.typeCondition.name.value)
          : type;
        if (on) add(measure(node.selectionSet, on, page));
      } else {
        const name = node.name.value;
        const fragment = context.getFragment(name);
        const on = fragment && context.getSchema().getType(fragment.typeCondition.name.value);
        // Cycles are reported by graphql's own rule.
        if (!fragment || !on || active.has(name)) continue;
        const key = `${name}:${page}`;
        let result = memo.get(key);
        if (!result) {
          active.add(name);
          result = measure(fragment.selectionSet, on, page);
          active.delete(name);
          memo.set(key, result);
        }
        add(result);
      }
    }
    return { cost, depth };
  }
  return measure;
}

export const limitsRule: ValidationRule = (context) => {
  const measure = measurer(context);
  let aliases = 0;
  return {
    Field(node) {
      if (node.alias) aliases += 1;
    },
    Document: {
      leave(document) {
        const fail = (message: string, code: string) =>
          context.reportError(new GraphQLError(message, { extensions: { code } }));
        if (aliases > MAX_ALIASES) {
          fail(`At most ${MAX_ALIASES} aliases.`, "ALIAS_LIMIT");
        }
        for (const definition of document.definitions) {
          if (definition.kind !== Kind.OPERATION_DEFINITION) continue;
          const schema = context.getSchema();
          const root = schema.getRootType(definition.operation);
          if (!root) continue;
          const { cost, depth } = measure(definition.selectionSet, root, DEFAULT_PAGE_SIZE);
          if (depth > MAX_DEPTH) {
            fail(`Query depth ${depth} is over the limit of ${MAX_DEPTH}.`, "DEPTH_LIMIT");
          }
          if (cost > MAX_COST) {
            fail(`Query cost ${cost} is over the limit of ${MAX_COST}.`, "COST_LIMIT");
          }
        }
      },
    },
  };
};
