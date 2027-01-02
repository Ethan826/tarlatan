// Test helper for dogfood-32 ruling 4's CLI tests: a reviewer's final
// message holding the incomplete marker with a 400-character reason whose
// characters vary, so a prefix of the wrong length shows; the fake
// clients that answer with it, cleanly or after a failure of their own;
// a CLI run that keeps stdout's and stderr's lines in one order (as
// model-refused-cli.test.ts keeps them); and the notice's assertions.
import { expect } from "@effect/vitest"
import { Array as Arr, Console, Effect, String as Str } from "effect"
import { readFileSync } from "node:fs"
import { main } from "../../src/facade/cli.ts"
import { claudeReview } from "../fixtures/clients/claude-review.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import { codexCompletedLines } from "../fixtures/clients/codex-events.ts"
import { fakeClaude, fakeCodex, printed } from "./production-harness-clients.ts"
import { fixtureHome } from "./production-harness-home.ts"
import type { CliRun, Layout } from "./production-harness-layout.ts"
import { openedSession, succeeded } from "./production-harness-run.ts"
import { printedAttempt, printedTaskReview } from "./launch-output-fixtures.ts"

/** A 400-character reason, ten characters per step, no two steps alike. */
export const longReason = Arr.join(
  Arr.makeBy(40, (step) => `r${String(step).padStart(3, "0")}-abcde`),
  "",
)

/** The reason's first 300 characters, which the notice shows. */
export const shownReason = longReason.slice(0, 300)

/** The reason's first 301 characters, which the notice must not hold. */
export const overlongReason = longReason.slice(0, 301)

/** The marker line with the long reason. */
const marker = `Review incomplete: ${longReason}`

/** A stopped review whose block holds no findings. */
export const stoppedMessage =
  "I read three files before a cache write was refused.\n\n" +
  `${marker}\n` +
  "```json\n[]\n```\n"

/** The marker inside a fence, then an empty block: no marker. */
export const fencedMessage =
  "The brief says:\n\n```text\n" +
  `${marker}\n` +
  "```\n\nThe change does what the task asks.\n\n```json\n[]\n```\n"

/** The marker quoted, then an empty block: a marker since 0.3.19. */
export const quotedMessage =
  "The brief says:\n\n" +
  `> ${marker}\n\n` +
  "The change does what the task asks.\n\n```json\n[]\n```\n"

/** A review that requests a change, with no marker. */
export const findingMessage =
  "One problem.\n\n```json\n" +
  '[{"id": "F1", "severity": "major", "file": "greeting.txt", ' +
  '"summary": "The greeting lacks a name."}]\n```\n'

/** Codex's lines with one line that is not JSON: a malformed stream. */
export const malformedCodex = fakeCodex.replace(
  printed(codexCompletedLines),
  printed([...codexCompletedLines, "this line is not JSON"]),
)

/** The fake `codex`, killing itself with SIGKILL after its output. */
export const crashingCodex = `${fakeCodex}\nkill -9 $$\n`

/** Codex's captured usage-limit stream. */
const usageLimitLines = Arr.filter(
  Str.split(
    readFileSync("test/fixtures/clients/codex-usage-limit.jsonl", "utf8"),
    "\n",
  ),
  Str.isNonEmpty,
)

/** The fake `codex`, cut off by its usage limit and exiting 1. */
export const limitedCodex = fakeCodex.replace(
  printed(codexCompletedLines),
  `${printed(usageLimitLines)}exit 1\n`,
)

/** The fake `claude`, answering as a reviewer whose final message is `text`. */
export const claudeReviewing = (text: string) =>
  fakeClaude.replace(
    printed(claudeSuccess.lines),
    printed(claudeReview(text).lines),
  )

/** A CLI run with stdout's and stderr's lines also kept in one order. */
export interface OrderedRun extends CliRun {
  readonly order: ReadonlyArray<string>
}

/** A console method that does nothing. */
const ignored = () => undefined

/** Each argument as text, joined by spaces, as the console prints them. */
const lineOf = (args: ReadonlyArray<unknown>) => args.map(String).join(" ")

