// The owner's session commands (plan "Commands and their prerequisites",
// "Close rules", "Settlement for owner-ended steps", "Slice A1",
// session-commands): open, a duplicate implement, step-ended and its
// refusals, and close and its rules. `status` is in session-status.test.ts.

// The owner's session commands (plan "Commands and their prerequisites",
// "Close rules", "Settlement for owner-ended steps", "Slice A1",
// session-commands): `session open`, its one batch and its refusals.
// `implement`, `step-ended` and `close` are in
// session-commands-implement-close.test.ts; `status` is in
// session-status.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { readFileSync } from "node:fs"
import { Approved, SessionOpened } from "../../src/domain/events.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { eventsOf, logBatch, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { head } from "./session-harness-constants.ts"
import {
  append,
  failureHold,
  open,
  refusedFor,
  tranche,
} from "./session-steps.ts"
import { claudeQuota } from "./session-commands-fixtures.ts"

const opensInOneBatch = (harness: Harness) =>
  Effect.gen(function* () {
    const opened = yield* open(harness)
    expect(harness.trace).toMatchObject([
      { kind: "publish" },
      logBatch("SessionOpened", "PolicyRecorded", "SnapshotKept", "Approved"),
    ])
    expect(opened.baseRevision).toBe(head)
    expect(opened.tranche).toBe(tranche)
    expect(opened.worktree).toEqual({
      path: harness.worktree.path,
      gitDir: harness.worktree.gitDir,
      commonDir: harness.worktree.commonDir,
    })
    expect(opened.taskPath.startsWith(harness.dir)).toBe(true)
    expect(sha256Of(readFileSync(opened.taskPath))).toBe(opened.taskSha256)
    const approved = Arr.filter(yield* eventsOf(harness), Schema.is(Approved))
    expect(approved).toEqual([
      new Approved({
        tranche,
        revision: head,
        permits: [],
        base: Option.none(),
      }),
    ])
  })

const openRefusals = (harness: Harness) =>
  Effect.gen(function* () {
    yield* append(harness, [failureHold])
    yield* refusedFor(harness, open(harness), ["HeldBy"])
  })

const openWithQuotaHold = (harness: Harness) =>
  Effect.gen(function* () {
    yield* append(harness, [claudeQuota])
    yield* open(harness)
    expect(
      Arr.filter(yield* eventsOf(harness), Schema.is(SessionOpened)).length,
    ).toBe(1)
  })

const openTwice = (harness: Harness) =>
  Effect.gen(function* () {
    yield* open(harness)
    yield* refusedFor(harness, open(harness), ["WrongState"])
  })

describe("session open", () => {
  it.effect(
    "appends SessionOpened and Approved at the worktree's HEAD in one batch",
    () => withHarness({}, opensInOneBatch),
  )
  it.effect("refuses with a non-quota hold and appends nothing", () =>
    withHarness({}, openRefusals),
  )
  it.effect("opens with a quota hold in place", () =>
    withHarness({}, openWithQuotaHold),
  )
  it.effect("refuses while a session is open", () => withHarness({}, openTwice))
  it.effect("refuses when the worktree check fails", () =>
    withHarness({ worktreePasses: false }, (harness) =>
      refusedFor(harness, open(harness), ["WorktreeCheckFailed"]),
    ),
  )
})
