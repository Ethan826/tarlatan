// `tarlatan next --json` with no project log, through the CLI's `main`
// (dogfood-19 owner ruling 6; finding F10): for a state directory that
// does not exist and for one that exists with no log, it exits 0, writes
// nothing to stderr, creates nothing, and reports the missing log's paths
// with exactly one judged command, `task ruling add`, the command that can
// create the log, allowed. The text form is the golden that next.test.ts
// checks for both directories.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Console, Effect, Schema } from "effect"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import {
  JudgedCommand,
  NextAllowed,
  NextStateMissing,
} from "../../src/domain/next.ts"
import { AddTaskRuling } from "../../src/domain/session-commands.ts"
import { main } from "../../src/facade/cli.ts"
import { NextReportJson } from "../../src/format/next.ts"
import { capturing } from "../program/production-harness-run.ts"
import { endToEndMillis, pins } from "../program/production-harness-clients.ts"
import { filesOf } from "./state-snapshot.ts"

/** An environment in which no client binary can be found. */
const noClients = { PATH: "/nonexistent-tarlatan-path" }

/** Writes a configuration whose state directory is `<dir>/state`. */
const configIn = (dir: string) => {
  const path = `${dir}/tarlatan.json`
  const config = {
    projectId: "alpha",
    stateDir: `${dir}/state`,
    ownerCheckout: `${dir}/owner`,
    supervisor: { path: `${dir}/supervisor`, name: "alpha" },
    ledgerDir: `${dir}/ledger`,
    attributeAllowance: { rootLines: [] },
    pins,
  }
  writeFileSync(path, JSON.stringify(config))
  return path
}

const withDirectory = <A, E>(use: (dir: string) => Effect.Effect<A, E>) =>
  Effect.acquireUseRelease(
    Effect.sync(() => realpathSync(mkdtempSync(`${tmpdir()}/tarlatan-next-`))),
    use,
    (dir) =>
      Effect.sync(() => {
        rmSync(dir, { recursive: true, force: true })
      }),
  )

/** Runs `next --json` through `main`, keeping what it prints. */
const jsonRun = (config: string) =>
  Effect.gen(function* () {
    const out: Array<string> = []
    const err: Array<string> = []
    const status = yield* Effect.provideService(
      main(["--config", config, "next", "--json"], noClients),
      Console.Console,
      capturing(out, err),
    )
    return { status, text: Arr.join(out, "\n"), err }
  })

/**
 * Runs `next --json` over `dir`, with its state directory made first when
 * `made`, and checks the report and that nothing was created.
 */
const missingReport = (made: boolean) => (dir: string) =>
  Effect.gen(function* () {
    if (made) mkdirSync(`${dir}/state`)
    const config = configIn(dir)
    const before = filesOf(dir)
    const run = yield* jsonRun(config)
    expect([run.status, run.err]).toEqual([0, []])
    const report = yield* Schema.decodeUnknownEffect(
      Schema.fromJsonString(NextReportJson),
    )(run.text)
    expect(report).toEqual(
      new NextStateMissing({
        stateDir: `${dir}/state`,
        logPath: `${dir}/state/log.sqlite`,
        lines: [
          new JudgedCommand({
            command: new AddTaskRuling(),
            verdict: new NextAllowed(),
          }),
        ],
      }),
    )
    expect(filesOf(dir)).toEqual(before)
    expect(existsSync(`${dir}/state`)).toBe(made)
  })

describe("tarlatan next --json with no project log", () => {
  it.live(
    "lists task ruling add alone when the state directory does not exist",
    () => withDirectory(missingReport(false)),
    endToEndMillis,
  )
  it.live(
    "lists task ruling add alone when the state directory has no log",
    () => withDirectory(missingReport(true)),
    endToEndMillis,
  )
})
