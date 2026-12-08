// Dogfood-28 ruling 4 (inventory #7 and #1): `next`'s `session close
// --finished` line judges the first check with no HEAD, as handoff.ts does,
// and only when that passes reads HEAD as the command does (close's reader
// through status's `readSessionHead`), then judges again with it; each
// verdict equals the command run (next-order-fixtures.ts). `WrongState`,
// `CheckRequired` and `GateReviewOwed` each alone with HEAD moved and the
// reader never called; awaiting close with status's HEAD stale and moved
// but the reader's at the base, allowed with exactly one read; the
// reader's HEAD moved behind a worktree check that failed or was skipped,
// `HeadMoved`; a read that fails, its tag; with no reader (git's home
// unusable), no read and the line judged with no HEAD. Counterexamples:
// `next` reading early and discarding; status's HEAD used; a read on a
// refused line.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import { NextAllowed, type NextSummary } from "../../src/domain/next.ts"
import {
  CloseKinds,
  type SessionCommand,
  SessionClose,
} from "../../src/domain/session.ts"
import { HeadMoved } from "../../src/features/command-rules.ts"
import { WorktreeUnready } from "../../src/program/session-git.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import { status as statusOf } from "../../src/program/status.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { checkPassed, editLogged, withChecks } from "./check-gate-steps.ts"
import { claudeWhole, reviewedWith } from "./gate-steps.ts"
import { movedHeadOf } from "./head-moved-fixtures.ts"
import {
  afterClean,
  afterImplement,
  finished,
  reviewed,
} from "./handoff-steps.ts"
import { agreesByTag, allowed, lineOf, refused } from "./next-order-fixtures.ts"
import {
  countedHeadReads,
  gitFailed,
  gitUndecodable,
  readingHeadWith,
  statusChecking,
} from "./next-order-harness.ts"
import { movedHead, summaryOver } from "./next-verdicts-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** Whether a command is `close --finished`. */
const isFinishedClose = (command: SessionCommand) =>
  Schema.is(SessionClose)(command) && command.how === CloseKinds.Finished

/** The verdict of the `close --finished` line of `summary`. */
const closeVerdict = (summary: NextSummary) =>
  Option.map(lineOf(summary, isFinishedClose), (line) => line.verdict)

/**
 * `next`'s close line over `status`, its HEAD reads counted, against
 * `close --finished --attest` over `harness`. Returns the verdict compared
 * and how many times `next` read HEAD.
 */
const closeAgrees = (harness: Harness, status: StatusContext) =>
  Effect.gen(function* () {
    const counted = countedHeadReads(status)
    const judged = yield* agreesByTag(
      harness,
      counted.status,
      isFinishedClose,
      () => finished(harness),
    )
    return { judged, reads: counted.calls.count }
  })

/** Refused for exactly `names`, with HEAD never read. */
const unread = (...names: ReadonlyArray<string>) => ({
  judged: refused(...names),
  reads: 0,
})

/** A check that judged the worktree unready, and one status skipped. */
const unreadyReasons = [
  "not locked",
  "a layout is refused; worktree check skipped",
]

/** Each failure of a HEAD read with the tag the line shows for it. */
const readFailures = [
  { failure: gitFailed, tag: "GitCommandFailed" },
  { failure: gitUndecodable, tag: "GitOutputUndecodable" },
]

const wrongState = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* movedHeadOf(harness)
    expect(yield* closeAgrees(harness, harness.status)).toEqual(
      unread("WrongState"),
    )
  })

const checkRequired = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    yield* checkPassed(harness)
    yield* reviewed(harness, codexReviewClean)
    yield* editLogged(harness, "owner.txt", "By hand.\n")
    yield* movedHeadOf(harness)
    expect(yield* closeAgrees(harness, harness.status)).toEqual(
      unread("CheckRequired"),
    )
  })

const gateOwed = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* reviewedWith(harness, claudeWhole, claudeReviewClean)
    yield* movedHeadOf(harness)
    expect(yield* closeAgrees(harness, harness.status)).toEqual(
      unread("GateReviewOwed"),
    )
  })

const staleStatusHead = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    const status = statusChecking(harness.status, () =>
      Effect.succeed(movedHead),
    )
    expect((yield* statusOf(status)).headMoved).toEqual(
      Option.some(new HeadMoved({ base: harness.base, head: movedHead })),
    )
    expect(yield* closeAgrees(harness, status)).toEqual({
      judged: allowed,
      reads: 1,
    })
  })

const movedBehindCheck = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    yield* movedHeadOf(harness)
    for (const reason of unreadyReasons) {
      const status = statusChecking(harness.status, () =>
        Effect.fail(new WorktreeUnready({ reason })),
      )
      expect(yield* closeAgrees(harness, status)).toEqual({
        judged: refused("HeadMoved"),
        reads: 1,
      })
    }
  })

const readFails = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    for (const { failure, tag } of readFailures) {
      const failing = readingHeadWith(harness, () => Effect.fail(failure))
      expect(yield* closeAgrees(failing, failing.status)).toEqual({
        judged: refused(tag),
        reads: 1,
      })
    }
  })

const noReader = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    yield* movedHeadOf(harness)
    const status: StatusContext = {
      ...harness.status,
      capabilities: {
        ...harness.status.capabilities,
        readSessionHead: Option.none(),
      },
    }
    const calls = harness.gitCalls.length
    const summary = yield* summaryOver(harness, status)
    expect(closeVerdict(summary)).toEqual(Option.some(new NextAllowed()))
    expect(harness.gitCalls).toHaveLength(calls)
  })

describe("next reads close's HEAD as the command does (ruling 4)", () => {
  it.effect(
    "WrongState alone with HEAD moved, never read",
    () => withHarness({ repository: true }, wrongState),
    repositoryHarnessMillis,
  )
  it.effect(
    "CheckRequired alone with HEAD moved, never read",
    () => withHarness({ repository: true }, checkRequired),
    repositoryHarnessMillis,
  )
  it.effect(
    "GateReviewOwed alone with HEAD moved, never read",
    () => withHarness({ repository: true }, gateOwed),
    repositoryHarnessMillis,
  )
  it.effect(
    "allowed with one read where status's HEAD is stale",
    () => withHarness({ repository: true }, staleStatusHead),
    repositoryHarnessMillis,
  )
  it.effect(
    "HeadMoved behind a failed or skipped worktree check",
    () => withHarness({ repository: true }, movedBehindCheck),
    repositoryHarnessMillis,
  )
  it.effect(
    "a read that fails shows its tag",
    () => withHarness({ repository: true }, readFails),
    repositoryHarnessMillis,
  )
  it.effect(
    "no reader: no read, judged with no HEAD",
    () => withHarness({ repository: true }, noReader),
    repositoryHarnessMillis,
  )
})
