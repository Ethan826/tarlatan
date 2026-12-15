// A stopped review's handoff that cannot be read is "handoff unreadable:
// <op>" (dogfood-40b2 ruling 2; task review F1; new behavior): no report
// recorded, no file, other bytes than the recorded digest, a read that
// failed, no marker, no finding, or bytes that are not UTF-8. Each makes
// the account incomplete, exit 3, while a valid copy with the approved
// digest is in the state directory and is not used. The session is
// account-stopped-cases.ts's. Base stub: `account` without
// justification. Counterexamples: a complete account; the editable copy or
// the given copy used instead.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import {
  CopyMissing,
  CorrectionJustified,
  HandoffUnreadable,
} from "../../src/domain/account-justification.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import { incompleteAccountStatus } from "../../src/facade/cli-print.ts"
import { unreadableReasons } from "../../src/program/account-handoff.ts"
import { attempt, closed, op } from "../features/account-fixtures.ts"
import { digestOf, utf8 } from "./account-copy-fixtures.ts"
import {
  correction,
  handoffName,
  stoppedHandoff,
  stoppedReview,
} from "./account-justify-fixtures.ts"
import { justifiedOver } from "./account-justify-run.ts"
import { type FakeDirectory, inState, stateDir } from "./account-state-files.ts"
import {
  copy,
  copyNameOf,
  f1,
  f2,
  handoff,
  implementer,
  printedOf,
  sessionWith,
  stateWith,
} from "./account-stopped-cases.ts"
import { repository, trees } from "./account-trees.ts"

/** One way the handoff is unreadable: the log, the state and why. */
interface UnreadableCase {
  readonly events: ReadonlyArray<ProjectEvent>
  readonly entries: FakeDirectory
  readonly detail: string
}

/** A handoff that is not UTF-8. */
const notUtf8 = new Uint8Array([0xff, 0xfe])

/** A handoff with a findings block and no marker. */
const unmarked = stoppedHandoff([f1, f2], "Nothing more to say.")

/** A marked handoff whose block reports no finding. */
const empty = stoppedHandoff([])

/** A review that recorded neither findings nor a report (7-10). */
const unreported = [
  ...implementer,
  ...attempt(2, Roles.Reviewer, trees.implemented, trees.implemented),
  ...correction(3, 2, trees.implemented, trees.reviewed, 1, copy),
  closed(),
]

/** The handoff's path in the state directory. */
const handoffPath = inState(handoffName(2))

/** Every way the handoff is unreadable, the valid copy always there. */
const unreadableCases: ReadonlyArray<UnreadableCase> = [
  {
    events: sessionWith(handoff, copy),
    entries: { [copyNameOf(copy)]: copy },
    detail: `no regular file at ${handoffPath}`,
  },
  {
    events: sessionWith(handoff, copy),
    entries: stateWith(utf8("altered\n"), copy),
    detail: unreadableReasons.changed,
  },
  {
    events: sessionWith(handoff, copy),
    entries: {
      ...stateWith(handoff, copy),
      [handoffName(2)]: { readFails: "EACCES: permission denied" },
    },
    detail: `${handoffPath}: EACCES: permission denied`,
  },
  {
    events: sessionWith(unmarked, copy),
    entries: stateWith(unmarked, copy),
    detail: unreadableReasons.unmarked,
  },
  {
    events: sessionWith(empty, copy),
    entries: stateWith(empty, copy),
    detail: unreadableReasons.noFindings,
  },
  {
    events: sessionWith(notUtf8, copy),
    entries: stateWith(notUtf8, copy),
    detail: unreadableReasons.notUtf8,
  },
  {
    events: unreported,
    entries: stateWith(handoff, copy),
    detail: unreadableReasons.noReport,
  },
]

/**
 * The session whose stopped review's report names its handoff in `dir`,
 * a directory other than the state directory (review mxnbusg2-bevhyn F2).
 */
