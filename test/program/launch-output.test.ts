// A launch's output through the CLI's `main` (dogfood-19 owner rulings 1
// to 4), for `implement`: stdout is exactly one `AttemptRecorded`, whose
// `rawPath` and `handoffPath` are those of its own `ReportRecorded`, both
// published; stderr holds one `Launching` line naming the result's op and
// none of the client's lines; with `--follow` stderr holds that line, then
// every line of the stream in order, the one that is not UTF-8 shown as
// today's notice, while the raw file keeps its bytes; and each line
// reaches stderr while the client still runs, never collected to its end.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { existsSync } from "node:fs"
import { ReportRecorded } from "../../src/domain/session-events.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { loggedEvents, recorded } from "./production-harness-ledger.ts"
import { withLayout } from "./production-harness-layout.ts"
import { cli, openedSession } from "./production-harness-run.ts"
import {
  launchingLine,
  printedAttempt,
  rawKeepsBytes,
  threeShown,
  watchedCli,
  wrappedClients,
} from "./launch-output-fixtures.ts"

/**
 * Finding F5 and F8: without `--follow`, stdout decodes whole as one
 * `AttemptRecorded`, stderr is the one `Launching` line of its op, and
 * the result's paths are its own report's, both published, the raw one
 * not the `.streaming` file.
 */
const quietImplement = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const env = wrappedClients(layout)
      yield* openedSession(layout)
      const run = yield* cli(layout, ["implement", "--waive"], { env })
      const result = yield* printedAttempt(run)
      expect(run.err).toEqual([launchingLine(result.opId)])
      const reports = Arr.filter(
        yield* loggedEvents(layout),
        Schema.is(ReportRecorded),
      )
      const own = Arr.filter(reports, (report) => report.opId === result.opId)
      expect(own).toHaveLength(1)
      expect([result.rawPath, result.handoffPath]).toEqual([
        own[0]?.rawPath,
        own[0]?.handoffPath,
      ])
      expect(result.rawPath.endsWith(".streaming")).toBe(false)
      expect(result.rawPath).not.toBe(result.handoffPath)
      expect(existsSync(result.handoffPath)).toBe(true)
      rawKeepsBytes(result.rawPath)
    }),
  )

/**
 * With `--follow`, stdout is unchanged and stderr holds the `Launching`
 * line, then the stream line by line with the notice, compared entry by
 * entry; the raw file keeps the undecodable line's bytes.
 */
const followedImplement = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const env = wrappedClients(layout)
      yield* openedSession(layout)
      const words = ["implement", "--follow", "--waive"]
      const run = yield* cli(layout, words, { env })
      const result = yield* printedAttempt(run)
      expect(run.err).toEqual([
        launchingLine(result.opId),
        ...threeShown,
        ...claudeSuccess.lines,
      ])
      rawKeepsBytes(result.rawPath)
    }),
  )

/**
 * Finding F5: the client prints one line, then waits until the stderr
 * sink received it before it exits. A launch that collected the lines and
 * wrote them after the exit leaves the client to time out, which it
 * records.
 */
const eachLineAsItArrives = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const marker = `${layout.root}/seen`
      const env = { ...wrappedClients(layout), FAKE_WAIT_FOR: marker }
      yield* openedSession(layout)
      const words = ["implement", "--waive", "--follow"]
      const run = yield* watchedCli(layout, words, {
        env,
        line: "first line",
        marker,
      })
      yield* printedAttempt(run)
      expect(recorded(layout, "timed-out")).toBeUndefined()
      expect(existsSync(marker)).toBe(true)
    }),
  )

describe("implement's output (dogfood-19)", () => {
  it.effect(
    "prints one AttemptRecorded with its report's paths, and only the " +
      "Launching line on stderr",
    quietImplement,
    endToEndMillis,
  )
  it.effect(
    "with --follow shows the stream on stderr after the Launching line",
    followedImplement,
    endToEndMillis,
  )
  it.effect(
    "with --follow shows a line while the client still runs",
    eachLineAsItArrives,
    endToEndMillis,
  )
})
