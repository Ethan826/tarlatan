// `session open`'s task-review check through the CLI's `main` (dogfood-18
// owner rulings 4, 5 and 7): stdout is `SessionOpened` alone, byte for
// byte, and stderr names the review and both HEADs when they differ, the
// one HEAD once when they agree, `no usable review` when there is none,
// and each unsettled qualified id; with no check appended stderr is
// empty. A configuration with `taskReview.required` reaches the command:
// after startup finished, the refusal leaves the log, the state files and
// the refs as they were, and changing only `taskReview` is no target
// mismatch. `status` shows the open session's own recorded check,
// unchanged by a later review or ruling, and none for a later session
// that recorded none.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Formatter, Option, Schema } from "effect"
import { readdirSync, writeFileSync } from "node:fs"
import {
  SessionOpened,
  TaskReviewChecked,
  TaskReviewRecorded,
} from "../../src/domain/events.ts"
import { Clients } from "../../src/domain/clients.ts"
import { ChangesRequested } from "../../src/domain/outcomes.ts"
import { emptyCommit, git } from "../runtime/git-repo.ts"
import { plantedCodexLogin } from "./codex-home-fixtures.ts"
import {
  cli,
  configOf,
  endToEndMillis,
  failureTag,
  type Layout,
  loggedEvents,
  succeeded,
  withLayout,
  writeConfig,
} from "./production-harness.ts"

/** A review's final message asking for changes, with findings F1 and F2. */
const twoFindings =
  "Two problems.\n\n```json\n" +
  '[{"id": "F1", "severity": "major", "summary": "First."}, {"id": "F2", "severity": "minor", "summary": "Second."}]\n' +
  "```\n"

const openWords = (layout: Layout, task = layout.taskFile) => [
  "session",
  "open",
  "--tranche",
  "t-1",
  "--task",
  task,
]

/** The supervisor worktree recorded, with the reviewer's login in place. */
const prepared = (layout: Layout) =>
  Effect.andThen(
    Effect.sync(() => plantedCodexLogin(layout.state)),
    succeeded(layout, ["worktree", "create"]),
  )

/** Runs `task review` on the layout's task with `message` as Codex's reply; returns its record. */
const reviewed = (layout: Layout, message?: string) =>
  Effect.gen(function* () {
    yield* succeeded(
      layout,
      ["task", "review", layout.taskFile],
      message === undefined ? {} : { env: { FAKE_MESSAGE: message } },
    )
    return yield* Effect.fromOption(
      Arr.findLast(yield* loggedEvents(layout), Schema.is(TaskReviewRecorded)),
    )
  })

/** The supervisor worktree's HEAD. */
const headOf = (layout: Layout) => git(layout.supervisor, "rev-parse", "HEAD")

/** `SessionOpened` as the CLI prints it, written out from the recorded event's fields. */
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

/** Opens a session and returns what it printed with the `SessionOpened` the log recorded. */
const openedWith = (layout: Layout, config?: string) =>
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

const headsDifferWithUnsettled = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* prepared(layout)
      const review = yield* reviewed(layout, twoFindings)
      const reviewedHead = yield* headOf(layout)
      yield* succeeded(layout, [
        "task",
        "ruling",
        "add",
        "--task",
        layout.taskFile,
        "--text",
        "F1 is out of scope.",
        "--settles",
        `${review.opId}:F1`,
      ])
      yield* emptyCommit(layout.supervisor, "moved")
      const headNow = yield* headOf(layout)
      const { run } = yield* openedWith(layout)
      expect(run.err).toEqual([
        `task review: ${review.opId} ChangesRequested at HEAD ${reviewedHead}`,
        `HEAD now: ${headNow}`,
        `unsettled: ${review.opId}:F2`,
      ])
    }),
  )

const headsAgree = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* prepared(layout)
      const review = yield* reviewed(layout)
      const { run } = yield* openedWith(layout)
      expect(run.err).toEqual([
        `task review: ${review.opId} Success at HEAD ${yield* headOf(layout)}`,
      ])
    }),
  )

const noUsableReview = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* prepared(layout)
      yield* succeeded(layout, [
        "task",
        "ruling",
        "add",
        "--task",
        layout.taskFile,
        "--text",
        "A ruling.",
      ])
      const { run } = yield* openedWith(layout)
      expect(run.err).toEqual(["task review: no usable review"])
    }),
  )

const cleanFixtureSilent = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* prepared(layout)
      const { run } = yield* openedWith(layout)
      expect(run.err).toEqual([])
    }),
  )

/** The refs under `refs/tarlatan/` in the supervisor's repository. */
const keptRefs = (layout: Layout) =>
  git(layout.supervisor, "for-each-ref", "refs/tarlatan/")

const requiredRefusedAfterStartup = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* prepared(layout)
      const required = writeConfig(
        layout,
        configOf(layout, {
          taskReview: { client: Clients.Codex, required: true },
        }),
        `${layout.root}/required.json`,
      )
      yield* succeeded(layout, ["status"], { config: required })
      const before = {
        events: yield* loggedEvents(layout),
        files: readdirSync(layout.state),
        refs: yield* keptRefs(layout),
      }
      const run = yield* cli(layout, openWords(layout), { config: required })
      expect([run.status, failureTag(run)]).toEqual([1, "TaskNotReviewed"])
      expect({
        events: yield* loggedEvents(layout),
        files: readdirSync(layout.state),
        refs: yield* keptRefs(layout),
      }).toEqual(before)
      const relaxed = writeConfig(
        layout,
        configOf(layout, {
          taskReview: { client: Clients.Codex, required: false },
        }),
        `${layout.root}/relaxed.json`,
      )
      yield* openedWith(layout, relaxed)
    }),
  )

