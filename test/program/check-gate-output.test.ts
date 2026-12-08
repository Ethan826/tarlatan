// The output files the brief shows (dogfood-27 ruling 6), through Program
// with Codex's waiver armed: an output whose omitted prefix alone changed
// is refused with `CheckOutputChanged`, a missing one and one recorded with
// no digest with `CheckOutputUnreadable`, each naming the check, the entry
// and the path, before batch I and expiring the waiver; a read that fails
// otherwise (a file whose open is denied, EACCES) fails with
// `StateFileFailed` and keeps it; a directory in the file's place is no
// longer that case but `CheckOutputUnreadable` (finding F1 of review
// mxey853a-cf34g0, check-gate-output-fifo.test.ts). An unchanged output
// past both tail bounds is reviewed, its brief holding the cut tail
// (correction finding F6). Counterexamples: a brief from an altered file; a
// digest over the shown tail alone.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { chmodSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { TextEncoder } from "node:util"
import { Exited, Passed } from "../../src/domain/check-endings.ts"
import {
  CheckCommandRecorded,
  CheckEnded,
  CheckIntended,
} from "../../src/domain/check-events.ts"
import { Clients } from "../../src/domain/clients.ts"
import { OpId } from "../../src/domain/ids.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Review } from "../../src/domain/session.ts"
import { review } from "../../src/program/review.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { briefOf, launchedAt } from "./back-up-repository-fixtures.ts"
import {
  CheckOutputChanged,
  CheckOutputUnreadable,
} from "../../src/program/check-output-errors.ts"
import { StateFileFailed } from "../../src/runtime/state-file-failure.ts"
import { currentTreeOf, withChecks } from "./check-gate-steps.ts"
import {
  checkPrinting,
  lastOutput,
  outputPath,
} from "./check-gate-output-fixtures.ts"
import { reviewCommand } from "./gate-steps.ts"
import { afterImplement, sessionIdOf } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { append, failsWith, intendedOf } from "./session-steps.ts"
import { armed, expiredOf, expiresWaiver } from "./waiver-refusals-fixtures.ts"

/** An output past the tail's byte bound: a prefix, then 9,000 bytes. */
const largeOutput = `prefix\n${"y".repeat(9_000)}\n`

/** A flagless review with `--waive`, no reviewer queued. */
const plainReview = (harness: Harness) => reviewCommand(harness, new Review())

/** A session checked with a large output, Codex's waiver then armed. */
const checkedAndArmed = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    yield* checkPrinting(harness, largeOutput)
    yield* armed(harness, Clients.Codex)
    const entry = yield* lastOutput(harness)
    return { harness, entry, path: outputPath(entry) }
  })

/**
 * Asserts that review fails with exactly `expected` before batch I, its
 * waiver expired.
 */
const refusedBeforeI = (harness: Harness, expected: unknown) =>
  Effect.gen(function* () {
    const intents = (yield* intendedOf(harness)).length
    const attempt = plainReview(harness)
    yield* expiresWaiver(harness, Clients.Codex, attempt, sameStop(expected))
    expect((yield* intendedOf(harness)).length).toBe(intents)
  })

/** Whether a failure is an output stop. */
const isOutputStop = Schema.is(
  Schema.Union([CheckOutputChanged, CheckOutputUnreadable]),
)

/** Whether `error` is an output stop with exactly `expected`'s fields. */
const sameStop = (expected: unknown) => (error: unknown) =>
  isOutputStop(error) && JSON.stringify(error) === JSON.stringify(expected)

const prefixChanged = (base: Harness) =>
  Effect.gen(function* () {
    const { harness, entry, path } = yield* checkedAndArmed(base)
    const bytes = Uint8Array.from(readFileSync(path))
    bytes.set([0x50], 0)
    writeFileSync(path, bytes)
    yield* refusedBeforeI(
      harness,
      new CheckOutputChanged({ opId: entry.opId, index: entry.index, path }),
    )
  })

const fileMissing = (base: Harness) =>
  Effect.gen(function* () {
    const { harness, entry, path } = yield* checkedAndArmed(base)
    rmSync(path, { recursive: false, force: false })
    yield* refusedBeforeI(
      harness,
      new CheckOutputUnreadable({ opId: entry.opId, index: entry.index, path }),
    )
  })

const noDigest = (base: Harness) =>
  Effect.gen(function* () {
    const { harness, path } = yield* checkedAndArmed(base)
    const opId = OpId.make("ck-nodigest")
    yield* append(harness, [
      new CheckIntended({
        sessionId: yield* sessionIdOf(harness),
        opId,
        tree: yield* currentTreeOf(harness),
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
      new CheckCommandRecorded({
        opId,
        index: 0,
        name: "test",
        argv: ["true"],
        ending: new Exited({ code: 0 }),
        durationMs: 3,
        outputFile: Option.some(path),
        outputDigest: Option.none(),
      }),
      new CheckEnded({ opId, outcome: new Passed() }),
    ])
    yield* refusedBeforeI(
      harness,
      new CheckOutputUnreadable({ opId, index: 0, path }),
    )
  })

const otherReadFailure = (base: Harness) =>
  Effect.gen(function* () {
    const { harness, path } = yield* checkedAndArmed(base)
    chmodSync(path, 0o000)
    failsWith(
      yield* Effect.exit(plainReview(harness)),
      Schema.is(StateFileFailed),
    )
    expect(yield* expiredOf(harness)).toEqual([])
  })

/** Line `n` of the long output, 40 bytes with its newline for n < 1,000. */
const longLine = (n: number) =>
  `line ${String(n).padStart(3, "0")} ${"z".repeat(30)}\n`

/** Lines `first` to `last` of the long output. */
const longLines = (first: number, last: number) =>
  Arr.join(Arr.map(Arr.range(first, last), longLine), "")

/** 300 lines of 40 bytes: 12,000 bytes, past both tail bounds. */
const longOutput = longLines(1, 300)

const unchangedLongOutput = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    expect(new TextEncoder().encode(longOutput).byteLength).toBe(12_000)
    yield* checkPrinting(harness, longOutput)
    harness.client.enqueue(codexReviewClean)
    yield* review(harness.context, { waive: true, attest: true })
    const intent = yield* launchedAt(harness, Roles.Reviewer, 0)
    expect(yield* briefOf(harness, intent)).toContain(
      "Output:\n\n(earlier output omitted)\n\n" +
        `\`\`\`text\n${longLines(181, 300)}\`\`\`\n\n`,
    )
  })

describe("the output files the brief shows (dogfood-27 ruling 6)", () => {
  it.effect(
    "reviews an unchanged output past both bounds, its tail cut (F6)",
    () => withHarness({ repository: true }, unchangedLongOutput),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses an output whose omitted prefix changed: CheckOutputChanged",
    () => withHarness({ repository: true }, prefixChanged),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses a missing output: CheckOutputUnreadable",
    () => withHarness({ repository: true }, fileMissing),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses an output recorded with no digest: CheckOutputUnreadable",
    () => withHarness({ repository: true }, noDigest),
    repositoryHarnessMillis,
  )
  it.effect(
    "fails an output it cannot read otherwise, keeping the waiver",
    () => withHarness({ repository: true }, otherReadFailure),
    repositoryHarnessMillis,
  )
})
