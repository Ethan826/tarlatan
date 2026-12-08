// What `close --finished` prints with `checks` configured (dogfood-27
// ruling 7), literal JSON in key order: the `SessionClosed`, then `check`
// right after `attests`, the completed check or waiver on the final tree as
// status encodes `satisfied`, then `postReviewChanges`. Each case has
// competing evidence: a `Passed` of another tree, and a later `NotRun` on
// the final tree, neither of which is shown. After a back-up to a checked
// tree, the close shows that tree's check, not the later one of the tree
// left behind (correction finding F8). One document. Counterexamples: the
// check of another tree; the latest record on the tree.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import {
  CheckNotRunReasons,
  type CheckOutcome,
  NotRun,
  Passed,
} from "../../src/domain/check-endings.ts"
import {
  CheckCommandRecorded,
  CheckEnded,
  CheckIntended,
} from "../../src/domain/check-events.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { Attestations, CloseKinds } from "../../src/domain/session.ts"
import { printed } from "../../src/facade/cli-print.ts"
import { FinishedClose } from "../../src/program/close-batch.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  backedUpTo,
  launchedAt,
  toAttemptOf,
} from "./back-up-repository-fixtures.ts"
import {
  checkFailed,
  checkPassed,
  checkWaived,
  currentTreeOf,
  editLogged,
  withChecks,
} from "./check-gate-steps.ts"
import {
  afterImplement,
  eventsWhere,
  finished,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { append } from "./session-steps.ts"

/** A tree the session never had. */
const otherTree = Revision.make("e".repeat(40))

/** A check `op` of `tree` by the open session, ended with `outcome`. */
const checkEvents = (
  harness: Harness,
  op: string,
  tree: Revision,
  outcome: CheckOutcome,
) =>
  Effect.gen(function* () {
    const opId = OpId.make(op)
    return [
      new CheckIntended({
        sessionId: yield* sessionIdOf(harness),
        opId,
        tree,
        setup: Option.none(),
        commands: [
          {
            name: "test",
            argv: ["true"],
            timeoutSeconds: 5,
            stopOnFailure: false,
          },
        ],
        again: true,
      }),
      new CheckEnded({ opId, outcome }),
    ]
  })

/** A `Passed` of another tree, then a `NotRun` on the final tree. */
const competing = (harness: Harness) =>
  Effect.gen(function* () {
    const final = yield* currentTreeOf(harness)
    const setupFailed = new NotRun({ reason: CheckNotRunReasons.SetupFailed })
    yield* append(harness, [
      ...(yield* checkEvents(harness, "ck-other", otherTree, new Passed())),
      ...(yield* checkEvents(harness, "ck-later", final, setupFailed)),
    ])
  })

/** The close's document with `check` given as its lines. */
const closeWith = (sessionId: string, check: string) =>
  "{\n" +
  '  "_tag": "SessionClosed",\n' +
  `  "sessionId": "${sessionId}",\n` +
  `  "how": "${CloseKinds.Finished}",\n` +
  '  "note": "done",\n' +
  `  "attests": "${Attestations.QuiescenceAndInspection}",\n` +
  `  "check": ${check},\n` +
  '  "postReviewChanges": []\n' +
  "}"

/** The shown check of `entry`'s check with `outcome`'s tag. */
const shownCheck = (
  entry: CheckCommandRecorded,
  tree: string,
  outcome: string,
) =>
  "{\n" +
  '    "_tag": "ShownCheck",\n' +
  `    "opId": "${entry.opId}",\n` +
  `    "tree": "${tree}",\n` +
  '    "outcome": {\n' +
  `      "_tag": "${outcome}"\n` +
  "    },\n" +
  '    "entries": [\n' +
  "      {\n" +
  '        "name": "test",\n' +
  '        "argv": [\n' +
  '          "true"\n' +
  "        ],\n" +
  '        "ending": {\n' +
  '          "_tag": "Exited",\n' +
  `          "code": ${outcome === "Passed" ? "0" : "1"}\n` +
  "        },\n" +
  `        "durationMs": ${String(entry.durationMs)}\n` +
  "      }\n" +
  "    ]\n" +
  "  }"

/** The last entry the log recorded. */
const lastEntry = (harness: Harness) =>
  Effect.flatMap(eventsWhere(harness, Schema.is(CheckCommandRecorded)), (all) =>
    Effect.fromOption(Arr.last(all)),
  )

/** Closes after a check of `outcome`, with competing evidence. */
const closedAfter = (
  base: Harness,
  check: (harness: Harness) => Effect.Effect<unknown, unknown>,
  outcome: string,
) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    yield* check(harness)
    const entry = yield* lastEntry(harness)
    yield* reviewed(harness, codexReviewClean)
    const tree = yield* currentTreeOf(harness)
    yield* competing(harness)
    const text = yield* printed(FinishedClose, finished(harness))
    expect(text).toBe(
      closeWith(yield* sessionIdOf(harness), shownCheck(entry, tree, outcome)),
    )
  })

const waivedClose = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    const waiver = yield* checkWaived(harness)
    yield* reviewed(harness, codexReviewClean)
    yield* competing(harness)
    const text = yield* printed(FinishedClose, finished(harness))
    expect(text).toBe(
      closeWith(
        yield* sessionIdOf(harness),
        "{\n" +
          '    "_tag": "ShownWaiver",\n' +
          `    "opId": "${waiver.opId}",\n` +
          `    "tree": "${waiver.tree}",\n` +
          `    "note": "${waiver.note}"\n` +
          "  }",
      ),
    )
  })

/**
 * Tree A checked and reviewed, then changed to B and B checked, then a
 * back-up to the implementation's end, A: the close shows A's check, not
 * B's, the later satisfying check of another tree (correction finding F8).
 */
const backedUpToChecked = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    const checkA = yield* checkPassed(harness)
    const entryA = yield* lastEntry(harness)
    yield* reviewed(harness, codexReviewClean)
    yield* editLogged(harness, "owner.txt", "By hand.\n")
    const checkB = yield* checkPassed(harness)
    expect(checkB.tree).not.toBe(checkA.tree)
    const implementation = yield* launchedAt(harness, Roles.Implementer, 0)
    yield* backedUpTo(harness, toAttemptOf(implementation))
    expect(yield* currentTreeOf(harness)).toBe(checkA.tree)
    yield* reviewed(harness, codexReviewClean)
    const text = yield* printed(FinishedClose, finished(harness))
    expect(text).toBe(
      closeWith(
        yield* sessionIdOf(harness),
        shownCheck(entryA, checkA.tree, "Passed"),
      ),
    )
  })

/** A close after a `Passed` check. */
const passedClose = (base: Harness) => closedAfter(base, checkPassed, "Passed")

/** A close after a `Failed` check. */
const failedClose = (base: Harness) => closedAfter(base, checkFailed, "Failed")

describe("close --finished prints the check (dogfood-27 ruling 7)", () => {
  it.effect(
    "prints a Passed check on the final tree",
    () => withHarness({ repository: true }, passedClose),
    repositoryHarnessMillis,
  )
  it.effect(
    "prints a Failed check on the final tree",
    () => withHarness({ repository: true }, failedClose),
    repositoryHarnessMillis,
  )
  it.effect(
    "prints a waiver of the final tree",
    () => withHarness({ repository: true }, waivedClose),
    repositoryHarnessMillis,
  )
  it.effect(
    "prints the check of the tree a back-up restored, not a later tree's",
    () => withHarness({ repository: true }, backedUpToChecked),
    repositoryHarnessMillis,
  )
})
