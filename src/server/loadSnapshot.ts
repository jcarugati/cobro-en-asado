import "server-only";
import { readFile } from "node:fs/promises";
import { unstable_cache } from "next/cache";
import { Effect } from "effect";
import { FetchHttpClient } from "effect/http";
import { IndecError } from "./indec.ts";
import { getSnapshot } from "./snapshot.ts";
import type { Snapshot } from "../domain/snapshot.ts";

// End-to-end runs have no INDEC key, so they name a snapshot file to serve instead (the committed fixture).
const fixture = process.env.SNAPSHOT_FIXTURE;

// shortcut: unstable_cache serves stale data on refresh failure, so page regeneration succeeds and retries about a day later; revisit if faster recovery matters.
export const loadSnapshot = unstable_cache(
  async (): Promise<Snapshot> => {
    if (fixture) return JSON.parse(await readFile(fixture, "utf8"));
    try {
      return await Effect.runPromise(getSnapshot.pipe(Effect.provide(FetchHttpClient.layer)));
    } catch (error) {
      throw new Error(error instanceof IndecError ? error.message : "Unexpected snapshot 0");
    }
  },
  ["snapshot", process.env.VERCEL_GIT_COMMIT_SHA ?? "local", fixture ?? "indec"],
  { revalidate: 86_400 },
);
