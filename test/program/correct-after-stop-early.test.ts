// F3 and F5 of review mxgu14uj-is0agc, through Program over a real
// repository. `correct`'s early refusal (its log phase, here a `--client
// codex` with no `--reason`) after an unusable review with no marker still
// holds `WrongState` before `DepartureNeedsReason`, as in 0.3.3; after a
// review stopped with findings it is `DepartureNeedsReason` alone, since
// the handoff's fact is read before that phase. At the correction limit a
// review stopped with findings refuses `correct` with
// `CorrectionsExhausted`, appending no batch I and publishing no findings
// copy. Counterexamples: an unread fact taken as a missing handoff, so the
// early refusal drops `WrongState`; `WrongState` for a stop with findings;
// the correction past the limit admitted, or its findings published.
//
// The first case is a regression guard that passes at the base (v0.3.3)
// as written. The other two are new behavior: at the base the second is
// refused with `WrongState` beside `DepartureNeedsReason`, and the third
// with `WrongState` beside `CorrectionsExhausted`. None needs a stub.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { existsSync, readFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { Correct } from "../../src/domain/session.ts"
import { findingsCopyPath } from "../../src/program/findings-file.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import {
  afterFindings,
  corrected,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import { refusedFor } from "./session-steps.ts"
import {
  codexCrashed,
  codexStopped,
  keptPathOf,
  tracedCorrection,
  twoFindings,
  twoFindingsBlock,
} from "./stop-correction-fixtures.ts"

/** A crashed Codex review with two findings and no marker. */
const unmarkedCrash = codexCrashed(
  `Two problems so far.\n\n${twoFindingsBlock}`,
)

/** `correct --client codex` with no reason: a departure without one. */
const toCodex = new Correct({ client: Option.some(Clients.Codex) })

/**
 * The log appends, publications and client starts traced since the trace
 * was cleared; the settle step's ledger rows are not the command's.
 */
const appendsAndPublications = (harness: Harness) =>
  harness.trace.filter((entry) => entry.kind !== "ledger")

/**
 * After a Codex review played by `script`, `correct --client codex` from
 * the kept path is refused for exactly `reasons`, appending and
 * publishing nothing.
 */
const earlyRefusal =
  (script: ReturnType<typeof codexReview>, reasons: ReadonlyArray<string>) =>
  (harness: Harness) =>
    Effect.gen(function* () {
      const stopped = yield* codexStopped(harness, script)
      const kept = yield* keptPathOf(harness, stopped.opId)
      harness.trace.length = 0
      const attempt = tracedCorrection(harness, kept, [], toCodex)
      yield* refusedFor(harness, attempt, reasons)
      expect(appendsAndPublications(harness)).toEqual([])
    })

const pastTheLimit = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* corrected(harness)
    yield* reviewed(harness)
    yield* corrected(harness)
    const stopped = yield* reviewed(harness, codexReview(twoFindings))
    const kept = yield* keptPathOf(harness, stopped.opId)
    const bytes = readFileSync(kept)
    harness.trace.length = 0
    yield* refusedFor(harness, tracedCorrection(harness, kept, []), [
      "CorrectionsExhausted",
    ])
    expect(appendsAndPublications(harness)).toEqual([])
    const copy = findingsCopyPath(
      harness.context.settings.stateDir,
      yield* sessionIdOf(harness),
      stopped.opId,
      sha256Of(bytes),
    )
    expect(existsSync(copy)).toBe(false)
  })

describe("correct's early refusal and limit after a stop (F3, F5)", () => {
  it.effect(
    "keeps WrongState in the early refusal after a review with no marker",
    () =>
      withHarness(
        { repository: true },
        earlyRefusal(unmarkedCrash, ["WrongState", "DepartureNeedsReason"]),
      ),
    repositoryHarnessMillis,
  )
  it.effect(
    "gives the departure alone after a review stopped with findings",
    () =>
      withHarness(
        { repository: true },
        earlyRefusal(codexReview(twoFindings), ["DepartureNeedsReason"]),
      ),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses past the limit, with no batch I and no findings copy",
    () => withHarness({ repository: true }, pastTheLimit),
    repositoryHarnessMillis,
  )
})
