// Dogfood-37 ruling 3 through Program over a real repository: a comparison
// of an earlier change that cannot be read, injected at that change's
// `(to, tree)` pair while the drift read and every other read run real
// git: the runner failing, a non-zero exit, undecodable output, and a
// second earlier change failing after the first succeeds. Each stops
// `review` and `correct` with `EarlierChangeUncompared`, the change's op
// and the reason, printed by the CLI's printing on stderr with exit 1; no
// event is appended, an armed waiver stays armed, no client starts.
// Counterexamples: a brief launched without the section; a partial
// section; the generic `ChangedPathsUnread` without the op; a
// `WaiverExpired` appended. New behavior; needs no base stub (at the base
// no comparison runs, so each command launches and the tests fail).
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import type { ChangeRecorded } from "../../src/domain/change-events.ts"
import { Clients } from "../../src/domain/clients.ts"
import { WaiverId } from "../../src/domain/ids.ts"
import { correct } from "../../src/program/correct.ts"
import { review } from "../../src/program/review.ts"
import { foldSession } from "../../src/features/session.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import * as twoFindings from "../fixtures/clients/codex-review-two-findings.ts"
import { waived } from "../features/session-fixtures.ts"
import { snapshotNow } from "./back-up-repository-fixtures.ts"
import { changed } from "./change-steps.ts"
import { written } from "./change-real-fixtures.ts"
import {
  asTheCli,
  type Injected,
  injectedAt,
  injections,
  nonZero,
  undecodableRefused,
} from "./earlier-changes-failure-steps.ts"
import { lastChangeAfter, loggedEarlier } from "./earlier-changes-steps.ts"
import {
  afterImplement,
  correctorEdit,
  corrected,
  ownerFindings,
  reviewed,
} from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import { append } from "./session-steps.ts"

/** What the CLI prints on stderr for the failure, decoded. */
const PrintedFailure = Schema.fromJsonString(
  Schema.Struct({
    _tag: Schema.String,
    opId: Schema.String,
    reason: Schema.String,
  }),
)

/** Opens, implements and logs two earlier changes before review 1. */
const twoEarlier = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const first = yield* loggedEarlier(harness)
    written(harness, "notes.md", "Second.\n")
    const second = yield* lastChangeAfter(harness, changed(harness))
    yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    return [first, second] as const
  })

/** Which command runs over the injected context. */
type Command = "review" | "correct"

/**
 * The command over `context`, as the CLI runs it: the next review, after a
 * correction, or the correction of review 1; each with `--attest` and no
 * `--waive`.
 */
const commandOver = (
  harness: Harness,
  command: Command,
  context: Parameters<typeof review>[0],
) =>
  command === "review"
    ? asTheCli(
        Effect.suspend(() => {
          harness.client.enqueue(codexReviewClean)
          return review(context, { waive: false, attest: true })
        }),
      )
    : asTheCli(
        Effect.flatMap(ownerFindings(harness), (findingsFile) => {
          harness.client.enqueue(correctorEdit)
          return correct(context, { findingsFile, waive: false, attest: true })
        }),
      )

/**
 * The case: `command` stopped by `injected` at the comparison of the
 * earlier change `which` (0 or 1), with a waiver armed for its client.
 */
const stopped =
  (command: Command, injected: Injected, which: 0 | 1) => (harness: Harness) =>
    Effect.gen(function* () {
      const changes = yield* twoEarlier(harness)
      if (command === "review") yield* corrected(harness)
      const client = command === "review" ? Clients.Codex : Clients.Claude
      yield* append(harness, [waived(client)])
      const tree = yield* snapshotNow(harness)
      const target: ChangeRecorded = changes[which]
      const asked: Array<string> = []
      const pair = { from: target.to, to: tree }
      const context = injectedAt(harness, pair, injected.answer, asked)
      const before = yield* eventsOf(harness)
      const launches = harness.client.launches.length
      const run = yield* commandOver(harness, command, context)
      expect(run.status).toBe(1)
      expect(run.out).toEqual([])
      expect(
        yield* Schema.decodeUnknownEffect(PrintedFailure)(run.err.join("\n")),
      ).toEqual({
        _tag: "EarlierChangeUncompared",
        opId: target.opId,
        reason: injected.reason,
      })
      const after = yield* eventsOf(harness)
      expect(after).toEqual(before)
      expect(foldSession(after).armedWaivers[client]).toEqual(
        Option.some(WaiverId.make("w-1")),
      )
      expect(harness.client.launches.length).toBe(launches)
      expect(comparedIn(asked, changes, tree)).toEqual(
        which === 0 ? [0] : [0, 1],
      )
    })

/**
 * Which of `changes` were compared with `tree`, in the order `asked` asked
 * them: the comparisons stop at the first failure.
 */
const comparedIn = (
  asked: ReadonlyArray<string>,
  changes: ReadonlyArray<ChangeRecorded>,
  tree: string,
) =>
  asked.flatMap((pair) =>
    changes.flatMap((change, index) =>
      pair === `${change.to} ${tree}` ? [index] : [],
    ),
  )

describe("an unreadable comparison stops the command (ruling 3)", () => {
  it("presumes the injected output is one the decoder refuses", () => {
    expect(undecodableRefused).toBe(true)
  })
  for (const command of ["review", "correct"] as const) {
    for (const injected of injections)
      it.effect(
        `${command}: ${injected.name}`,
        () => withHarness({ repository: true }, stopped(command, injected, 0)),
        repositoryHarnessMillis,
      )
    it.effect(
      `${command}: the second earlier change after the first succeeds`,
      () => withHarness({ repository: true }, stopped(command, nonZero, 1)),
      repositoryHarnessMillis,
    )
  }
})