/**
 * A console keeping stdout's lines in `out`, stderr's in `err`, and both,
 * each marked with its stream, in `order`.
 */
const orderedConsole = (
  out: Array<string>,
  err: Array<string>,
  order: Array<string>,
): Console.Console => ({
  assert: ignored,
  clear: ignored,
  count: ignored,
  countReset: ignored,
  debug: ignored,
  dir: ignored,
  dirxml: ignored,
  group: ignored,
  groupCollapsed: ignored,
  groupEnd: ignored,
  info: ignored,
  table: ignored,
  time: ignored,
  timeEnd: ignored,
  timeLog: ignored,
  trace: ignored,
  warn: ignored,
  log: (...args: ReadonlyArray<unknown>) => {
    out.push(lineOf(args))
    order.push(`out ${lineOf(args)}`)
  },
  error: (...args: ReadonlyArray<unknown>) => {
    err.push(lineOf(args))
    order.push(`err ${lineOf(args)}`)
  },
})

/**
 * Runs `words` as the CLI does, with `env` and the layout's own `HOME`
 * added (a Codex review reaches the scratch directory; dogfood-33),
 * keeping the order.
 */
export const orderedCli = (
  layout: Layout,
  words: ReadonlyArray<string>,
  env: Readonly<Record<string, string>> = {},
) =>
  Effect.gen(function* () {
    const out: Array<string> = []
    const err: Array<string> = []
    const order: Array<string> = []
    const status = yield* Effect.provideService(
      main(["--config", layout.configPath, ...words], {
        PATH: `${layout.bin}:/usr/bin:/bin`,
        FAKE_RECORD: layout.record,
        HOME: fixtureHome(layout),
        ...env,
      }),
      Console.Console,
      orderedConsole(out, err, order),
    )
    return { status, out, err, order } satisfies OrderedRun
  })

/** The stderr lines that quote the reason. */
export const reasonLines = (run: CliRun) =>
  Arr.filter(run.err, Str.includes(longReason.slice(0, 20)))

/**
 * Asserts the notice: exactly one stderr line quotes the reason, it holds
 * the reason's first 300 characters and not the 301st, every part of
 * `recovery`, and it comes after stdout's result, last.
 */
export const noticedAfterResult = (
  run: OrderedRun,
  recovery: ReadonlyArray<string>,
) => {
  const lines = reasonLines(run)
  expect(lines).toHaveLength(1)
  const [notice = ""] = lines
  expect(notice).toContain(shownReason)
  expect(notice).not.toContain(overlongReason)
  expect(notice).not.toContain("\n")
  expect(notice).toContain("To complete the review")
  recovery.forEach((part) => {
    expect(notice).toContain(part)
  })
  expect(run.out.join("\n")).not.toContain(longReason.slice(0, 20))
  expect(run.order.at(-1)).toBe(`err ${notice}`)
  const resultAt = run.order.findIndex((line) => line.startsWith("out "))
  expect(resultAt).toBeGreaterThanOrEqual(0)
  expect(resultAt).toBeLessThan(run.order.length - 1)
}

/** Asserts that no stderr line quotes the reason or gives a recovery. */
export const unnoticed = (run: CliRun) => {
  expect(reasonLines(run)).toEqual([])
  expect(run.err.join("\n")).not.toContain("To complete the review")
}

/** The words of a session review. */
export const review = ["review", "--waive", "--attest"]

/** Opens a session, implements, and returns the implement's op id. */
export const implemented = (layout: Layout) =>
  Effect.gen(function* () {
    yield* openedSession(layout)
    const run = yield* succeeded(layout, ["implement", "--waive"])
    return (yield* printedAttempt(run)).opId
  })

/**
 * Opens a session and runs a task review whose final message is
 * `message`; returns the ordered run and the printed record.
 */
export const taskReviewed = (layout: Layout, message: string) =>
  Effect.gen(function* () {
    yield* openedSession(layout)
    const words = ["task", "review", layout.taskFile]
    const run = yield* orderedCli(layout, words, { FAKE_MESSAGE: message })
    return { run, recorded: yield* printedTaskReview(run) }
  })
