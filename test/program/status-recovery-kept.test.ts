// Dogfood-34 ruling 9 and task review F6, `status` through Program over a
// real repository: after a Codex review stopped with two findings,
// `incompleteReview.recovery` names `tl correct --findings <kept file>
// --waive --attest` first, then the back-up. The correction is offered only
// after the regular-file check finds the kept file: with the file removed,
// or a link in its place, the recovery is the 0.3.3 back-up text, byte for
// byte. After a stop with an empty block it is the back-up alone too.
// Counterexamples: the `correct` command offered when no regular file is
// there; the back-up dropped.
//
// New behavior: at the base (v0.3.3) the first case's recovery is the
// back-up alone; the other three are regression guards that pass there.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { renameSync, symlinkSync, unlinkSync } from "node:fs"
import { BackUpToAttempt } from "../../src/domain/session-commands.ts"
import { sessionReviewRecovery } from "../../src/format/incomplete-notice.ts"
import { status } from "../../src/program/status.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import { firstIntent } from "./session-steps.ts"
import {
  codexStopped,
  keptPathOf,
  markedWith,
  twoFindings,
} from "./stop-correction-fixtures.ts"

/** The recovery `status` shows now, if any. */
const recoveryShown = (harness: Harness) =>
  Effect.map(status(harness.status), (report) =>
    Option.map(report.incompleteReview, (shown) => shown.recovery),
  )

/** The 0.3.3 back-up recovery to the session's implement. */
const backUpOnly = (harness: Harness) =>
  Effect.map(firstIntent(harness), (implement) =>
    sessionReviewRecovery(new BackUpToAttempt({ opId: implement.opId })),
  )

/** Moves the file at `path` aside and puts a link to it in its place. */
const linked = (path: string) => {
  renameSync(path, `${path}.moved`)
  symlinkSync(`${path}.moved`, path)
}

/**
 * After a stop with two findings, `change` applied to the kept file, the
 * recovery is the correction then the back-up when `offered`, and the
 * back-up alone otherwise.
 */
const shownAfter =
  (change: (path: string) => void, offered: boolean) => (harness: Harness) =>
    Effect.gen(function* () {
      const stopped = yield* codexStopped(harness, codexReview(twoFindings))
      const kept = yield* keptPathOf(harness, stopped.opId)
      change(kept)
      const backUp = yield* backUpOnly(harness)
      const correction =
        "edit the kept findings to those to correct, then " +
        `tl correct --findings ${kept} --waive --attest; or ${backUp}`
      expect(yield* recoveryShown(harness)).toEqual(
        Option.some(offered ? correction : backUp),
      )
    })

/** Leaves the kept file as the launch wrote it. */
const unchanged = () => undefined

const emptyBlockBackUp = (harness: Harness) =>
  Effect.gen(function* () {
    yield* codexStopped(harness, codexReview(markedWith("```json\n[]\n```\n")))
    expect(yield* recoveryShown(harness)).toEqual(
      Option.some(yield* backUpOnly(harness)),
    )
  })

describe("status's recovery after a stopped review (ruling 9, F6)", () => {
  it.effect(
    "names the correction from the kept file, then the back-up",
    () => withHarness({ repository: true }, shownAfter(unchanged, true)),
    repositoryHarnessMillis,
  )
  it.effect(
    "is the back-up alone with the kept file removed",
    () => withHarness({ repository: true }, shownAfter(unlinkSync, false)),
    repositoryHarnessMillis,
  )
  it.effect(
    "is the back-up alone with a link in the kept file's place",
    () => withHarness({ repository: true }, shownAfter(linked, false)),
    repositoryHarnessMillis,
  )
  it.effect(
    "is the back-up alone after a stop with no findings",
    () => withHarness({ repository: true }, emptyBlockBackUp),
    repositoryHarnessMillis,
  )
})
