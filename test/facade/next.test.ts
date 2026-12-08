// `tarlatan next` through the CLI's `main` (dogfood-14 owner rulings 1 and
// 5), as the owner runs it, with a PATH that names no directory, so no
// client binary runs. A missing state prints the golden text, exits 0 and
// creates nothing; an existing state keeps every byte, time and entry of
// its directory and of the shared ledger's, for the text and for
// `--json`; `--json` decodes through `NextReport`'s schema and renders to
// the same text, which holds no escape character; `next` answers while a
// child process holds the project lock; and a log that is not a database
// exits 1, as `status` does.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Console, Effect, Schema, String as Str } from "effect"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { Clients } from "../../src/domain/clients.ts"
import { HoldCreated, LogPosition } from "../../src/domain/events.ts"
import { Failure } from "../../src/domain/holds.ts"
import { OpId } from "../../src/domain/ids.ts"
import { Unclassified } from "../../src/domain/outcomes.ts"
import { Windows } from "../../src/domain/window.ts"
import { main } from "../../src/facade/cli.ts"
import { NextReportJson, renderNext } from "../../src/format/next.ts"
import { productionNext } from "../../src/program/production-status.ts"
import { openLedger } from "../../src/runtime/ledger-sqlite.ts"
import { openProjectLog } from "../../src/runtime/project-log.ts"
import { capturing } from "../program/production-harness-run.ts"
import { endToEndMillis } from "../program/production-harness-clients.ts"
import { reading } from "../program/session-harness-constants.ts"
import { childMillis, startChild } from "../runtime/child-process.ts"
import { filesOf } from "./state-snapshot.ts"

/** An environment in which no client binary can be found. */
const noClients = { PATH: "/nonexistent-tarlatan-path" }

/** How long the stores here wait for a lock, in milliseconds. */
const busyMillis = 50

/** The exit status of a command that failed. */
const failedStatus = 1

/** The escape character, which no line of the text may hold. */
const escape = String.fromCharCode(27)

/** Writes a configuration file whose state directory is `<dir>/state`, and
 * returns its path. */
const configIn = (dir: string) => {
  const path = `${dir}/tarlatan.json`
  const config = {
    projectId: "alpha",
    stateDir: `${dir}/state`,
    ownerCheckout: `${dir}/owner`,
    supervisor: { path: `${dir}/supervisor`, name: "alpha" },
    ledgerDir: `${dir}/ledger`,
    attributeAllowance: { rootLines: [] },
    pins: {
      [Clients.Claude]: "2.1.328 (Claude Code)",
      [Clients.Codex]: "codex-cli 0.170.0",
    },
  }
  writeFileSync(path, JSON.stringify(config))
  return path
}

/** A state directory whose log holds a failure hold, and the shared ledger with
 * two readings. */
const existingState = (dir: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      mkdirSync(`${dir}/state`)
      mkdirSync(`${dir}/ledger`)
      const log = yield* openProjectLog(`${dir}/state/log.sqlite`, busyMillis)
      const hold = new Failure({
        opId: OpId.make("op-0"),
        outcome: new Unclassified(),
      })
      yield* log.append(LogPosition.make(0), [new HoldCreated({ hold })])
      const ledger = yield* openLedger(
        `${dir}/ledger/ledger.sqlite`,
        busyMillis,
      )
      yield* ledger.transact((tx) =>
        tx.append([reading(Windows.FiveHour), reading(Windows.Weekly)]),
      )
    }),
  )

const withDirectory = <A, E, R>(use: (dir: string) => Effect.Effect<A, E, R>) =>
  Effect.acquireUseRelease(
    Effect.sync(() => realpathSync(mkdtempSync(`${tmpdir()}/tarlatan-next-`))),
    use,
    (dir) =>
      Effect.sync(() => {
        rmSync(dir, { recursive: true, force: true })
      }),
  )

/** Runs `next` with `words` after it through `main`, keeping what it prints. */
const nextRun = (config: string, words: ReadonlyArray<string> = []) =>
  Effect.gen(function* () {
    const out: Array<string> = []
    const err: Array<string> = []
    const status = yield* Effect.provideService(
      main(["--config", config, "next", ...words], noClients),
      Console.Console,
      capturing(out, err),
    )
    return { status, text: Arr.join(out, "\n"), err }
  })

