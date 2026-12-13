// A launch's output through the CLI's `main` for `review`, `correct` and
// `task review`, beside launch-output-steps.test.ts (dogfood-19 owner
// rulings 1 to 4; review mxaktamk-op9wq8, findings F5 and F6): with
// `--follow`, each shows a line while its client still runs, never
// collecting the stream to the client's exit; `correct` without
// `--follow` prints its result alone and only its `Launching` line,
// however many lines its client printed; and the paths of a later
// launch's result are those of its own `ReportRecorded`, with earlier
// reports already in the log.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { existsSync } from "node:fs"
import { ReportRecorded } from "../../src/domain/session-events.ts"
import type { AttemptRecorded } from "../../src/program/attempt.ts"
import { plantedCodexLogin } from "./codex-home-fixtures.ts"
import { productionDraftAt } from "./findings-draft-fixture.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { fixtureHome, withHome } from "./production-harness-home.ts"
import { loggedEvents, recorded } from "./production-harness-ledger.ts"
import {
  type CliRun,
  type Layout,
  withLayout,
} from "./production-harness-layout.ts"
import { cli, openedSession, succeeded } from "./production-harness-run.ts"
import {
  launchingLine,
  printedAttempt,
  printedTaskReview,
  rawKeepsBytes,
  watchedCli,
  wrappedClients,
} from "./launch-output-fixtures.ts"

/** A review that asks for one change, so `correct` may follow. */
const oneFinding =
  'One problem.\n\n```json\n[{"id": "F1", "severity": "major", "file": ' +
  '"a.txt", "summary": "Wrong."}]\n```\n'

/**
 * Runs `words`, which hold `--follow`, with a client that prints the first
 * of the three lines, waits until the stderr sink has seen it, and only then
 * prints the other two and exits (dogfood-20 owner ruling 8); asserts the
 * client did not time out. A launch that wrote the lines only after the
 * client's exit, or after collecting several, leaves it to time out, which
 * it records.
 */
const whileRunning = (layout: Layout, words: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const marker = `${layout.root}/seen`
    const env = {
      ...wrappedClients(layout),
      FAKE_WAIT_FOR: marker,
      HOME: fixtureHome(layout),
    }
    const run = yield* watchedCli(layout, words, {
      env,
      line: "first line",
      marker,
    })
    expect(recorded(layout, "timed-out")).toBeUndefined()
    expect(existsSync(marker)).toBe(true)
    return run
  })

/** Implement, then a review with one finding, both quiet; the findings file. */
const reviewedOnce = (layout: Layout) =>
  Effect.gen(function* () {
    yield* openedSession(layout)
    yield* succeeded(layout, ["implement", "--waive"])
    yield* succeeded(
      layout,
      ["review", "--waive", "--attest"],
      withHome(layout, { env: { FAKE_MESSAGE: oneFinding } }),
    )
    const findings = `${layout.root}/findings.md`
    return yield* productionDraftAt(layout, findings, "Fix it.\n")
  })

/**
 * Finding F6: the result's paths equal those of the one `ReportRecorded`
 * whose op is the result's, while other reports are in the log too, so
 * returning an earlier attempt's paths fails here; both files exist.
 */
const ownReportPaths = (layout: Layout, result: AttemptRecorded) =>
  Effect.gen(function* () {
    const reports = Arr.filter(
      yield* loggedEvents(layout),
      Schema.is(ReportRecorded),
    )
    const own = Arr.filter(reports, (report) => report.opId === result.opId)
    const ownPaths = Arr.map(own, pathsOf)
    const published = [result.rawPath, result.handoffPath]
    expect(Arr.length(reports)).toBeGreaterThan(1)
    expect(ownPaths).toEqual([published])
    expect(Arr.map(published, existsSync)).toEqual([true, true])
  })

/** A report's raw path and handoff path, in that order. */
const pathsOf = (report: ReportRecorded) => [report.rawPath, report.handoffPath]

/** A run's result printed alone, and only its `Launching` line on stderr. */
const quietAttempt = (run: CliRun) =>
  Effect.gen(function* () {
    const result = yield* printedAttempt(run)
    expect(run.err).toEqual([launchingLine(result.opId)])
    return result
  })

const quietCorrect = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const findings = yield* reviewedOnce(layout)
      const env = wrappedClients(layout)
      const words = ["correct", "--findings", findings, "--waive", "--attest"]
      const result = yield* quietAttempt(yield* cli(layout, words, { env }))
      yield* ownReportPaths(layout, result)
      rawKeepsBytes(result.rawPath)
    }),
  )

const reviewWhileRunning = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      yield* succeeded(layout, ["implement", "--waive"])
      const words = ["review", "--follow", "--waive", "--attest"]
      const result = yield* printedAttempt(yield* whileRunning(layout, words))
      yield* ownReportPaths(layout, result)
    }),
  )

const correctWhileRunning = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const findings = yield* reviewedOnce(layout)
      const words = ["correct", "--follow", "--findings", findings, "--waive"]
      const run = yield* whileRunning(layout, [...words, "--attest"])
      yield* ownReportPaths(layout, yield* printedAttempt(run))
    }),
  )

const taskReviewWhileRunning = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      plantedCodexLogin(layout.state)
      yield* succeeded(layout, ["worktree", "create"])
      const words = ["task", "review", "--follow", layout.taskFile]
      yield* printedTaskReview(yield* whileRunning(layout, words))
    }),
  )

describe("a later launch's output (dogfood-19)", () => {
  it.effect(
    "correct without --follow prints its result and Launching line alone",
    quietCorrect,
    endToEndMillis,
  )
  it.effect(
    "review with --follow shows a line while the client still runs",
    reviewWhileRunning,
    endToEndMillis,
  )
  it.effect(
    "correct with --follow shows a line while the client still runs",
    correctWhileRunning,
    endToEndMillis,
  )
  it.effect(
    "task review with --follow shows a line while the client still runs",
    taskReviewWhileRunning,
    endToEndMillis,
  )
})
