// The steps the tests of `tl change --settles` through Program share
// (dogfood-56 rulings 6 and 7, facts 1 and 3): a session whose review
// raised its findings, the settling change with the log's appends
// counted, and what a refused change must leave as it was: the change
// refs kept and the patches published. change-settles.test.ts and
// change-settles-batch.test.ts run them over a disposable repository.
import { expect } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { readdirSync } from "node:fs"
import { ChangeAuthors, ChangeNote } from "../../src/domain/change-events.ts"
import { FindingsRecorded, type ProjectLog } from "../../src/domain/events.ts"
import type { OpId } from "../../src/domain/ids.ts"
import { KeptAtChange } from "../../src/domain/kept-points.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { logChange } from "../../src/program/change.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import {
  changeContextOf,
  fakeChangeGit,
  freshPatchScript,
} from "./change-steps.ts"
import { implemented, reviewed } from "./handoff-steps.ts"
import { eventsOf } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"

/** A review that raises F1 and F2 on `greeting.txt`, and F3 on no file. */
export const threeFindings = codexReview(
  "Three problems.\n\n```json\n" +
    '[{"id": "F1", "severity": "major", "file": "greeting.txt", ' +
    '"summary": "The greeting lacks a name."}, ' +
    '{"id": "F2", "severity": "minor", "file": "greeting.txt:1", ' +
    '"summary": "The greeting lacks a stop."}, ' +
    '{"id": "F3", "severity": "minor", "summary": "No test."}]\n' +
    "```\n",
)

/** The evidence of every settlement here. */
export const evidence = ChangeNote.make("The greeting names Ada and ends.")

/**
 * A session whose review, played by `review`, raised its findings; its
 * review's op. The three findings by default.
 */
export const raised = (harness: Harness, review = threeFindings) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implemented(harness)
    yield* reviewed(harness, review)
    const recorded = Arr.last(
      (yield* eventsOf(harness)).filter(Schema.is(FindingsRecorded)),
    )
    return Option.getOrElse(
      Option.map(recorded, (each) => each.reviewOpId),
      () => expect.unreachable("the review recorded its findings"),
    )
  })

/**
 * `tl change --by coordinator --settles <each> --evidence <evidence>`
 * over `harness`, counting the log's appends into `appends`.
 */
export const settling = (
  harness: Harness,
  settles: ReadonlyArray<string>,
  reviewOpId: OpId,
  appends: Array<ReadonlyArray<ProjectEvent>> = [],
) => {
  const context = changeContextOf(
    harness,
    fakeChangeGit([], freshPatchScript()),
  )
  const log = context.capabilities.log
  const counted: ProjectLog = {
    readFrom: log.readFrom,
    append: (expected, events) =>
      Effect.andThen(
        Effect.sync(() => appends.push(events)),
        log.append(expected, events),
      ),
  }
  return logChange(
    { ...context, capabilities: { ...context.capabilities, log: counted } },
    {
      by: ChangeAuthors.Coordinator,
      note: ChangeNote.make("Named Ada by hand."),
      settles: settles.map((findingId) => ({ reviewOpId, findingId })),
      evidence: Option.some(evidence),
    },
  )
}

/** The change refs the fake keeper kept. */
export const changeKeeps = (harness: Harness) =>
  harness.keeperCalls.filter(
    (call) =>
      call.kind === "keep" && Schema.is(KeptAtChange)(call.request.point),
  ).length

/** The published patches in the state directory. */
export const patches = (harness: Harness) =>
  readdirSync(harness.context.settings.stateDir).filter((name) =>
    name.endsWith(".change.patch"),
  )
