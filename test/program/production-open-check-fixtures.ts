// Shared steps of the `session open` check tests: a review message with two
// findings, the words of `session open`, a worktree with the reviewer's login,
// a `task review` run and its recorded event, the worktree's HEAD, and a
// session opened with its printed output checked.
import { expect } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { SessionOpened, TaskReviewRecorded } from "../../src/domain/events.ts"
import { git } from "../runtime/git-repo.ts"
import { plantedCodexLogin } from "./codex-home-fixtures.ts"
import { type Layout } from "./production-harness-layout.ts"
import { loggedEvents } from "./production-harness-ledger.ts"
import { succeeded } from "./production-harness-run.ts"
import { withHome } from "./production-harness-home.ts"

/** A review's final message asking for changes, with findings F1 and F2. */
export const twoFindings =
  "Two problems.\n\n```json\n" +
  '[{"id": "F1", "severity": "major", "summary": "First."}, {"id": "F2", ' +
  '"severity": "minor", "summary": "Second."}]\n' +
  "```\n"

export const openWords = (layout: Layout, task = layout.taskFile) => [
  "session",
  "open",
  "--tranche",
  "t-1",
  "--task",
  task,
]

/** The supervisor worktree recorded, with the reviewer's login in place. */
export const prepared = (layout: Layout) =>
  Effect.andThen(
    Effect.sync(() => plantedCodexLogin(layout.state)),
    succeeded(layout, ["worktree", "create"]),
  )

/**
 * Runs `task review` on the layout's task with `message` as Codex's reply;
 * returns its record.
 */
export const reviewed = (layout: Layout, message?: string) =>
  Effect.gen(function* () {
    yield* succeeded(
      layout,
      ["task", "review", layout.taskFile],
      withHome(
        layout,
        message === undefined ? {} : { env: { FAKE_MESSAGE: message } },
      ),
    )
    return yield* Effect.fromOption(
      Arr.findLast(yield* loggedEvents(layout), Schema.is(TaskReviewRecorded)),
    )
  })

/** The supervisor worktree's HEAD. */
export const headOf = (layout: Layout) =>
  git(layout.supervisor, "rev-parse", "HEAD")

/**
 * `SessionOpened` as the CLI prints it, written out from the recorded event's
 * fields.
 */
const printedOpen = (opened: SessionOpened) =>
  [
    "{",
    '  "_tag": "SessionOpened",',
    `  "sessionId": "${opened.sessionId}",`,
    '  "tranche": "t-1",',
    `  "taskPath": "${opened.taskPath}",`,
    `  "taskSha256": "${opened.taskSha256}",`,
    `  "baseRevision": "${opened.baseRevision}",`,
    '  "worktree": {',
    `    "path": "${opened.worktree.path}",`,
    `    "gitDir": "${opened.worktree.gitDir}",`,
    `    "commonDir": "${opened.worktree.commonDir}"`,
    "  }",
    "}",
  ].join("\n")

/**
 * Opens a session and returns what it printed with the `SessionOpened` the log
 * recorded.
 */
export const openedWith = (layout: Layout, config?: string) =>
  Effect.gen(function* () {
    const run = yield* succeeded(
      layout,
      openWords(layout),
      config === undefined ? {} : { config },
    )
    const opened = yield* Effect.fromOption(
      Arr.findLast(yield* loggedEvents(layout), Schema.is(SessionOpened)),
    )
    expect(run.out).toEqual([printedOpen(opened)])
    return { run, opened }
  })
