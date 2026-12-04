// `task ruling add` through the CLI's `main` over its own production
// construction (dogfood-18 owner ruling 1): it opens the log and the lock
// and never the shared ledger or git's HOME, so a ledger that is not a
// database and a git home that every git command refuses do not stop it;
// accepted text is recorded exactly, whitespace and line breaks included;
// the parser refuses an empty or blank text, a missing or repeated
// single-valued flag, a malformed
// task ruling id and a malformed `--settles` reference with status 2, and
// accepts repeated `--settles`; a missing task path and a directory fail
// with status 1; and no refusal changes the project log or the shared
// ledger, each checked after each refusal.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Result, Schema } from "effect"
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { TaskRulingAdded } from "../../src/domain/events.ts"
import { OpId, TaskRulingId } from "../../src/domain/ids.ts"
import {
  parseArguments,
  RecordTaskRuling,
  usage,
} from "../../src/facade/cli-arguments.ts"
import { cli, failureTag, succeeded } from "./production-harness-run.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { type Layout, withLayout } from "./production-harness-layout.ts"
import {
  ledgerPath,
  ledgerRowsAt,
  loggedEvents,
} from "./production-harness-ledger.ts"

/** The exit status of a usage error. */
const usageStatus = 2

const rulingWords = (...rest: ReadonlyArray<string>) => [
  "task",
  "ruling",
  "add",
  ...rest,
]

const addedPastLedgerAndHome = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* succeeded(layout, ["worktree", "create"])
      writeFileSync(ledgerPath(layout), "not a database")
      writeFileSync(`${layout.state}/git-home/planted`, "x")
      const refused = yield* cli(layout, [
        "session",
        "open",
        "--tranche",
        "t-1",
        "--task",
        layout.taskFile,
      ])
      expect(failureTag(refused)).toBe("GitHomeRefused")
      const run = yield* succeeded(
        layout,
        rulingWords("--task", layout.taskFile, "--text", "Keep it short."),
      )
      expect(run.out.join("\n")).toContain('"_tag": "TaskRulingAdded"')
      expect(run.out.join("\n")).toContain('"rulingId": "T1"')
    }),
  )

/**
 * Finding F4 of review mx91aujk-ihnyle: accepted text is kept exactly.
 * A multiline argument with leading and trailing whitespace, inner blank
 * lines and indentation is recorded byte for byte in the persisted
 * `TaskRulingAdded`; trimming it, or any line of it, fails here.
 */
const untrimmedText = "  \n\tKeep it short.\n\n  Second line, indented.  \n\n"

const textKeptExactly = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* succeeded(
        layout,
        rulingWords("--task", layout.taskFile, "--text", untrimmedText),
      )
      const added = Arr.filter(
        yield* loggedEvents(layout),
        Schema.is(TaskRulingAdded),
      )
      expect(Arr.map(added, (event) => [event.rulingId, event.text])).toEqual([
        [TaskRulingId.make("T1"), untrimmedText],
      ])
    }),
  )

const usageRefusals = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const task = ["--task", layout.taskFile]
      const text = ["--text", "Rule."]
      const malformed = [
        [...text],
        [...task],
        [...task, "--text", ""],
        [...task, "--text", "  \n"],
        [...task, ...task, ...text],
        [...task, ...text, ...text],
        [...task, ...text, "--supersedes", "T1", "--supersedes", "T2"],
        [...task, ...text, "--supersedes", "R1"],
        [...task, ...text, "--supersedes", "T01"],
        [...task, ...text, "--settles", "F2"],
        [...task, ...text, "--settles", "x"],
        [...task, ...text, "--settles", "op-1:"],
        [...task, ...text, "--settles"],
        [...task, ...text, "--note", "x"],
      ]
      const runs = yield* Effect.forEach(malformed, (words) =>
        cli(layout, rulingWords(...words)),
      )
      expect(Arr.map(runs, (run) => run.status)).toEqual(
        Arr.map(malformed, () => usageStatus),
      )
      expect(existsSync(`${layout.state}/log.sqlite`)).toBe(false)
    }),
  )

/**
 * Both logs of `layout`: the project log's events and the shared ledger's
 * rows, none when the ledger file is not there; the test reads them only
 * after a run has ended.
 */
const bothLogs = (layout: Layout) =>
  Effect.gen(function* () {
    const events = yield* loggedEvents(layout)
    const ledger = existsSync(ledgerPath(layout))
      ? Option.some(yield* ledgerRowsAt(ledgerPath(layout)))
      : Option.none()
    return { events, ledger }
  })

/**
 * Finding F7 of review mx90rkny-dpies1: each refusal is checked on its
 * own, its exit status and tag, and both logs compared with what they
 * held before that run, so a refusal that wrote and a later one that
 * undid it cannot pass together.
 */
const pathRefusals = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* succeeded(layout, ["worktree", "create"])
      expect(existsSync(ledgerPath(layout))).toBe(true)
      const directory = `${layout.root}/a-directory`
      mkdirSync(directory)
      const refusals = [
        rulingWords("--task", `${layout.root}/missing.md`, "--text", "Rule."),
        rulingWords("--task", directory, "--text", "Rule."),
        [
          "session",
          "open",
          "--tranche",
          "t-1",
          "--task",
          `${layout.root}/missing.md`,
        ],
        ["session", "open", "--tranche", "t-1", "--task", directory],
      ]
      yield* Effect.forEach(refusals, refusedAlone(layout), { discard: true })
    }),
  )

/**
 * Runs `words`, which must fail with `NotARegularFile` and status 1, leaving
 * both logs as they were before it.
 */
const refusedAlone = (layout: Layout) => (words: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const before = yield* bothLogs(layout)
    const run = yield* cli(layout, words)
    expect([words, run.status, failureTag(run)]).toEqual([
      words,
      1,
      "NotARegularFile",
    ])
    expect(yield* bothLogs(layout)).toEqual(before)
  })

describe("task ruling add through the CLI", () => {
  it.effect(
    "adds with a ledger that is not a database and a git home every git " +
      "command refuses",
    addedPastLedgerAndHome,
    endToEndMillis,
  )
  it.effect(
    "records a multiline text with surrounding whitespace exactly as given",
    textKeptExactly,
    endToEndMillis,
  )
  it.effect(
    "exits 2 for each usage error, an empty text included, creating no log",
    usageRefusals,
    endToEndMillis,
  )
  it.effect(
    "exits 1 for a missing path and a directory, as session open does, " +
      "with both logs unchanged by each",
    pathRefusals,
    endToEndMillis,
  )

  it(
    "parses repeated --settles in order, a finding id holding a colon " +
      "whole, and is listed in the usage",
    () => {
      const parsed = parseArguments([
        "--config",
        "/c.json",
        "task",
        "ruling",
        "add",
        "--settles",
        "op-1:F2",
        "--task",
        "t.md",
        "--text",
        "Rule.",
        "--settles",
        "op-1:R2:F1",
        "--supersedes",
        "T1",
      ])
      expect(Result.map(parsed, (invocation) => invocation.command)).toEqual(
        Result.succeed(
          new RecordTaskRuling({
            taskFile: "t.md",
            text: "Rule.",
            supersedes: Option.some(TaskRulingId.make("T1")),
            settles: [
              { reviewOpId: OpId.make("op-1"), findingId: "F2" },
              { reviewOpId: OpId.make("op-1"), findingId: "R2:F1" },
            ],
          }),
        ),
      )
      expect(usage).toContain(
        "task ruling add --task <task file> --text <text> [--supersedes " +
          "<rulingId>] [--settles <opId>:<findingId>]...",
      )
    },
  )
})
