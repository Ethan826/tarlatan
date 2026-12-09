// F4 of review mxg5wfhv-semdxg, dogfood-32 ruling 4: `status` judges a
// stopped review's handoff from one read. The incomplete review it shows
// and the digests its integrity lists (and `next`'s predicates) judge by
// come from the same `StoppedHandoff`: the handoff's path is judged by
// that read's digest, or its failure, and never read again through the
// digests passed in; every other path still goes to them. So one report
// cannot show the recovery beside `handoffIntact: false`.
// Counterexample: a second read of the handoff for the integrity check.
//
// New behavior, no base stub: the exports are new, so each case fails at
// its import at the base.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Result } from "effect"
import { TextEncoder } from "node:util"
import { Roles } from "../../src/domain/roles.ts"
import { Sha256 } from "../../src/domain/session.ts"
import { BackUpToOpen } from "../../src/domain/session-commands.ts"
import { ReportRecorded } from "../../src/domain/session-events.ts"
import { sessionReviewRecovery } from "../../src/format/incomplete-notice.ts"
import {
  fileIntact,
  type RecordedDigests,
} from "../../src/program/recorded-files.ts"
import {
  incompleteReviewFrom,
  type StoppedHandoff,
  withStoppedHandoff,
} from "../../src/program/status-incomplete-review.ts"
import { StateFileFailed } from "../../src/runtime/state-file-failure.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { reported } from "../features/session-fixtures.ts"

/** A stopped review's final message: the marker, then an empty block. */
const message =
  "I could not run the tests.\n\n" +
  "Review incomplete: the module cache was read-only\n" +
  "```json\n[]\n```\n"

const recordedBytes = new TextEncoder().encode(message)

const changedBytes = new TextEncoder().encode(`${message}\nEdited after.\n`)

const base = reported(2, Roles.Reviewer)

/** The review's report, its handoff recorded at `recordedBytes`' digest. */
const report = new ReportRecorded({
  sessionId: base.sessionId,
  opId: base.opId,
  role: base.role,
  rawPath: base.rawPath,
  rawSha256: base.rawSha256,
  handoffPath: base.handoffPath,
  handoffSha256: Sha256.make(sha256Of(recordedBytes)),
})

const target = new BackUpToOpen()

/** The stopped review with its handoff read once as `read`. */
const stoppedWith = (
  read: Result.Result<Uint8Array, StateFileFailed>,
): StoppedHandoff => ({ at: { opId: report.opId, target }, report, read })

/** A digest no file here has. */
const otherDigest = "0".repeat(64)

/**
 * Digests passed in, as `next`'s cache would be: every path gives
 * `otherDigest`, and each path asked is kept in `asked`.
 */
const passedIn = (asked: Array<string>): RecordedDigests => ({
  digestOf: (path) =>
    Effect.sync(() => {
      asked.push(path)
      return otherDigest
    }),
})

/** What the report shows and whether the handoff is intact by `judged`. */
const judgedBoth = (stopped: StoppedHandoff, asked: Array<string>) =>
  Effect.map(
    fileIntact(
      withStoppedHandoff(passedIn(asked), Option.some(stopped)),
      report.handoffPath,
      report.handoffSha256,
    ),
    (intact) => ({ intact, shown: incompleteReviewFrom(Option.some(stopped)) }),
  )

describe("status judges a stopped review's handoff from one read", () => {
  it.effect("shows the recovery and judges the handoff intact", () =>
    Effect.gen(function* () {
      const asked: Array<string> = []
      const judged = yield* judgedBoth(
        stoppedWith(Result.succeed(recordedBytes)),
        asked,
      )
      expect(judged.intact).toBe(true)
      expect(judged.shown).toEqual(
        Option.some({
          opId: report.opId,
          reason: "the module cache was read-only",
          recovery: sessionReviewRecovery(target),
          findingsFile: Option.none(),
        }),
      )
      expect(asked).toEqual([])
    }),
  )

  it.effect("shows none and judges a changed handoff not intact", () =>
    Effect.gen(function* () {
      const asked: Array<string> = []
      const judged = yield* judgedBoth(
        stoppedWith(Result.succeed(changedBytes)),
        asked,
      )
      expect(judged).toEqual({ intact: false, shown: Option.none() })
      expect(asked).toEqual([])
    }),
  )

  it.effect("shows none and judges a handoff it could not read", () =>
    Effect.gen(function* () {
      const asked: Array<string> = []
      const failed = new StateFileFailed({
        path: report.handoffPath,
        reason: "gone",
      })
      const judged = yield* judgedBoth(stoppedWith(Result.fail(failed)), asked)
      expect(judged).toEqual({ intact: false, shown: Option.none() })
      expect(asked).toEqual([])
    }),
  )

  it.effect("passes every other path to the digests passed in", () =>
    Effect.gen(function* () {
      const asked: Array<string> = []
      const judged = withStoppedHandoff(
        passedIn(asked),
        Option.some(stoppedWith(Result.succeed(recordedBytes))),
      )
      expect(yield* judged.digestOf(report.rawPath)).toBe(otherDigest)
      expect(asked).toEqual([report.rawPath])
    }),
  )

  it("leaves the digests as they are with no stopped review", () => {
    const digests = passedIn([])
    expect(withStoppedHandoff(digests, Option.none())).toBe(digests)
    expect(incompleteReviewFrom(Option.none())).toEqual(Option.none())
  })
})
