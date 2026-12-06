// Shared steps of the kept-snapshot tests: the refs kept under a session, their
// commits and points, a keeper that finds a ref already taken, and a
// repository nested in the worktree.
// Split from kept-snapshots.test.ts; its full header is in
// kept-snapshots-attempts.test.ts.
import { Array as Arr, Effect, Match, Schema, String } from "effect"
import { mkdirSync, writeFileSync } from "node:fs"
import {
  Finished,
  ReportRecorded,
  SnapshotKept,
  StepCostRecorded,
} from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { keptRefName } from "../../src/domain/kept-snapshots.ts"
import { type KeptPoint } from "../../src/domain/kept-points.ts"
import type { ClientScript } from "../fixtures/clients/fake-client.ts"
import { editing } from "./handoff-steps.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { type KeepRequest } from "../../src/program/snapshot-keeping.ts"
import { git } from "../runtime/git-repo.ts"
import { eventsOf } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"

/** The `SnapshotKept` events in the log, in order. */
export const keptOf = (harness: Harness) =>
  Effect.map(eventsOf(harness), Arr.filter(Schema.is(SnapshotKept)))

/**
 * The names of the refs under `prefix` in the harness's repository, in git's
 * order.
 */
export const refsUnder = (harness: Harness, prefix: string) =>
  Effect.map(
    git(harness.worktree.path, "for-each-ref", "--format=%(refname)", prefix),
    (text) => Arr.filter(String.split(text, "\n"), String.isNonEmpty),
  )

/** Every ref under `refs/tarlatan/`. */
export const allKeptRefs = (harness: Harness) =>
  refsUnder(harness, "refs/tarlatan/")

/** A ref's commit as `<tree> <parents>`. */
export const commitOf = (harness: Harness, ref: string) =>
  git(harness.worktree.path, "log", "-1", "--format=%T %P", ref)

/**
 * The last `count` events of the log, as the guards' names: `Finished`,
 * `ReportRecorded`, `StepCostRecorded`, or `other`.
 */
export const lastKinds = (events: ReadonlyArray<ProjectEvent>, count: number) =>
  Arr.map(Arr.takeRight(events, count), kindOf)

/** One event as the guards' name, `other` for any kind they do not name. */
const kindOf = (event: ProjectEvent) =>
  Schema.is(Finished)(event)
    ? "Finished"
    : Schema.is(ReportRecorded)(event)
      ? "ReportRecorded"
      : Schema.is(StepCostRecorded)(event)
        ? "StepCostRecorded"
        : "other"

/**
 * A point as a key: `open`, `start:<opId>`, `end:<opId>` or
 * `change:<opId>` (dogfood-22), to compare points in order.
 */
export const pointKey = (point: KeptPoint): string =>
  Match.valueTags(point, {
    KeptAtOpen: () => "open",
    KeptAtStart: (start) => `start:${start.opId}`,
    KeptAtEnd: (end) => `end:${end.opId}`,
    KeptAtChange: (change) => `change:${change.opId}`,
  })

/**
 * The context with the real keeper wrapped: the first time it is asked to
 * keep at a point `chosen` accepts, the ref that point names is created
 * first, pointing at the base, so the keeper's own `update-ref` finds it.
 */
export const withRefTaken = (
  harness: Harness,
  chosen: (point: KeptPoint) => boolean,
): SessionContext => {
  let taken = false
  const occupy = (request: KeepRequest) =>
    Effect.gen(function* () {
      if (taken || !chosen(request.point)) return
      taken = true
      const ref = yield* Effect.fromOption(
        keptRefName(request.sessionId, request.point),
      )
      yield* git(harness.worktree.path, "update-ref", ref, harness.base)
    })
  return {
    ...harness.context,
    capabilities: {
      ...harness.context.capabilities,
      keeper: (identity) => {
        const real = harness.context.capabilities.keeper(identity)
        return {
          takeAndKeep: (request) =>
            Effect.andThen(
              Effect.orDie(occupy(request)),
              real.takeAndKeep(request),
            ),
          keep: (tree, request) =>
            Effect.andThen(
              Effect.orDie(occupy(request)),
              real.keep(tree, request),
            ),
          removeSessionRefs: real.removeSessionRefs,
        }
      },
    },
  }
}

/** A ref that exists nowhere, for a dangling symbolic ref to name. */
export const nowhere = "refs/heads/nowhere"

/**
 * A Claude run that leaves a directory holding a `.git` in the worktree, which
 * the snapshot refuses.
 */
export const leavesNestedRepository: ClientScript = {
  ...editing("Hello, world.\n", "Wrote the greeting."),
  alongside: (launch) => {
    writeFileSync(`${launch.cwd}/greeting.txt`, "Hello, world.\n")
    mkdirSync(`${launch.cwd}/nested`)
    mkdirSync(`${launch.cwd}/nested/.git`)
    writeFileSync(`${launch.cwd}/nested/file.txt`, "inside\n")
  },
}
