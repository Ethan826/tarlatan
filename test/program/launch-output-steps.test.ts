// A launch's output through the CLI's `main` for `review`, `correct` and
// `task review` (dogfood-19 owner rulings 1 to 3; finding F5): each prints
// its result alone on stdout and one `Launching` line on stderr, and with
// `--follow` the stream after it, line by line, with today's notice for
// the line that is not UTF-8, while the raw file keeps its bytes. The
// steps before the measured one run quiet and are checked the same way, so
// a command left on the old path fails here.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { writeFileSync } from "node:fs"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import { codexCompletedLines } from "../fixtures/clients/codex-events.ts"
import { plantedCodexLogin } from "./codex-home-fixtures.ts"
import { productionDraftAt } from "./findings-draft-fixture.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { withHome } from "./production-harness-home.ts"
import { type Layout, withLayout } from "./production-harness-layout.ts"
import {
  cli,
  type CliOptions,
  openedSession,
  succeeded,
} from "./production-harness-run.ts"
import {
  launchingLine,
  printedAttempt,
  printedTaskReview,
  rawKeepsBytes,
  threeShown,
  wrappedClients,
} from "./launch-output-fixtures.ts"

/** A review that asks for one change, so `correct` may follow. */
const oneFinding =
  'One problem.\n\n```json\n[{"id": "F1", "severity": "major", "file": ' +
  '"a.txt", "summary": "Wrong."}]\n```\n'

/**
 * Runs `words` with `options` and asserts the quiet output: one
 * `AttemptRecorded` on stdout, its `Launching` line alone on stderr.
 */
const quietStep = (
  layout: Layout,
  words: ReadonlyArray<string>,
  options: CliOptions = {},
) =>
  Effect.gen(function* () {
    const run = yield* cli(layout, words, withHome(layout, options))
    const result = yield* printedAttempt(run)
    expect(run.err).toEqual([launchingLine(result.opId)])
    return result
  })

/**
 * Runs `words`, which hold `--follow`, with the three lines, and asserts
 * the followed output: one `AttemptRecorded`, then on stderr its
 * `Launching` line, the three lines as shown and `stream`, entry by entry.
 */
const followedStep = (
  layout: Layout,
  words: ReadonlyArray<string>,
  env: Record<string, string>,
  stream: ReadonlyArray<string>,
) =>
  Effect.gen(function* () {
    const run = yield* cli(layout, words, withHome(layout, { env }))
    const result = yield* printedAttempt(run)
    expect(run.err).toEqual([
      launchingLine(result.opId),
      ...threeShown,
      ...stream,
    ])
    rawKeepsBytes(result.rawPath)
  })

const followedReview = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const env = wrappedClients(layout)
      yield* openedSession(layout)
      yield* quietStep(layout, ["implement", "--waive"])
      yield* followedStep(
        layout,
        ["review", "--waive", "--follow", "--attest"],
        env,
        codexCompletedLines,
      )
    }),
  )

/**
 * A quiet review whose client prints the three lines, the second not UTF-8
 * (dogfood-20 owner ruling 8): stderr is its `Launching` line alone, and the
 * published raw file keeps the line's bytes.
 */
const quietReview = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const env = wrappedClients(layout)
      yield* openedSession(layout)
      yield* quietStep(layout, ["implement", "--waive"])
      const review = yield* quietStep(
        layout,
        ["review", "--waive", "--attest"],
        { env },
      )
      rawKeepsBytes(review.rawPath)
    }),
  )

const followedCorrect = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const env = wrappedClients(layout)
      yield* openedSession(layout)
      yield* quietStep(layout, ["implement", "--waive"])
      yield* quietStep(layout, ["review", "--waive", "--attest"], {
        env: { FAKE_MESSAGE: oneFinding },
      })
      const findings = `${layout.root}/findings.md`
      yield* productionDraftAt(layout, findings, "Fix it.\n")
      yield* followedStep(
        layout,
        ["correct", "--findings", findings, "--waive", "--attest", "--follow"],
        env,
        claudeSuccess.lines,
      )
    }),
  )

/**
 * `task review` quiet, then with `--follow` between the task file and an
 * include: its `TaskReviewRecorded` alone on stdout each time. Both runs'
 * reviewers print the three lines, so the quiet run is sent the line that is
 * not UTF-8 too, and its raw file keeps it (dogfood-20 owner ruling 8).
 */
const taskReviewOutput = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const env = wrappedClients(layout)
      plantedCodexLogin(layout.state)
      yield* succeeded(layout, ["worktree", "create"])
      const words = ["task", "review", layout.taskFile]
      const quiet = yield* cli(layout, words, withHome(layout, { env }))
      const first = yield* printedTaskReview(quiet)
      expect(quiet.err).toEqual([launchingLine(first.opId)])
      rawKeepsBytes(first.files.raw.path)
      const include = `${layout.root}/include.md`
      writeFileSync(include, "Context.\n")
      const followed = yield* cli(
        layout,
        [...words, "--follow", "--include", include],
        withHome(layout, { env }),
      )
      const second = yield* printedTaskReview(followed)
      expect(followed.err).toEqual([
        launchingLine(second.opId),
        ...threeShown,
        ...codexCompletedLines,
      ])
      expect(second.opId).not.toBe(first.opId)
      rawKeepsBytes(second.files.raw.path)
    }),
  )

describe("each launch's output (dogfood-19)", () => {
  it.effect(
    "review: quiet after a quiet implement, and with --follow",
    followedReview,
    endToEndMillis,
  )
  it.effect(
    "review: quiet over a line that is not UTF-8",
    quietReview,
    endToEndMillis,
  )
  it.effect(
    "correct: quiet steps before it, and with --follow",
    followedCorrect,
    endToEndMillis,
  )
  it.effect(
    "task review: quiet, and with --follow among its includes",
    taskReviewOutput,
    endToEndMillis,
  )
})
