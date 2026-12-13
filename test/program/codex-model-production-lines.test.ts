// Dogfood-31 rulings 2 to 4, through the production configuration, for
// the eligible Codex lines besides `review` (task finding F2): `task
// review`, and `implement` and `correct` with Codex filling both editing
// roles (`clients` in the configuration file). With `pins.codex` 0.174.0,
// `models.codex` `gpt-6-sol` and the installed Codex printing 0.174.0, only
// the version accepted (an entry without `model`), production `next`
// refuses each line `CodexPinUnverified` and the production command
// (`main`) refuses it too; with the pair accepted, `next` allows each line
// and the command runs, the fake Codex recording `-m gpt-6-sol`. Nothing
// here goes through the session harness's settings, so the configuration
// file is what wires the model and the entries in. Counterexamples:
// acceptance by version alone; the configuration's `models` or
// `acceptedPins` not wired into `next`'s or a command's settings; a line
// that disagrees with its command.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import { existsSync, mkdirSync, rmSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { Correct, Implement } from "../../src/domain/session.ts"
import { TaskReview } from "../../src/domain/session-commands.ts"
import * as twoFindings from "../fixtures/clients/codex-review-two-findings.ts"
import { acceptedEntry } from "./accepted-pin-harness.ts"
import { offeredModel, pairEntry } from "./codex-model-harness.ts"
import {
  codexAt174,
  configured,
  lineOver,
  recordedModel,
} from "./codex-model-production-fixtures.ts"
import { productionDraftAt } from "./findings-draft-fixture.ts"
import { endToEndMillis, script } from "./production-harness-clients.ts"
import { type Layout, withLayout } from "./production-harness-layout.ts"
import {
  cli,
  failureTag,
  openedSession,
  succeeded,
} from "./production-harness-run.ts"

/** Codex implements and corrects (the plain form of `clients`). */
const codexEditing = {
  clients: { implementer: Clients.Codex, corrector: Clients.Codex },
}

/** Only `codex-cli 0.174.0` accepted, `gpt-6-sol` configured. */
const versionOnly = (layout: Layout) =>
  configured(layout, [acceptedEntry], offeredModel, codexEditing)

/** (`codex-cli 0.174.0`, `gpt-6-sol`) accepted and configured. */
const pairAccepted = (layout: Layout) =>
  configured(layout, [acceptedEntry, pairEntry], offeredModel, codexEditing)

/** Asserts that the command `words` exits 1 refused `CodexPinUnverified`. */
const refusedUnverified = (layout: Layout, words: ReadonlyArray<string>) =>
  Effect.map(cli(layout, words), (run) => {
    expect([run.status, failureTag(run)]).toEqual([1, "CodexPinUnverified"])
  })

/**
 * The test's own HOME, a directory under the layout's root (created once),
 * as `production-ledger.test.ts` gives its launches: a Codex editing launch
 * needs one for its scratch directory.
 */
const homeOf = (layout: Layout) => {
  const home = `${layout.root}/home`
  if (!existsSync(home)) mkdirSync(home)
  return home
}

/** The fake Codex's argv capture, which each launch rewrites. */
const argvCapture = (layout: Layout) => `${layout.record}/codex-argv`

/**
 * Runs `words` with the test's own HOME and `env`, which must succeed, and
 * asserts that this command launched Codex and the model it ran. The
 * capture is cleared first (review F3), so an earlier command's argv
 * cannot stand in for this one's.
 */
const launchedOffered = (
  layout: Layout,
  words: ReadonlyArray<string>,
  env: Record<string, string> = {},
) =>
  Effect.gen(function* () {
    rmSync(argvCapture(layout), { recursive: false, force: true })
    yield* succeeded(layout, words, { env: { ...env, HOME: homeOf(layout) } })
    expect(existsSync(argvCapture(layout))).toBe(true)
    expect(recordedModel(layout)).toBe(offeredModel)
  })

const unverified = Option.some(["CodexPinUnverified"])
const allowed = Option.some(["allowed"])

const taskReviewAndImplement = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      script(`${layout.bin}/codex`, codexAt174)
      versionOnly(layout)
      yield* openedSession(layout)
      const taskReviewWords = ["task", "review", layout.taskFile]
      const implementWords = ["implement", "--waive"]
      expect(yield* lineOver(layout, Schema.is(TaskReview))).toEqual(unverified)
      yield* refusedUnverified(layout, taskReviewWords)
      expect(yield* lineOver(layout, Schema.is(Implement))).toEqual(unverified)
      yield* refusedUnverified(layout, implementWords)
      pairAccepted(layout)
      expect(yield* lineOver(layout, Schema.is(TaskReview))).toEqual(allowed)
      expect(yield* lineOver(layout, Schema.is(Implement))).toEqual(allowed)
      yield* launchedOffered(layout, taskReviewWords)
      yield* launchedOffered(layout, implementWords)
    }),
  )

const correctLine = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      script(`${layout.bin}/codex`, codexAt174)
      pairAccepted(layout)
      yield* openedSession(layout)
      yield* launchedOffered(layout, ["implement", "--waive"])
      yield* launchedOffered(layout, ["review", "--waive", "--attest"], {
        FAKE_MESSAGE: twoFindings.twoFindingsReviewMessage,
      })
      const findings = `${layout.root}/findings.md`
      yield* productionDraftAt(layout, findings, "Fix both.\n")
      const words = ["correct", "--findings", findings, "--waive", "--attest"]
      versionOnly(layout)
      expect(yield* lineOver(layout, Schema.is(Correct))).toEqual(unverified)
      yield* refusedUnverified(layout, words)
      pairAccepted(layout)
      expect(yield* lineOver(layout, Schema.is(Correct))).toEqual(allowed)
      yield* launchedOffered(layout, words)
    }),
  )

describe("production next and each Codex command under models.codex", () => {
  it.effect(
    "task review and implement: refused for the version, run for the pair",
    taskReviewAndImplement,
    endToEndMillis,
  )
  it.effect(
    "correct: refused for the version, run for the pair",
    correctLine,
    endToEndMillis,
  )
})