const reportedIn = (dir: string) => [
  ...implementer,
  ...stoppedReview(2, trees.implemented, trees.implemented, handoff, dir),
  ...correction(3, 2, trees.implemented, trees.reviewed, 1, copy),
  closed(),
]

/** Report paths outside the state directory, each with its handoff. */
const outsideDirs = ["/elsewhere", `${stateDir}/..`, `${stateDir}/sub`]

describe("tl account's unreadable handoff", () => {
  // New behavior (review mxnbusg2-bevhyn F2). Counterexample: the logged
  // path read as given, so a copied state directory reads the original.
  it.effect("never opens a handoff outside the state directory", () =>
    Effect.gen(function* () {
      for (const dir of outsideDirs) {
        const outsidePath = `${dir}/${handoffName(2)}`
        const { built, reads } = yield* justifiedOver(
          reportedIn(dir),
          repository,
          stateWith(handoff, copy),
        )
        expect([dir, built.justifications[2]]).toEqual([
          dir,
          new CorrectionJustified({
            round: 1,
            reviewOpId: Option.some(op(2)),
            copy: new HandoffUnreadable({
              reviewOpId: op(2),
              detail: unreadableReasons.outside,
              copyMissing: Option.none(),
            }),
            paths: [],
          }),
        ])
        expect(reads).not.toContain(outsidePath)
        expect(reads).not.toContain(inState(handoffName(2)))
        expect(built.complete).toBe(false)
        const printed = yield* printedOf(built)
        expect(printed.status).toBe(incompleteAccountStatus)
      }
    }),
  )

  it.effect("reads an unreadable handoff as such, never the copy", () =>
    Effect.gen(function* () {
      for (const each of unreadableCases) {
        const { built } = yield* justifiedOver(
          each.events,
          repository,
          each.entries,
        )
        expect([each.detail, built.justifications[2]]).toEqual([
          each.detail,
          new CorrectionJustified({
            round: 1,
            reviewOpId: Option.some(op(2)),
            copy: new HandoffUnreadable({
              reviewOpId: op(2),
              detail: each.detail,
              copyMissing: Option.none(),
            }),
            paths: [],
          }),
        ])
        expect(built.complete).toBe(false)
        const printed = yield* printedOf(built)
        expect(printed.status).toBe(incompleteAccountStatus)
        expect(printed.text).toContain(
          `- row 3, correction 1: handoff unreadable: op-2: ${each.detail}`,
        )
        expect(printed.text).not.toContain("findings copy missing")
      }
    }),
  )

  // Gate mxnuzell-xkvex0 F3 (new behavior): with both the handoff and the
  // approved copy absent, both rows are shown, and exit 3. Counterexample:
  // the copy looked for only after the handoff was read, so only "handoff
  // unreadable" is shown.
  it.effect("shows a missing copy beside an unreadable handoff", () =>
    Effect.gen(function* () {
      const { built } = yield* justifiedOver(
        sessionWith(handoff, copy),
        repository,
        {},
      )
      const missing = new CopyMissing({ sha256: Option.some(digestOf(copy)) })
      expect(built.justifications[2]).toEqual(
        new CorrectionJustified({
          round: 1,
          reviewOpId: Option.some(op(2)),
          copy: new HandoffUnreadable({
            reviewOpId: op(2),
            detail: `no regular file at ${handoffPath}`,
            copyMissing: Option.some(missing),
          }),
          paths: [],
        }),
      )
      expect(built.complete).toBe(false)
      const printed = yield* printedOf(built)
      expect(printed.status).toBe(incompleteAccountStatus)
      expect(printed.text).toContain(
        `- row 3, correction 1: handoff unreadable: op-2: no regular file ` +
          `at ${handoffPath}\n- row 3, correction 1: findings copy ` +
          `missing; no file holds digest ${digestOf(copy)}`,
      )
    }),
  )
})
