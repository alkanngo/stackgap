import DataLoader from "dataloader";
import { findSavedIds } from "@/server/saved";
import { findJobSkills, type JobSkill } from "@/server/jobs";
import { visitorFromHeader } from "@/server/visitor";

/** What the HTTP handler reads back after execution. */
export type ResponseState = { setCookie: string | null };

export type Context = {
  request: Request;
  state: ResponseState;
  /**
   * `id` is null until the visitor has saved something. Held in an object because Yoga copies the
   * context, and the loader must see a visitor created during the same request.
   */
  visitor: { id: string | null };
  loaders: {
    jobSkills: DataLoader<string, JobSkill[]>;
    saved: DataLoader<string, boolean>;
  };
};

export function createContext(request: Request, state: ResponseState): Context {
  const visitor = { id: visitorFromHeader(request.headers.get("cookie")) };
  return {
    request,
    state,
    visitor,
    loaders: {
      jobSkills: new DataLoader(async (ids) => {
        const byAd = await findJobSkills(ids);
        return ids.map((id) => byAd.get(id) ?? []);
      }),
      saved: new DataLoader(async (ids) => {
        const saved = await findSavedIds(visitor.id, ids);
        return ids.map((id) => saved.has(id));
      }),
    },
  };
}
