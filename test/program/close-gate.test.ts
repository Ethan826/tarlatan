// `close --finished` and the gate through Program (dogfood-23 owner rulings
// 7 and 20): after a passing review that is no gate review, the close is
// refused with `GateReviewOwed` naming Codex from the log alone, before the
// settle step (whose ledger would fail the test), the HEAD read and the
// snapshot (no git command runs); `--without-gate --note` with a gate
// standing is refused with `NoGateOwed`; with none it closes, the batch
// holding `GateWaived` with the note before `SessionClosed` with the same
// note, both in one append (correction finding F3); and the waiver still
// needs `--attest`. A waiver note that is no
// `ChangeNote` stops the close before the settle step, HEAD and the
// snapshot (correction 2, finding F4).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import {
  GateWaived,
  ReviewChecked,
  SessionClosed,
} from "../../src/domain/events.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import { closeFinished } from "../../src/program/handoff.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { WaiverNoteInvalid } from "../../src/program/session-errors.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import { afterClean, afterImplement } from "./handoff-steps.ts"
import { claudeWhole, closedWithoutGate, reviewedWith } from "./gate-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { failsWith, refusedFor } from "./session-steps.ts"

/** The waiver's note in these tests. */
const waiverNote = "Codex is out of quota until Monday"

/** The harness's context with a ledger whose settle step dies if run. */
const settleForbidden = (harness: Harness): SessionContext => ({
  ...harness.context,
  capabilities: {
    ...harness.context.capabilities,
    ledger: {
      ...harness.context.capabilities.ledger,
      transact: () => Effect.die("the settle step ran"),
    },
  },
})

/** A session whose last review is a passing Claude review: no gate. */
const claudePassed = (harness: Harness) =>
  Effect.andThen(
    afterImplement(harness),
    reviewedWith(harness, claudeWhole, claudeReviewClean),
  )

const gateOwedFromLog = (harness: Harness) =>
  Effect.gen(function* () {
    yield* claudePassed(harness)
    const gitCalls = harness.gitCalls.length
    const close = closeFinished(settleForbidden(harness), {
      note: "done",
      attest: true,
    })
    yield* refusedFor(harness, close, ["GateReviewOwed"])
    expect(harness.gitCalls.length).toBe(gitCalls)
  })

const noGateOwed = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    yield* refusedFor(harness, closedWithoutGate(harness, waiverNote), [
      "NoGateOwed",
    ])
  })

/** Whether a traced item is the waiver or the close. */
const isWaiverOrClose = Schema.is(Schema.Union([GateWaived, SessionClosed]))

/**
 * The waiver and close events of each log append that held either
 * (correction finding F3): one append holding both, in order, shows the
 * waiver cannot be committed without the close.
 */
const closingAppends = (harness: Harness) =>
  harness.trace
    .filter((entry) => entry.kind === "log")
    .map((entry) => entry.items.filter(isWaiverOrClose))
    .filter((items) => items.length > 0)

const waivedClose = (harness: Harness) =>
  Effect.gen(function* () {
    yield* claudePassed(harness)
    const closed = yield* closedWithoutGate(harness, waiverNote)
    expect(closed.how).toBe(CloseKinds.Finished)
    expect(closed.note).toBe(waiverNote)
    const events = yield* eventsOf(harness)
    const tail = Arr.filter(
      events,
      Schema.is(Schema.Union([ReviewChecked, GateWaived, SessionClosed])),
    )
    expect(Arr.takeRight(tail, 3)).toMatchObject([
      { _tag: "ReviewChecked" },
      { _tag: "GateWaived", note: waiverNote },
      { _tag: "SessionClosed", note: waiverNote },
    ])
    expect(closingAppends(harness)).toMatchObject([
      [
        { _tag: "GateWaived", note: waiverNote },
        { _tag: "SessionClosed", note: waiverNote },
      ],
    ])
  })

const waiverNeedsAttest = (harness: Harness) =>
  Effect.gen(function* () {
    yield* claudePassed(harness)
    const unattested = closeFinished(harness.context, {
      note: waiverNote,
      attest: false,
      withoutGate: true,
    })
    yield* refusedFor(harness, unattested, ["NotAttested"])
  })

/** Waiver notes that are no `ChangeNote`, which only Program's callers pass. */
const invalidNotes = ["", " ", "two\nlines", "x".repeat(501)]

/**
 * Each invalid waiver note stops the close with `WaiverNoteInvalid` before
 * the settle step (whose ledger would die), the HEAD read and the snapshot
 * (no git command runs), with nothing appended (correction 2, finding F4).
 */
const invalidWaiverNote = (harness: Harness) =>
  Effect.gen(function* () {
    yield* claudePassed(harness)
    const gitCalls = harness.gitCalls.length
    const events = yield* eventsOf(harness)
    yield* Effect.forEach(invalidNotes, (note) =>
      Effect.map(
        Effect.exit(
          closeFinished(settleForbidden(harness), {
            note,
            attest: true,
            withoutGate: true,
          }),
        ),
        (exit) => {
          failsWith(exit, Schema.is(WaiverNoteInvalid))
        },
      ),
    )
    expect(harness.gitCalls.length).toBe(gitCalls)
    expect(yield* eventsOf(harness)).toEqual(events)
  })

describe("close --finished and the gate through Program", () => {
  it.effect(
    "refuses an invalid waiver note before the settle step, HEAD and the " +
      "snapshot",
    () => withHarness({ repository: true }, invalidWaiverNote),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses GateReviewOwed from the log alone, before the settle step, " +
      "HEAD and the snapshot",
    () => withHarness({ repository: true }, gateOwedFromLog),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses --without-gate with NoGateOwed while a gate stands",
    () => withHarness({ repository: true }, noGateOwed),
    repositoryHarnessMillis,
  )
  it.effect(
    "closes --without-gate with GateWaived before SessionClosed, one note",
    () => withHarness({ repository: true }, waivedClose),
    repositoryHarnessMillis,
  )
  it.effect(
    "still needs --attest under --without-gate",
    () => withHarness({ repository: true }, waiverNeedsAttest),
    repositoryHarnessMillis,
  )
})
