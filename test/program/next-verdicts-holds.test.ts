// Every verdict `next` reports is the command rules' own (dogfood-14
// owner ruling 2; review 2 F5, review 3 F1 and F4), in sessions that vary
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
import { type Harness, withHarness } from "./session-harness.ts"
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

describe("next's verdicts are allowed's, with the presumed checks", () => {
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