const missingStateGolden = (dir: string) =>
  Effect.gen(function* () {
    mkdirSync(`${dir}/state`)
    const config = configIn(dir)
    const before = filesOf(dir)
    const run = yield* nextRun(config)
    expect([run.status, run.err]).toEqual([0, []])
    const golden = readFileSync(
      `${import.meta.dirname}/../fixtures/next/state-missing.txt`,
      "utf8",
    )
    expect(Str.replaceAll(dir, "<dir>")(`${run.text}\n`)).toBe(golden)
    expect(readdirSync(`${dir}/state`)).toEqual([])
    expect(filesOf(dir)).toEqual(before)
  })

/**
 * The configured state directory absent altogether (review 4 F2): the
 * same golden text, and the directory is still absent after, so a `next`
 * that created it only when missing fails here.
 */
const absentStateDirectory = (dir: string) =>
  Effect.gen(function* () {
    const config = configIn(dir)
    const before = filesOf(dir)
    const run = yield* nextRun(config)
    expect([run.status, run.err]).toEqual([0, []])
    const golden = readFileSync(
      `${import.meta.dirname}/../fixtures/next/state-missing.txt`,
      "utf8",
    )
    expect(Str.replaceAll(dir, "<dir>")(`${run.text}\n`)).toBe(golden)
    expect(existsSync(`${dir}/state`)).toBe(false)
    expect(filesOf(dir)).toEqual(before)
  })

const existingStateUnchanged = (dir: string) =>
  Effect.gen(function* () {
    yield* existingState(dir)
    const config = configIn(dir)
    const before = [filesOf(`${dir}/state`), filesOf(`${dir}/ledger`)]
    expect((yield* nextRun(config)).status).toBe(0)
    expect((yield* nextRun(config, ["--json"])).status).toBe(0)
    expect([filesOf(`${dir}/state`), filesOf(`${dir}/ledger`)]).toEqual(before)
  })

const jsonDecodes = (dir: string) =>
  Effect.gen(function* () {
    yield* existingState(dir)
    const config = configIn(dir)
    const text = yield* nextRun(config)
    const json = yield* nextRun(config, ["--json"])
    expect([text.status, json.status]).toEqual([0, 0])
    const decoded = yield* Schema.decodeUnknownEffect(
      Schema.fromJsonString(NextReportJson),
    )(json.text)
    expect(decoded).toEqual(
      yield* Effect.scoped(productionNext(config, noClients)),
    )
    expect(renderNext(decoded)).toBe(text.text)
    expect(text.text).toContain(
      "judged presuming the lock, --attest, setup, settling, file reads, " +
        "preparation and admission; the snapshot checks undecided",
    )
    expect(text.text.includes(escape)).toBe(false)
    expect(json.text).toContain('"NextRefused"')
  })

const answersUnderProjectLock = (dir: string) =>
  Effect.gen(function* () {
    yield* existingState(dir)
    const config = configIn(dir)
    yield* startChild(
      "hold-lock.ts",
      `${dir}/state/lock.sqlite`,
      `${dir}/ready`,
    )
    const run = yield* nextRun(config)
    expect([run.status, run.err]).toEqual([0, []])
    expect(run.text).toContain("state: NoSession")
  })

const unreadableLogFails = (dir: string) =>
  Effect.gen(function* () {
    mkdirSync(`${dir}/state`)
    writeFileSync(
      `${dir}/state/log.sqlite`,
      "this is not a database, only text long enough to be read as one",
    )
    const run = yield* nextRun(configIn(dir))
    expect(run.status).toBe(failedStatus)
    expect(run.text).toBe("")
    expect(existsSync(`${dir}/state/log.sqlite`)).toBe(true)
  })

describe("tarlatan next", () => {
  it.live(
    "prints the missing state's text, exits 0 and creates nothing",
    () => withDirectory(missingStateGolden),
    endToEndMillis,
  )
  it.live(
    "prints the missing state's text with the state directory absent, and " +
      "leaves it absent",
    () => withDirectory(absentStateDirectory),
    endToEndMillis,
  )
  it.live(
    "leaves an existing state's files and the ledger's as they were, for " +
      "text and --json",
    () => withDirectory(existingStateUnchanged),
    endToEndMillis,
  )
  it.live(
    "prints --json that decodes through NextReport and renders to the same " +
      "text, with no escape character",
    () => withDirectory(jsonDecodes),
    endToEndMillis,
  )
  it.live(
    "answers while a child process holds the project lock",
    () => Effect.scoped(withDirectory(answersUnderProjectLock)),
    childMillis,
  )
  it.live(
    "exits 1 when the log cannot be read",
    () => withDirectory(unreadableLogFails),
    endToEndMillis,
  )
})
