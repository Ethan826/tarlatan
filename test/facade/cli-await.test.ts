// `await [<opId>] [--timeout <seconds>]` (dogfood-21 owner ruling 5): each
// accepted form parses to its op id and timeout; a timeout that is not a
// count from 1 to 604,800 without a sign or a leading zero, a missing
// value, a repeated flag, `--follow`, an unknown flag or a second op id is
// a usage error, exit 2 with stdout empty, each one also run through
// `main`; and an `await` that fails under a valid configuration exits 1
// with stdout empty and its typed failure on stderr, the first log read's
// own failure included.
import { describe, expect, it } from "@effect/vitest"
import { Console, Effect, Option, Result } from "effect"
import { mkdirSync } from "node:fs"
import { LogPosition } from "../../src/domain/events.ts"
import { OpId } from "../../src/domain/ids.ts"
import { parseArguments } from "../../src/facade/cli-arguments.ts"
import { AwaitOperation } from "../../src/facade/cli-commands.ts"
import { main } from "../../src/facade/cli.ts"
import { openProjectLog } from "../../src/runtime/project-log.ts"
import { opened } from "../features/session-fixtures.ts"
import { capturing } from "../program/production-harness-run.ts"
import { rawExec } from "../runtime/store-version-fixtures.ts"
import { config, refused } from "./cli-fixtures.ts"
import { configIn, withDirectory } from "./status-read-only-fixtures.ts"

/** How long the log here waits for a lock, in milliseconds. */
const busyMillis = 50

/** The command `await` with `words` parses to. */
const parsed = (...words: ReadonlyArray<string>) =>
  Result.map(
    parseArguments([...config, "await", ...words]),
    (invocation) => invocation.command,
  )

/** The command for `opId` and `timeoutSeconds`, each given or not. */
const command = (opId: Option.Option<string>, timeout: Option.Option<number>) =>
  Result.succeed(
    new AwaitOperation({
      opId: Option.map(opId, (id) => OpId.make(id)),
      timeoutSeconds: timeout,
    }),
  )

/** Runs `main` with `await` and `words`, keeping what it prints. */
const run = (configPath: string, ...words: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const out: Array<string> = []
    const err: Array<string> = []
    const status = yield* Effect.provideService(
      main(["--config", configPath, "await", ...words], {}),
      Console.Console,
      capturing(out, err),
    )
    return { status, out, err }
  })

describe("await's arguments", () => {
  it("parses await alone", () => {
    expect(parsed()).toEqual(command(Option.none(), Option.none()))
  })

  it("parses an op id", () => {
    expect(parsed("op-1")).toEqual(command(Option.some("op-1"), Option.none()))
  })

  it("parses a timeout", () => {
    expect(parsed("--timeout", "5")).toEqual(
      command(Option.none(), Option.some(5)),
    )
  })

  it("parses an op id then a timeout", () => {
    expect(parsed("op-1", "--timeout", "5")).toEqual(
      command(Option.some("op-1"), Option.some(5)),
    )
  })

  it("parses the longest timeout before an op id", () => {
    expect(parsed("--timeout", "604800", "op-1")).toEqual(
      command(Option.some("op-1"), Option.some(604_800)),
    )
  })

  it("refuses a timeout of 0, -1, 1.5, 05, x or 604801", () => {
    for (const value of ["0", "-1", "1.5", "05", "x", "604801"])
      refused(...config, "await", "--timeout", value)
  })

  it("refuses a timeout with no value", () => {
    refused(...config, "await", "--timeout")
    refused(...config, "await", "op-1", "--timeout")
  })

  it("refuses a timeout given twice, whatever the values", () => {
    refused(...config, "await", "--timeout", "5", "--timeout", "6")
    refused(...config, "await", "--timeout", "5", "--timeout", "5")
  })

  it("refuses --follow, an unknown flag and a second op id", () => {
    refused(...config, "await", "--follow")
    refused(...config, "await", "op-1", "--json")
    refused(...config, "await", "op-1", "op-2")
  })
})

/** Every malformed `await` the parser tests refuse, as `main`'s words. */
const malformed: ReadonlyArray<ReadonlyArray<string>> = [
  ...["0", "-1", "1.5", "05", "x", "604801"].map((value) => [
    "--timeout",
    value,
  ]),
  ["--timeout"],
  ["op-1", "--timeout"],
  ["--timeout", "5", "--timeout", "6"],
  ["--timeout", "5", "--timeout", "5"],
  ["--follow"],
  ["op-1", "--json"],
  ["op-1", "op-2"],
]

/**
 * A valid configuration whose state directory holds a log with one
 * session opened and no operation, so `await op-9` names nothing.
 */
const loggedState = (dir: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      mkdirSync(`${dir}/state`)
      const log = yield* openProjectLog(`${dir}/state/log.sqlite`, busyMillis)
      yield* log.append(LogPosition.make(0), [opened()])
      return configIn(dir, `${dir}/state`)
    }),
  )

/** `await op-9` over `dir`'s log: exit 1, stdout empty, the failure. */
const notFoundPrinted = (dir: string) =>
  Effect.gen(function* () {
    const result = yield* run(yield* loggedState(dir), "op-9")
    expect(result.status).toBe(1)
    expect(result.out).toEqual([])
    expect(result.err).toHaveLength(1)
    expect(JSON.parse(result.err.join("\n"))).toMatchObject({
      _tag: "AwaitOpNotFound",
      opId: "op-9",
    })
  })

/**
 * `await op-1` over a log whose second row is no event, so the first log
 * read fails to decode: exit 1, stdout empty, and that read's own
 * `ProjectLogError` on stderr, not a failure of `await`'s making.
 */
const firstReadFailurePrinted = (dir: string) =>
  Effect.gen(function* () {
    const configPath = yield* loggedState(dir)
    yield* rawExec(
      `${dir}/state/log.sqlite`,
      "INSERT INTO events (position, body) VALUES (2, 'not an event')",
    )
    const result = yield* run(configPath, "op-1")
    expect(result.status).toBe(1)
    expect(result.out).toEqual([])
    expect(result.err).toHaveLength(1)
    const printed: unknown = JSON.parse(result.err.join("\n"))
    expect(printed).toMatchObject({ _tag: "ProjectLogError" })
    expect(printed).toHaveProperty("reason", expect.stringMatching(/^decode: /))
  })

describe("await through the facade", () => {
  it.effect("exits 2 with stdout empty on every usage error", () =>
    Effect.gen(function* () {
      for (const words of malformed) {
        const result = yield* run("/etc/tarlatan.json", ...words)
        expect([words, result.status]).toEqual([words, 2])
        expect(result.out).toEqual([])
        expect(result.err.join("\n")).toContain("usage:")
      }
    }),
  )

  it.effect("exits 1 with stdout empty and its failure on stderr", () =>
    withDirectory(notFoundPrinted),
  )

  it.effect("exits 1 with stdout empty when its first log read fails", () =>
    withDirectory(firstReadFailurePrinted),
  )
})
