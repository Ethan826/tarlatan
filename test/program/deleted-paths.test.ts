// The deletions an editing attempt made, recorded durably (Codex editing
// design, "Protected names at any depth", Deletions; owner, D3): a clean
// Codex implement that deletes `greeting.txt` records `PathsDeleted` with
// that path in its batch F, right after `StepCostRecorded`, and stays
// `Success`; `status` shows it and the next review's brief lists it; an
// attempt that deletes nothing records none. Counterexamples:
// a deletion refused; a deletion only warned about and lost.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { rmSync, writeFileSync } from "node:fs"
import { PathsDeleted, StepCostRecorded } from "../../src/domain/events.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { implement } from "../../src/program/implement.ts"
import { review } from "../../src/program/review.ts"
import { status } from "../../src/program/status.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import type { ClientScript } from "../fixtures/clients/fake-client.ts"
import {
  codexEdit,
  codexOnlyClients,
  withScratch,
} from "./codex-editing-fixtures.ts"
import { eventsWhere } from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"

/** A Codex edit that deletes the greeting and writes a new file. */
const codexDeletion: ClientScript = {
  ...codexEdit,
  alongside: (launch) => {
    rmSync(`${launch.cwd}/greeting.txt`, { recursive: false, force: false })
    writeFileSync(`${launch.cwd}/hello.txt`, "Hello.\n")
  },
}

const recordsDeletion = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    harness.client.enqueue(codexDeletion)
    const result = yield* implement(withScratch(harness), { waive: true })
    expect(result.outcome).toEqual(new Success())
    const deleted = yield* eventsWhere(harness, Schema.is(PathsDeleted))
    expect(Arr.map(deleted, (event) => [event.opId, event.paths])).toEqual([
      [result.opId, ["greeting.txt"]],
    ])
    const events = yield* eventsOf(harness)
    const cost = Arr.findLastIndex(events, Schema.is(StepCostRecorded))
    const paths = Arr.findLastIndex(events, Schema.is(PathsDeleted))
    expect(Option.map(cost, (index) => index + 1)).toEqual(paths)
  })

const showsDeletion = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const context = withScratch(harness)
    harness.client.enqueue(codexDeletion)
    const implemented = yield* implement(context, { waive: true })
    const shown = (yield* status(harness.status)).deletions
    expect(Arr.map(shown, (event) => [event.opId, event.paths])).toEqual([
      [implemented.opId, ["greeting.txt"]],
    ])
    harness.client.enqueue(codexReviewClean)
    yield* review(context, { waive: true, attest: true })
    const reviewer = Arr.getUnsafe(harness.client.launches, 1)
    expect(Option.getOrElse(Arr.last(reviewer.argv), () => "")).toContain(
      "## Deleted by the previous step\n\nThe previous step deleted these " +
        "paths, each as a JSON string. Judge\nwhether the task called for " +
        'each deletion.\n\n"greeting.txt"',
    )
  })

const recordsNone = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    harness.client.enqueue(codexEdit)
    yield* implement(withScratch(harness), { waive: true })
    expect(yield* eventsWhere(harness, Schema.is(PathsDeleted))).toEqual([])
  })

describe("an editing attempt's deletions (D3)", () => {
  it.effect(
    "records PathsDeleted after the step's cost",
    () =>
      withHarness(
        { repository: true, clients: codexOnlyClients },
        recordsDeletion,
      ),
    repositoryHarnessMillis,
  )
  it.effect(
    "shows the deletion in status and the next review's brief",
    () =>
      withHarness(
        { repository: true, clients: codexOnlyClients },
        showsDeletion,
      ),
    repositoryHarnessMillis,
  )
  it.effect(
    "records none for an attempt that deleted nothing",
    () =>
      withHarness({ repository: true, clients: codexOnlyClients }, recordsNone),
    repositoryHarnessMillis,
  )
})
