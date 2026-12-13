// Dogfood-40a ruling 2, the order of `correct`'s refusals, through Program
// over a real repository: every refusal given before the findings file is
// read wins over a malformed file (a state refusal before any review,
// with no git command run; reports not intact after a stopped review whose
// handoff changed), and a missing file still gives `FindingsFileUnreadable`;
// none of them appends, publishes or launches anything.
// Counterexamples: a malformed-file refusal that hides a state refusal or
// reports not intact; the file judged after the log phase.
//
// Regression guard: each case passes at the base, where no file was
// judged; the mutation "the malformed check before a state refusal's
// place" is killed here.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import { correct } from "../../src/program/correct.ts"
import { FindingsFileUnreadable } from "../../src/program/session-errors.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import {
  afterFindings,
  afterImplement,
  findingsFileOf,
  stagesNothing,
} from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import { failsWith, refusedFor } from "./session-steps.ts"
import {
  codexStopped,
  handoffPathOf,
  twoFindings,
} from "./stop-correction-fixtures.ts"

/** A findings file that breaks the contract at its first line. */
const malformed = "Fix R1 and R3.\n\n# Findings\n"

/** `correct --findings <path> --attest`. */
const correctFrom = (harness: Harness, path: string) =>
  correct(harness.context, { findingsFile: path, waive: false, attest: true })

/**
 * The log appends, publications and client starts traced since the trace
 * was cleared; the settle step's ledger rows are not the command's.
 */
const appendsAndPublications = (harness: Harness) =>
  harness.trace.filter((entry) => entry.kind !== "ledger")

const stateFirst = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    writeFileSync(findingsFileOf(harness), malformed)
    const early = correctFrom(harness, findingsFileOf(harness))
    yield* stagesNothing(harness, early)
    harness.trace.length = 0
    yield* refusedFor(harness, early, ["WrongState"])
    expect(appendsAndPublications(harness)).toEqual([])
  })

const reportsFirst = (harness: Harness) =>
  Effect.gen(function* () {
    const stopped = yield* codexStopped(harness, codexReview(twoFindings))
    const handoff = yield* handoffPathOf(harness, stopped.opId)
    writeFileSync(handoff, `${readFileSync(handoff, "utf8")}\nEdited.\n`)
    writeFileSync(findingsFileOf(harness), malformed)
    harness.trace.length = 0
    const correction = correctFrom(harness, findingsFileOf(harness))
    yield* refusedFor(harness, correction, ["ReportsNotIntact"])
    expect(appendsAndPublications(harness)).toEqual([])
  })

const missingUnreadable = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    const before = yield* eventsOf(harness)
    const launches = harness.client.launches.length
    harness.trace.length = 0
    const missing = correctFrom(harness, `${harness.dir}/absent.md`)
    failsWith(yield* Effect.exit(missing), Schema.is(FindingsFileUnreadable))
    expect(harness.client.launches).toHaveLength(launches)
    expect(appendsAndPublications(harness)).toEqual([])
    expect(yield* eventsOf(harness)).toEqual(before)
  })

describe("correct's refusals before the findings file's shape", () => {
  it.effect(
    "a state refusal wins over a malformed file, before any git command",
    () => withHarness({ repository: true }, stateFirst),
    repositoryHarnessMillis,
  )
  it.effect(
    "reports not intact win over a malformed file",
    () => withHarness({ repository: true }, reportsFirst),
    repositoryHarnessMillis,
  )
  it.effect(
    "a missing file is still FindingsFileUnreadable",
    () => withHarness({ repository: true }, missingUnreadable),
    repositoryHarnessMillis,
  )
})
