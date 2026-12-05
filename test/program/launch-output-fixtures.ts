// What the launch-output tests share (dogfood-19 owner rulings 1 to 4):
// fake clients that print three chosen lines, one of them not UTF-8,
// before the recorded-shape run; a CLI run whose stderr sink can signal a
// waiting client; the `Launching` line as the ruling spells it; and the
// decoders of a launch's whole stdout.
import { expect } from "@effect/vitest"
import { Array as Arr, Console, Effect, Formatter, Schema } from "effect"
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { TextEncoder } from "node:util"
import { Clients } from "../../src/domain/clients.ts"
import { TaskReviewRecorded } from "../../src/domain/events.ts"
import { main } from "../../src/facade/cli.ts"
import { AttemptRecorded } from "../../src/program/attempt.ts"
import { script } from "./production-harness-clients.ts"
import { capturing, type CliOptions } from "./production-harness-run.ts"
import { type CliRun, type Layout } from "./production-harness-layout.ts"

/** The `Launching` line of owner ruling 3, exactly as it must be printed. */
export const launchingLine = (opId: string) =>
  `{"_tag":"Launching","opId":"${opId}"}`

/** Two bytes that are not UTF-8, then a line feed. */
const undecodable = [0xff, 0xfe, 0x0a]

const utf8 = new TextEncoder()

/** The three lines the wrapped clients print first: the second is not UTF-8. */
export const threeLines = new Uint8Array([
  ...utf8.encode("first line\n"),
  ...undecodable,
  ...utf8.encode("third line\n"),
])

/**
 * The three lines as `--follow` shows them: the second as today's notice,
 * written out here so a changed or dropped notice fails.
 */
export const threeShown = [
  "first line",
  "[tarlatan: a line of 2 bytes is not valid UTF-8; the raw file keeps it]",
  "third line",
]

/** The first of {@link threeLines}, which a live run writes alone. */
const firstLine = utf8.encode("first line\n")

/** The rest of {@link threeLines}, written once the first was seen. */
const restLines = threeLines.subarray(firstLine.length)

/**
 * A wrapper around the harness's fake `name`: with `FAKE_LINES` set, a run
 * that is not a version read first prints that file's bytes. With
 * `FAKE_WAIT_FOR` set as well, it prints only the first line
 * (`$FAKE_LINES.first`), waits, at most about ten seconds, for that file to
 * exist, recording `timed-out` when it never did, and only then prints the
 * rest (`$FAKE_LINES.rest`), so a launch that holds lines back until it has
 * several never creates the file in time (dogfood-20 owner ruling 8). Then
 * it runs the fake as before.
 */
const wrapper = (name: string) =>
  [
    "#!/bin/sh",
    'if [ "$1" != "--version" ] && [ -n "$FAKE_LINES" ]; then',
    '  if [ -n "$FAKE_WAIT_FOR" ]; then',
    '    cat "$FAKE_LINES.first"',
    "    tries=0",
    '    while [ ! -e "$FAKE_WAIT_FOR" ] && [ "$tries" -lt 200 ]; do',
    "      sleep 0.05; tries=$((tries + 1))",
    "    done",
    '    if [ ! -e "$FAKE_WAIT_FOR" ]; then',
    '      echo timed-out > "$FAKE_RECORD/timed-out"',
    "    fi",
    '    cat "$FAKE_LINES.rest"',
    "  else",
    '    cat "$FAKE_LINES"',
    "  fi",
    "fi",
    `exec "$(dirname "$0")/${name}-fake" "$@"`,
  ].join("\n")

/**
 * Wraps the layout's fake `claude` and `codex` (see {@link wrapper}) and
 * writes {@link threeLines} to a file, and its first line and the rest to
 * two more; returns the environment that makes a launch print them.
 */
export const wrappedClients = (layout: Layout) => {
  Arr.forEach([Clients.Claude, Clients.Codex], (name) => {
    renameSync(`${layout.bin}/${name}`, `${layout.bin}/${name}-fake`)
    script(`${layout.bin}/${name}`, wrapper(name))
  })
  const lines = `${layout.root}/three-lines`
  writeFileSync(lines, threeLines)
  writeFileSync(`${lines}.first`, firstLine)
  writeFileSync(`${lines}.rest`, restLines)
  return { FAKE_LINES: lines }
}

/**
 * Runs `main` as the harness's `cli` does, with a stderr sink that creates
 * `marker` when it receives `line`, so a client waiting on `marker` exits
 * only once the line reached the sink.
 */
export const watchedCli = (
  layout: Layout,
  words: ReadonlyArray<string>,
  options: CliOptions & { readonly line: string; readonly marker: string },
) =>
  Effect.gen(function* () {
    const out: Array<string> = []
    const err: Array<string> = []
    const console = capturing(out, err, (line) => {
      if (line === options.line) writeFileSync(options.marker, "")
    })
    const environment = {
      PATH: `${layout.bin}:/usr/bin:/bin`,
      FAKE_RECORD: layout.record,
      ...options.env,
    }
    const argv = ["--config", layout.configPath, ...words]
    const status = yield* Effect.provideService(
      main(argv, environment),
      Console.Console,
      console,
    )
    return { status, out, err } satisfies CliRun
  })

/** The indent of the printer's JSON, in spaces (owner ruling 1). */
const printerIndent = 2

/**
 * A launch's whole stdout decoded by `schema`, after asserting it is exactly
 * the value's encoding laid out with two-space indentation, so compact JSON
 * or another indent fails.
 */
const printedAs =
  <A, I>(schema: Schema.Codec<A, I>) =>
  (run: CliRun) =>
    Effect.gen(function* () {
      expect(run.status).toBe(0)
      expect(run.out).toHaveLength(1)
      const stdout = Arr.join(run.out, "\n")
      const value = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(schema),
      )(stdout)
      const encoded = yield* Schema.encodeEffect(schema)(value)
      expect(stdout).toBe(
        Formatter.formatJson(encoded, { space: printerIndent }),
      )
      return value
    })

/** A launch's whole stdout decoded as one two-space `AttemptRecorded`. */
export const printedAttempt = printedAs(AttemptRecorded)

/** A task review's whole stdout decoded as one `TaskReviewRecorded`. */
export const printedTaskReview = printedAs(TaskReviewRecorded)

/**
 * Asserts that `rawPath`, as published, begins with {@link threeLines}'
 * original bytes, the undecodable line included.
 */
export const rawKeepsBytes = (rawPath: string) => {
  expect(existsSync(rawPath)).toBe(true)
  const raw = readFileSync(rawPath)
  expect(Array.from(raw.subarray(0, threeLines.length))).toEqual(
    Array.from(threeLines),
  )
}
