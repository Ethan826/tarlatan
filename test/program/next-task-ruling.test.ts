// `next` lists `task ruling add --task <task file>` right after `task
// review` (dogfood-18 owner ruling 8), in text and JSON, judged by its own
// rules alone (the lock and no held restore): allowed with no session,
// with one open, with an unhealthy worktree, a mismatched pin and a hold
// that is not a restore, and refused under a held restore with that
// refusal's reason.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { BackUpToOpen } from "../../src/domain/events.ts"
import {
  JudgedCommand,
  NextAllowed,
  NextRefused,
  NextSummary,
  NextVerdict,
} from "../../src/domain/next.ts"
import { RestoreIncomplete } from "../../src/domain/restore.ts"
import { AddTaskRuling, TaskReview } from "../../src/domain/session-commands.ts"
import { NextReportJson, renderNext } from "../../src/format/next.ts"
import { backUp } from "../../src/program/back-up.ts"
import { implement } from "../../src/program/implement.ts"
import { next } from "../../src/program/next.ts"
import { regularFilePresent } from "../../src/runtime/file-presence.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { append, failureHold, opened } from "./session-steps.ts"

/** `next`'s summary over the harness. */
const summaryOf = (harness: Harness) =>
  Effect.flatMap(
    next({
      status: harness.status,
      stateDir: harness.dir,
      present: regularFilePresent,
    }),
    (report) =>
      Effect.fromOption(Option.liftPredicate(report, Schema.is(NextSummary))),
  )

/**
 * The verdict of the ruling's line, and whether it comes right after
 * `task review`'s.
 */
const rulingLine = (summary: NextSummary) => {
  const judged = Arr.filter(summary.lines, Schema.is(JudgedCommand))
  const index = Arr.findFirstIndex(judged, (line) =>
    Schema.is(AddTaskRuling)(line.command),
  )
  const before = Option.flatMap(index, (at) => Arr.get(judged, at - 1))
  return {
    verdict: Option.map(
      Option.flatMap(index, (at) => Arr.get(judged, at)),
      (line) => line.verdict,
    ),
    afterTaskReview: Option.exists(before, (line) =>
      Schema.is(TaskReview)(line.command),
    ),
  }
}

/** `--json`'s encoded summary, narrowed to its lines, each left as encoded. */
const EncodedLines = Schema.Struct({ lines: Schema.Array(Schema.Unknown) })

/** An encoded judged line whose command is `task ruling add`. */
const EncodedRulingLine = Schema.Struct({
  _tag: Schema.Literal("JudgedCommand"),
  command: Schema.Struct({ _tag: Schema.Literal("AddTaskRuling") }),
  verdict: Schema.Unknown,
})

/** An encoded judged line whose command is `task review`. */
const EncodedTaskReviewLine = Schema.Struct({
  _tag: Schema.Literal("JudgedCommand"),
  command: Schema.Struct({ _tag: Schema.Literal("TaskReview") }),
})

/**
 * Finding F6 of review mx90rkny-dpies1: in the summary `--json` prints,
 * the encoded line right before `AddTaskRuling`'s is `TaskReview`'s, and
 * the ruling line's encoded verdict is `verdict` encoded by the same
 * codec, so an intervening command or another verdict fails here.
 */
const jsonAdjacentWith = (summary: NextSummary, verdict: NextVerdict) =>
  Effect.gen(function* () {
    const parsed: unknown = JSON.parse(
      JSON.stringify(
        yield* Schema.encodeUnknownEffect(NextReportJson)(summary),
      ),
    )
    const { lines } = yield* Schema.decodeUnknownEffect(EncodedLines)(parsed)
    const at = yield* Effect.fromOption(
      Arr.findFirstIndex(lines, Schema.is(EncodedRulingLine)),
    )
    expect(
      Option.exists(Arr.get(lines, at - 1), Schema.is(EncodedTaskReviewLine)),
    ).toBe(true)
    const ruling = yield* Schema.decodeUnknownEffect(EncodedRulingLine)(
      Option.getOrUndefined(Arr.get(lines, at)),
    )
    expect(ruling.verdict).toEqual(
      yield* Schema.encodeUnknownEffect(Schema.toCodecJson(NextVerdict))(
        verdict,
      ),
    )
  })

const allowedAfterTaskReview =
  (setup: (harness: Harness) => Effect.Effect<unknown, unknown>) =>
  (harness: Harness) =>
    Effect.gen(function* () {
      yield* setup(harness)
      const summary = yield* summaryOf(harness)
      expect(rulingLine(summary)).toEqual({
        verdict: Option.some(new NextAllowed()),
        afterTaskReview: true,
      })
      expect(renderNext(summary)).toContain("\ntask review <task file>: ")
      const reviewPattern = /\ntask review <task file>: [^\n]*/
      const rulingPattern = /\ntask ruling add --task <task file>: allowed\n/
      expect(renderNext(summary)).toMatch(
        new RegExp(reviewPattern.source + rulingPattern.source),
      )
      yield* jsonAdjacentWith(summary, new NextAllowed())
    })

const refusedUnderRestore = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implement(harness.context, { waive: false })
    harness.restorerScript.results = [
      new RestoreIncomplete({ paths: ["greeting.txt"], messages: ["busy"] }),
    ]
    yield* Effect.exit(
      backUp(harness.context, {
        target: new BackUpToOpen(),
        keepCount: true,
        note: "Back.",
        attest: true,
      }),
    )
    const summary = yield* summaryOf(harness)
    const refused = new NextRefused({ refusals: ["RestoreHeld"] })
    expect(rulingLine(summary)).toEqual({
      verdict: Option.some(refused),
      afterTaskReview: true,
    })
    expect(renderNext(summary)).toContain(
      "\ntask ruling add --task <task file>: refused (RestoreHeld)\n",
    )
    yield* jsonAdjacentWith(summary, refused)
  })

describe("next and task ruling add", () => {
  it.effect(
    "lists it right after task review and allows it with no session",
    () =>
      withHarness(
        {},
        allowedAfterTaskReview(() => Effect.void),
      ),
  )
  it.effect("allows it with a session open", () =>
    withHarness({}, allowedAfterTaskReview(opened)),
  )
  it.effect(
    "allows it with an unhealthy worktree, a mismatched pin and a hold " +
      "that is not a restore",
    () =>
      withHarness(
        { worktreePasses: false, installed: "0.0.1 (Claude Code)" },
        allowedAfterTaskReview((harness) => append(harness, [failureHold])),
      ),
  )
  it.effect("refuses it under a held restore, naming the restore", () =>
    withHarness({}, refusedUnderRestore),
  )
})
