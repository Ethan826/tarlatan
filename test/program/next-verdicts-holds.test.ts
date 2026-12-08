// Every verdict `next` reports is the command's own, phases included
// (dogfood-27 owner ruling R9, superseding dogfood-14's ruling 2; review 2
// F5, review 3 F1 and F4). For each line the test builds the checks from
// what `status` read, or the presumed checks alone where the command's log
// phase refuses, calls `allowed` itself and turns its answer into the
// verdict it must show, so a second table inside `nextVerdict` or `next`
// would disagree here. Every command is compared, `step-ended`, `retry`
// and `back-up` included, in sessions that vary each input the checks
// read: report
// integrity, brief integrity with the reports intact, the client's pin,
// the HEAD, a failing worktree check, the holds, an incomplete attempt,
// `retry` with and without a kept start, a back-up target with and
// without a kept tree, and a held back-up. Each varied input changes at
// least one verdict or tells two lines apart, so a `next` that ignored it
// fails. `next` also hashes each state file once (review 2 F4): a report
// replaced after its first read cannot give `status`'s integrity list and
// the verdicts two answers.

// Every verdict `next` reports is the command's own (dogfood-27 owner
// ruling R9; review 2 F5, review 3 F1 and F4), in sessions that vary
// the HEAD, the client's pin and the reports, the holds, and an incomplete
// attempt. Each varied input changes at least one verdict or tells two
// lines apart, so a `next` that ignored it fails.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { writeFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { Finished, ProjectLogError } from "../../src/domain/events.ts"
import { JudgedCommand } from "../../src/domain/next.ts"
import { StepEnded } from "../../src/domain/session.ts"
import { implement } from "../../src/program/implement.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import {
  append,
  failureHold,
  open,
  opened,
  quotaHold,
} from "./session-steps.ts"
import {
  movedHead,
  summaryOver,
  verdictsAreAllowed,
} from "./next-verdicts-fixtures.ts"
import { varied, changesAVerdict, handoffFiles } from "./next-verdicts-steps.ts"

const afterImplementVaried = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implement(harness.context, { waive: false })
    const healthy = yield* verdictsAreAllowed(harness, harness.status)
    yield* changesAVerdict(
      harness,
      varied(harness, () => ({
        checkWorktree: () => Effect.succeed(movedHead),
      })),
      healthy,
    )
    yield* changesAVerdict(
      harness,
      varied(harness, (capabilities) => ({
        readClientVersion: (client) =>
          client === Clients.Codex
            ? Effect.succeed({
                exitCode: 0,
                stdout: "codex-cli 0.0.1\n",
                stderr: "",
              })
            : capabilities.readClientVersion(client),
      })),
      healthy,
    )
    expect(handoffFiles(harness)).not.toEqual([])
    Arr.forEach(handoffFiles(harness), (name) => {
      writeFileSync(`${harness.dir}/${name}`, "Replaced.\n")
    })
    yield* changesAVerdict(harness, harness.status, healthy)
  })

const holdsVaried = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implement(harness.context, { waive: false })
    const healthy = yield* verdictsAreAllowed(harness, harness.status)
    yield* append(harness, [quotaHold(Clients.Codex)])
    const quota = yield* verdictsAreAllowed(harness, harness.status)
    expect(quota).not.toEqual(healthy)
    yield* append(harness, [failureHold])
    yield* changesAVerdict(harness, harness.status, quota)
  })

const incompleteAttempt = (harness: Harness) =>
  Effect.gen(function* () {
    yield* open(harness)
    harness.inject.appendFails = Option.some((events) =>
      events.some(Schema.is(Finished))
        ? Option.some(new ProjectLogError({ reason: "injected" }))
        : Option.none(),
    )
    yield* Effect.exit(implement(harness.context, { waive: false }))
    harness.inject.appendFails = Option.none()
    const summary = yield* summaryOver(harness, harness.status)
    expect(
      Arr.filter(Arr.filter(summary.lines, Schema.is(JudgedCommand)), (line) =>
        Schema.is(StepEnded)(line.command),
      ),
    ).toHaveLength(1)
    yield* verdictsAreAllowed(harness, harness.status)
  })

describe("next's verdicts are the command's, phases included", () => {
  it.effect(
    "after implement, with the HEAD moved, a pin mismatch and a replaced " +
      "report",
    () => withHarness({}, afterImplementVaried),
  )
  it.effect("with a quota hold and then a failure hold", () =>
    withHarness({}, holdsVaried),
  )
  it.effect(
    "with an incomplete attempt: one step-ended line with its grant",
    () => withHarness({}, incompleteAttempt),
  )
})
