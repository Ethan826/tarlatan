// A moved HEAD in the session commands (owner ruling of 2026-11-23,
// dogfood-3a). A worktree judged unready keeps the HEAD it read, so a
// launch is refused for both and `status` shows both (owner finding F2).
// `reject` and `session close --abandoned` still run, and `status` reports
// the moved HEAD as a finding and writes nothing.
// Split from head-moved.test.ts; its full header is in head-moved.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { CloseKinds } from "../../src/domain/session.ts"
import { HeadMoved } from "../../src/features/command-rules.ts"
import { implement } from "../../src/program/implement.ts"
import { WorktreeUnready } from "../../src/program/session-git.ts"
import { closeSession } from "../../src/program/session.ts"
import { status } from "../../src/program/status.ts"
import { afterClean, rejected } from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"
import { moved, stopOf, movedHeadOf } from "./head-moved-fixtures.ts"

/**
 * The worktree judged unready for its attribute sources, with the moved HEAD it
 * read.
 */
const unreadyOnMoved = new WorktreeUnready({
  reason: "attribute sources refused",
  head: Option.some(moved),
})

/**
 * `harness`'s context and status context with a worktree check that fails with
 * {@link unreadyOnMoved}.
 */
const unreadyContexts = (harness: Harness) => {
  const checkWorktree = () => Effect.fail(unreadyOnMoved)
  return {
    context: {
      ...harness.context,
      capabilities: { ...harness.context.capabilities, checkWorktree },
    },
    statusContext: {
      ...harness.status,
      capabilities: { ...harness.status.capabilities, checkWorktree },
    },
  }
}

const launchRefusedForBoth = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const { context } = unreadyContexts(harness)
    expect(yield* stopOf(implement(context, { waive: false }))).toMatchObject({
      _tag: "CommandRefused",
      reasons: [
        { _tag: "WorktreeCheckFailed" },
        { _tag: "HeadMoved", base: harness.base, head: moved },
      ],
    })
    expect(harness.client.launches.length).toBe(0)
  })

const statusShowsBoth = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const events = yield* eventsOf(harness)
    const report = yield* status(unreadyContexts(harness).statusContext)
    expect(report.worktree).toEqual({
      passed: false,
      detail: "attribute sources refused",
    })
    expect(report.headMoved).toEqual(
      Option.some(new HeadMoved({ base: harness.base, head: moved })),
    )
    expect(yield* eventsOf(harness)).toEqual(events)
  })

const exitsStillRun = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    yield* movedHeadOf(harness)
    yield* rejected(harness)
    yield* closeSession(harness.context, {
      how: CloseKinds.Abandoned,
      note: "",
    })
  })

const statusShowsFinding = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const events = yield* eventsOf(harness)
    const statusContext = {
      ...harness.status,
      capabilities: {
        ...harness.status.capabilities,
        checkWorktree: () => Effect.succeed(moved),
      },
    }
    const report = yield* status(statusContext)
    expect(report.headMoved).toEqual(
      Option.some(new HeadMoved({ base: harness.base, head: moved })),
    )
    expect(harness.trace).toEqual([])
    expect(yield* eventsOf(harness)).toEqual(events)
  })

const statusOnBase = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    expect((yield* status(harness.status)).headMoved).toEqual(Option.none())
  })

describe("a moved HEAD", () => {
  it.effect(
    "refuses a launch beside an unready worktree, with both reasons",
    () => withHarness({}, launchRefusedForBoth),
  )
  it.effect("is a status finding beside an unready worktree", () =>
    withHarness({}, statusShowsBoth),
  )
  it.effect(
    "does not refuse reject or close --abandoned",
    () => withHarness({ repository: true }, exitsStillRun),
    repositoryHarnessMillis,
  )
  it.effect("is a status finding, and status writes nothing", () =>
    withHarness({}, statusShowsFinding),
  )
  it.effect("is no status finding while HEAD is the base", () =>
    withHarness({}, statusOnBase),
  )
})