/** `status`'s printed report, parsed, with only its `report` member's keys typed. */
const PrintedKeys = Schema.Struct({
  report: Schema.Record(Schema.String, Schema.Unknown),
})

/** `status`'s printed report, parsed, with only its check member kept, as printed. */
const PrintedCheck = Schema.Struct({
  report: Schema.Struct({ taskReviewCheck: Schema.Unknown }),
})

/**
 * The `taskReviewCheck` member of the report `status` printed, parsed
 * from stdout as a whole; fails when stdout is not the JSON report or the
 * report has no such member, so an omitted member does not pass for none.
 */
const shownCheck = (layout: Layout) =>
  Effect.gen(function* () {
    const run = yield* succeeded(layout, ["status"])
    const text = run.out.join("\n")
    const keys = yield* Schema.decodeUnknownEffect(
      Schema.fromJsonString(PrintedKeys),
    )(text)
    expect(Object.keys(keys.report)).toContain("taskReviewCheck")
    const printed = yield* Schema.decodeUnknownEffect(
      Schema.fromJsonString(PrintedCheck),
    )(text)
    return printed.report.taskReviewCheck
  })

/**
 * `check` as `status` prints it, parsed: encoded through the check's own
 * schema, every field of the event, and laid out as the CLI lays out JSON,
 * so a report that dropped or recomputed a field differs from it.
 */
const printedCheck = (check: Option.Option<TaskReviewChecked>) =>
  Effect.map(
    Schema.encodeEffect(Schema.Option(TaskReviewChecked))(check),
    (encoded): unknown =>
      JSON.parse(Formatter.formatJson(encoded, { space: 2 })),
  )

/**
 * Finding F4 of review mx90rkny-dpies1: the reviewed HEAD and the HEAD
 * the session opens on differ, and the check `status` prints equals the
 * recorded event in every field, `required` true among them; it is
 * unchanged after a later review and ruling of the path; and a later
 * session that recorded no check prints the encoded none.
 */
const statusShowsOwnCheck = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* prepared(layout)
      const review = yield* reviewed(layout, twoFindings)
      const reviewedHead = yield* headOf(layout)
      yield* emptyCommit(layout.supervisor, "moved")
      const headNow = yield* headOf(layout)
      expect(headNow).not.toBe(reviewedHead)
      const required = writeConfig(
        layout,
        configOf(layout, {
          taskReview: { client: Clients.Codex, required: true },
        }),
        `${layout.root}/required.json`,
      )
      const { opened } = yield* openedWith(layout, required)
      const recorded = yield* Effect.fromOption(
        Arr.findLast(yield* loggedEvents(layout), Schema.is(TaskReviewChecked)),
      )
      expect([
        recorded.sessionId,
        recorded.taskSha256,
        recorded.headNow,
        recorded.required,
        recorded.unsettled,
      ]).toEqual([
        opened.sessionId,
        opened.taskSha256,
        headNow,
        true,
        [`${review.opId}:F1`, `${review.opId}:F2`],
      ])
      expect(
        Option.map(recorded.review, (used) => [
          used.opId,
          used.headRevision,
          Schema.is(ChangesRequested)(used.outcome),
        ]),
      ).toEqual(Option.some([review.opId, reviewedHead, true]))
      const expected = yield* printedCheck(Option.some(recorded))
      expect(yield* shownCheck(layout)).toEqual(expected)
      yield* reviewed(layout)
      yield* succeeded(layout, [
        "task",
        "ruling",
        "add",
        "--task",
        layout.taskFile,
        "--text",
        "Later.",
        "--settles",
        `${review.opId}:F1`,
      ])
      expect(yield* shownCheck(layout)).toEqual(expected)
      yield* succeeded(layout, ["session", "close", "--abandoned"])
      const fresh = `${layout.root}/fresh.md`
      writeFileSync(fresh, "Another task.\n")
      yield* succeeded(layout, openWords(layout, fresh))
      expect(yield* shownCheck(layout)).toEqual(
        yield* printedCheck(Option.none()),
      )
    }),
  )

describe("session open's check through the CLI", () => {
  it.effect(
    "prints SessionOpened alone on stdout, and the review, both HEADs and the unsettled id on stderr",
    headsDifferWithUnsettled,
    endToEndMillis,
  )
  it.effect(
    "names one HEAD once when the HEADs agree",
    headsAgree,
    endToEndMillis,
  )
  it.effect(
    "says no usable review when the path has a ruling and no review",
    noUsableReview,
    endToEndMillis,
  )
  it.effect(
    "prints nothing on stderr with no check appended",
    cleanFixtureSilent,
    endToEndMillis,
  )
  it.effect(
    "refuses with a review required in the configuration, changing nothing after startup, and is no target mismatch",
    requiredRefusedAfterStartup,
    endToEndMillis,
  )
  it.effect(
    "shows in status the open session's own recorded check, and none for a later session",
    statusShowsOwnCheck,
    endToEndMillis,
  )
})
