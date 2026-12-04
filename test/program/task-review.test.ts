// `task review` (dogfood-17 owner ruling 3) through the Program over the
// session harness with the fake Codex: every write in its exact order, the
// three events with every field, the brief and the digest taken from the
// copy even when the task file is edited as the copy is published and
// again while Codex runs, findings present exactly when the outcome is
// usable (a Codex usage-limit cutoff is `Unclassified`, with no findings
// and no draft), and each refusal, a task holding a NUL included, before
// anything is published or appended (dogfood-17 correction 1). A review while a session is open leaves the session's state
// and line as they were.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Formatter, Option, Schema } from "effect"
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { spawnSync } from "node:child_process"
import {
  BackUpToOpen,
  RolloutMissing,
  RolloutRecorded,
  TaskReviewIntended,
  TaskReviewLaunched,
  TaskReviewRecorded,
  type ReviewedWorktree,
  WorktreeClean,
  WorktreeUncommitted,
} from "../../src/domain/events.ts"
import { Clients } from "../../src/domain/clients.ts"
import {
  CodexHomeRefused,
  CodexLoginMissing,
} from "../../src/domain/codex-home.ts"
import { ClientStartFailed } from "../../src/domain/process.ts"
import { TaskFilePresent } from "../../src/domain/task-review.ts"
import { taskStatus } from "../../src/features/task-review.ts"
import { renderTaskStatus } from "../../src/format/task-status.ts"
import { CodexPinUnverified } from "../../src/domain/profiles.ts"
import { qualifiedFindingId } from "../../src/domain/findings.ts"
import { ThreadId } from "../../src/domain/ids.ts"
import { LedgerBusy, type LedgerStore } from "../../src/domain/ledger.ts"
import {
  ChangesRequested,
  Crashed,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import { RestoreIncomplete } from "../../src/domain/restore.ts"
import { Sha256 } from "../../src/domain/session.ts"
import {
  NotARegularFile,
  TaskReviewBriefHasNul,
  TaskReviewBriefTooLarge,
} from "../../src/domain/task-review.ts"
import { memberName } from "../../src/domain/member-name.ts"
import { Refusal } from "../../src/features/command-rules.ts"
import { lineOf } from "../../src/features/session-line.ts"
import { foldSession } from "../../src/features/session.ts"
import { backUp } from "../../src/program/back-up.ts"
import {
  type CodexHomePaths,
  codexHomePaths,
} from "../../src/program/codex-home.ts"
import { implement } from "../../src/program/implement.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { CommandRefused } from "../../src/program/session-errors.ts"
import {
  type TaskReviewContext,
  taskReview,
} from "../../src/program/task-review.ts"
import { inspectPath } from "../../src/runtime/file-presence.ts"
import { sha256Of } from "../../src/runtime/state-files.ts"
import {
  codexReview,
  codexThreadId,
  threadStartedLine,
} from "../fixtures/clients/codex-events.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import {
  codexReviewFindings,
  findingsReviewMessage,
} from "../fixtures/clients/codex-review-findings.ts"
import {
  type ClientScript,
  exitedWith,
  fakePid,
  fakeStartedAt,
  killedBy,
  rolloutName,
} from "../fixtures/clients/fake-client.ts"
import {
  eventsOf,
  type Harness,
  logBatch,
  published,
  repositoryHarnessMillis,
  started,
  withHarness,
} from "./session-harness.ts"
import { opened } from "./session-steps.ts"
import {
  cleanWorktree,
  realUncommitted,
  refusedBefore,
  reviewContext,
  reviewedTask,
  taskReviewEvents,
  taskReviewFileNames,
} from "./task-review-fixtures.ts"

/** The digest of `path`'s bytes now. */
const digestOf = (path: string) => Sha256.make(sha256Of(readFileSync(path)))

/** The task file's text the harness writes. */
const taskText = "Add a greeting.\n"

/** Writes an include file beside the task and returns its path. */
const includeIn = (harness: Harness, name: string, text: string) => {
  const path = `${harness.dir}/${name}`
  writeFileSync(path, text)
  return path
}

const recordsInOrder = (harness: Harness) =>
  Effect.gen(function* () {
    const include = includeIn(harness, "design.md", "The design.\n")
    const recorded = yield* reviewedTask(
      harness,
      codexReviewFindings,
      harness.taskFile,
      [include],
    )
    const { opId } = recorded
    const stem = `${harness.dir}/task-review.${opId}`
    expect(harness.trace).toMatchObject([
      published(`task-review.${opId}.task.md`),
      published(`task-review.${opId}.include-1`),
      published(`task-review.${opId}.brief.md`),
      logBatch("TaskReviewIntended"),
      published(`task-review.${opId}.raw.jsonl.streaming`),
      published(`task-review.${opId}.last-message.txt.streaming`),
      started,
      logBatch("TaskReviewLaunched"),
      published(`task-review.${opId}.raw.jsonl`),
      published(`task-review.${opId}.last-message.txt`),
      published(`task-review.${opId}.handoff.md`),
      published(`task-review.${opId}.findings-draft.md`),
      published(`task-review.${opId}.rollout.jsonl`),
      logBatch("TaskReviewRecorded"),
    ])
    const sourcePath = `${codexHomePaths(harness.dir).sessions}/2026/11/29/${rolloutName(codexThreadId)}`
    expect(yield* taskReviewEvents(harness)).toEqual([
      new TaskReviewIntended({
        opId,
        taskPath: realpathSync(harness.taskFile),
        taskCopy: `${stem}.task.md`,
        taskSha256: digestOf(`${stem}.task.md`),
        includes: [
          {
            source: realpathSync(include),
            copy: `${stem}.include-1`,
            sha256: digestOf(`${stem}.include-1`),
          },
        ],
        headRevision: harness.base,
        worktree: new WorktreeClean(),
        client: Clients.Codex,
        brief: {
          path: `${stem}.brief.md`,
          sha256: digestOf(`${stem}.brief.md`),
        },
      }),
      new TaskReviewLaunched({
        opId,
        pgid: fakePid,
        leaderStartedAt: Option.some(fakeStartedAt),
      }),
      new TaskReviewRecorded({
        opId,
        outcome: new ChangesRequested(),
        findings: Option.some([
          {
            id: "F1",
            severity: "major",
            file: Option.some("greeting.txt"),
            summary: "The greeting lacks a name.",
          },
        ]),
        rollout: new RolloutRecorded({
          threadId: ThreadId.make(codexThreadId),
          sourcePath,
          rolloutPath: `${stem}.rollout.jsonl`,
          rolloutSha256: digestOf(`${stem}.rollout.jsonl`),
        }),
        files: {
          raw: {
            path: `${stem}.raw.jsonl`,
            sha256: digestOf(`${stem}.raw.jsonl`),
          },
          handoff: {
            path: `${stem}.handoff.md`,
            sha256: digestOf(`${stem}.handoff.md`),
          },
          lastMessage: {
            path: `${stem}.last-message.txt`,
            sha256: digestOf(`${stem}.last-message.txt`),
          },
          draft: Option.some({
            path: `${stem}.findings-draft.md`,
            sha256: digestOf(`${stem}.findings-draft.md`),
          }),
        },
      }),
    ])
    expect(Option.some(recorded)).toEqual(Arr.last(yield* eventsOf(harness)))
    expect(readFileSync(`${stem}.task.md`, "utf8")).toBe(taskText)
    expect(readFileSync(`${stem}.handoff.md`, "utf8")).toBe(
      findingsReviewMessage,
    )
    expect(readFileSync(`${stem}.findings-draft.md`, "utf8")).toContain(
      qualifiedFindingId(opId, "F1"),
    )
    const brief = readFileSync(`${stem}.brief.md`, "utf8")
    expect(brief).toContain(`## Task\n\n${taskText}\n\n## Include files`)
    expect(brief).toContain(`- ${JSON.stringify(`${stem}.include-1`)}`)
    expect(brief).not.toContain(include)
    expect(Arr.last(harness.client.launches[0]?.argv ?? [])).toEqual(
      Option.some(brief),
    )
    expect(harness.client.launches[0]?.cwd).toBe(harness.worktree.path)
    expect(harness.client.launches[0]?.env.CODEX_HOME).toBe(
      codexHomePaths(harness.dir).codexHome,
    )
  })

/**
 * The task review's context over `harness`, with the task file at
 * `harness.taskFile` rewritten as `text` just after the task copy is
 * published (correction 1, finding F6): a review that published the copy
 * and then read the original again to build its brief would take `text`.
 */
const editedAtCopy = (harness: Harness, text: string): TaskReviewContext => {
  const context = reviewContext(harness)
  const { stateFiles } = context.capabilities
  const editing =
    (publishWith: typeof stateFiles.publish): typeof stateFiles.publish =>
    (path, bytes) =>
      Effect.tap(publishWith(path, bytes), () =>
        Effect.sync(() => {
          if (path.endsWith(".task.md")) writeFileSync(harness.taskFile, text)
        }),
      )
  const edited = {
    ...stateFiles,
    publish: editing(stateFiles.publish),
    publishPrivate: editing(stateFiles.publishPrivate),
  }
  return {
    ...context,
    capabilities: { ...context.capabilities, stateFiles: edited },
  }
}

const copyNotOriginal = (harness: Harness) =>
  Effect.gen(function* () {
    const editing = {
      ...codexReviewClean,
      alongside: () => {
        writeFileSync(harness.taskFile, "Edited while the review ran.\n")
      },
    }
    harness.client.enqueue(editing)
    const recorded = yield* taskReview(
      editedAtCopy(harness, "Edited at the copy.\n"),
      {
        taskFile: harness.taskFile,
        includes: [],
      },
    )
    const stem = `${harness.dir}/task-review.${recorded.opId}`
    const intended = yield* Effect.fromOption(
      Arr.findFirst(yield* eventsOf(harness), Schema.is(TaskReviewIntended)),
    )
    expect(readFileSync(harness.taskFile, "utf8")).toBe(
      "Edited while the review ran.\n",
    )
    expect(readFileSync(`${stem}.task.md`, "utf8")).toBe(taskText)
    expect(intended.taskSha256).toBe(digestOf(`${stem}.task.md`))
    expect(intended.taskSha256).not.toBe(digestOf(harness.taskFile))
    const brief = readFileSync(`${stem}.brief.md`, "utf8")
    expect(brief).toContain("Add a greeting.")
    expect(brief).not.toContain("Edited")
    expect(Arr.last(harness.client.launches[0]?.argv ?? [])).toEqual(
      Option.some(brief),
    )
  })

/** The last task review record in the log. */
const lastRecord = (harness: Harness) =>
  Effect.flatMap(eventsOf(harness), (events) =>
    Effect.fromOption(Arr.findLast(events, Schema.is(TaskReviewRecorded))),
  )

/** Whether the state directory holds a findings draft of a task review. */
const hasDraft = (harness: Harness) =>
  Arr.some(taskReviewFileNames(harness), (name) =>
    name.endsWith(".findings-draft.md"),
  )

const crashedRecordsNoFindings = (harness: Harness) =>
  Effect.gen(function* () {
    yield* reviewedTask(harness, {
      ...codexReviewFindings,
      exit: killedBy("SIGKILL"),
    })
    const recorded = yield* lastRecord(harness)
    expect(recorded.outcome).toEqual(new Crashed({ signal: "SIGKILL" }))
    expect(recorded.findings).toEqual(Option.none())
    expect(hasDraft(harness)).toBe(false)
    expect(recorded.files.draft).toEqual(Option.none())
  })

/**
 * Codex cut off by its usage limit: an `error` event and a `turn.failed`
 * after the turn started, exit code 1, and a final message that still
 * holds a valid findings block. The classifier, reused unchanged, has no
 * Codex rate-limit outcome, so the cutoff is `Unclassified` (coordinator's
 * ruling R1 on F5).
 */
const codexCutoff: ClientScript = {
  lines: [
    threadStartedLine(codexThreadId),
    '{"type": "turn.started"}',
    `{"type": "error", "message": "You've hit your usage limit."}`,
    `{"type": "turn.failed", "error": {"message": "You've hit your usage limit."}}`,
  ],
  exit: exitedWith(1),
  lastMessage: findingsReviewMessage,
  rollouts: [codexThreadId],
}

const cutoffRecordsNoFindings = (harness: Harness) =>
  Effect.gen(function* () {
    yield* reviewedTask(harness, codexCutoff)
    const recorded = yield* lastRecord(harness)
    expect(recorded.outcome).toEqual(new Unclassified())
    expect(recorded.findings).toEqual(Option.none())
    expect(hasDraft(harness)).toBe(false)
    expect(recorded.files.draft).toEqual(Option.none())
    expect(readFileSync(recorded.files.handoff.path, "utf8")).toBe(
      findingsReviewMessage,
    )
  })

const noBlockRecordsNoFindings = (harness: Harness) =>
  Effect.gen(function* () {
    yield* reviewedTask(
      harness,
      codexReview("The task reads well, and I give no block.\n"),
    )
    const recorded = yield* lastRecord(harness)
    expect(recorded.outcome).toEqual(new Unclassified())
    expect(recorded.findings).toEqual(Option.none())
    expect(hasDraft(harness)).toBe(false)
  })

const cleanRecordsEmptyList = (harness: Harness) =>
  Effect.gen(function* () {
    yield* reviewedTask(harness, codexReviewClean)
    const recorded = yield* lastRecord(harness)
    expect(recorded.outcome).toEqual(new Success())
    expect(recorded.findings).toEqual(Option.some([]))
    expect(hasDraft(harness)).toBe(true)
    expect(Option.map(recorded.files.draft, (draft) => draft.sha256)).toEqual(
      Option.some(
        digestOf(
          `${harness.dir}/task-review.${recorded.opId}.findings-draft.md`,
        ),
      ),
    )
  })

/** A ledger whose every transaction fails as a busy ledger does. */
const busyLedger: LedgerStore = {
  transact: () => Effect.fail(new LedgerBusy()),
}

/**
 * Correction 2, finding F3: the `TaskReview` rules refuse no quota hold
 * and the ledger releases only quota holds, so a task review reads no
 * ledger, and one that cannot be read does not stop it. A review that
 * still took a ledger transaction for its holds fails here with
 * `LedgerBusy`.
 */
const busyLedgerIgnored = (harness: Harness) =>
  Effect.gen(function* () {
    const broken: SessionContext = {
      ...harness.context,
      capabilities: { ...harness.context.capabilities, ledger: busyLedger },
    }
    harness.client.enqueue(codexReviewClean)
    const recorded = yield* taskReview(
      {
        capabilities: {
          ...broken.capabilities,
          inspectPath,
          readUncommitted: cleanWorktree,
        },
        settings: broken.settings,
      },
      { taskFile: harness.taskFile, includes: [] },
    )
    expect(recorded.outcome).toEqual(new Success())
  })

const noThreadRecordsMissing = (harness: Harness) =>
  Effect.gen(function* () {
    yield* reviewedTask(harness, {
      ...codexReviewClean,
      lines: Arr.drop(codexReviewClean.lines, 1),
    })
    const recorded = yield* lastRecord(harness)
    expect(Schema.is(RolloutMissing)(recorded.rollout)).toBe(true)
    expect(recorded.outcome).toEqual(new Success())
  })

/** The permission bits of st_mode. */
const permissionBits = 0o777

/** The mode of a file only its owner may read or write. */
const ownerOnly = 0o600

/** The usual umask, under which a file created with the default mode is 0644, readable by every local user. */
const usualUmask = 0o022

/** The permission bits of the entry at `path`, without following a link. */
const modeOf = (path: string) => lstatSync(path).mode & permissionBits

/** Runs `effect` with the process umask set to `mask`, restoring the previous umask afterwards. */
const underUmask = <A, E>(mask: number, effect: Effect.Effect<A, E>) =>
  Effect.acquireUseRelease(
    Effect.sync(() => process.umask(mask)),
    () => effect,
    (previous) =>
      Effect.sync(() => {
        process.umask(previous)
      }),
  )

/**
 * Correction 3, finding F4: a task and an include only their owner may
 * read, reviewed under umask 022 with a state directory other users may
 * search. Every task review file, the copies, the brief, the raw output
 * and the final message with their staging files, the handoff, the draft
 * and the rollout copy, is mode 0600. A review that published any of them
 * with the default mode leaves it at 0644 and fails here.
 */
const privateFiles = (harness: Harness) =>
  Effect.gen(function* () {
    const include = includeIn(harness, "design.md", "The design.\n")
    chmodSync(harness.taskFile, ownerOnly)
    chmodSync(include, ownerOnly)
    chmodSync(harness.dir, openDirectoryMode)
    const recorded = yield* underUmask(
      usualUmask,
      reviewedTask(harness, codexReviewFindings, harness.taskFile, [include]),
    )
    const stem = `task-review.${recorded.opId}`
    const names = taskReviewFileNames(harness)
    expect([...names].sort()).toEqual(
      [
        "brief.md",
        "findings-draft.md",
        "handoff.md",
        "include-1",
        "last-message.txt",
        "last-message.txt.streaming",
        "raw.jsonl",
        "raw.jsonl.streaming",
        "rollout.jsonl",
        "task.md",
      ].map((kind) => `${stem}.${kind}`),
    )
    expect(
      Arr.filter(
        names,
        (name) => modeOf(`${harness.dir}/${name}`) !== ownerOnly,
      ),
    ).toEqual([])
  })

/** A state directory's mode that lets every local user list and search it. */
const openDirectoryMode = 0o755

/** The argument of the fake Codex's argv after `--output-last-message`: where it writes its final message. */
const stagingOf = (argv: ReadonlyArray<string>) =>
  argv[argv.indexOf("--output-last-message") + 1] ?? ""

/**
 * Correction 3, finding F5: Codex killed before it wrote a final message,
 * once leaving its staging file as the review made it and once having
 * removed it. Either way the record names the published final message,
 * empty, with its digest, beside an empty handoff.
 */
const crashWithoutMessage = (removeStaging: boolean) => (harness: Harness) =>
  Effect.gen(function* () {
    const silent: ClientScript = {
      lines: codexReviewClean.lines,
      exit: killedBy("SIGKILL"),
      alongside: (launch) => {
        if (removeStaging)
          rmSync(stagingOf(launch.argv), { recursive: false, force: false })
      },
    }
    const recorded = yield* reviewedTask(harness, silent)
    const path = `${harness.dir}/task-review.${recorded.opId}.last-message.txt`
    expect(recorded.outcome).toEqual(new Crashed({ signal: "SIGKILL" }))
    expect(recorded.files.lastMessage).toEqual({
      path,
      sha256: Sha256.make(sha256Of(new Uint8Array())),
    })
    expect(readFileSync(path, "utf8")).toBe("")
    expect(readFileSync(recorded.files.handoff.path, "utf8")).toBe("")
    expect(yield* lastRecord(harness)).toEqual(recorded)
  })

describe("task review", () => {
  it.effect(
    "publishes every task review file at mode 0600 under umask 022",
    () => withHarness({}, privateFiles),
  )
  it.effect(
    "records an empty final message when Codex crashes before writing one",
    () => withHarness({}, crashWithoutMessage(false)),
  )
  it.effect(
    "records an empty final message when Codex crashes after removing its staging file",
    () => withHarness({}, crashWithoutMessage(true)),
  )
  it.effect(
    "records intent, launch and record in order, with every field, the draft and the brief",
    () => withHarness({}, recordsInOrder),
  )
  it.effect(
    "takes the brief and the digest from the copy when Codex edits the task file",
    () => withHarness({}, copyNotOriginal),
  )
  it.effect(
    "records a Codex usage-limit cutoff as Unclassified, findings absent and no draft",
    () => withHarness({}, cutoffRecordsNoFindings),
  )
  it.effect("records a crashed review with findings absent and no draft", () =>
    withHarness({}, crashedRecordsNoFindings),
  )
  it.effect(
    "records a review with no findings block as Unclassified, findings absent and no draft",
    () => withHarness({}, noBlockRecordsNoFindings),
  )
  it.effect(
    "records a clean review as Success with an empty list and a draft",
    () => withHarness({}, cleanRecordsEmptyList),
  )
  it.effect(
    "records the rollout missing when the stream started no thread",
    () => withHarness({}, noThreadRecordsMissing),
  )
  it.effect("runs when the shared ledger cannot be read", () =>
    withHarness({}, busyLedgerIgnored),
  )
})

/** The reasons of a `CommandRefused` are exactly `tags`. */
const refusedWith = (tags: ReadonlyArray<string>) => (error: unknown) =>
  Schema.is(CommandRefused)(error) &&
  Arr.map(error.reasons, (reason) => memberName(Refusal.members, reason)).join(
    ",",
  ) === tags.join(",")

const noLogin = (harness: Harness) =>
  Effect.suspend(() => {
    rmSync(codexHomePaths(harness.dir).login, {
      recursive: false,
      force: false,
    })
    return refusedBefore(
      harness,
      reviewedTask(harness, codexReviewClean),
      Schema.is(CodexLoginMissing),
    )
  })

/**
 * Correction 2, finding F2: with no Codex home made at all, a review
 * refused for its missing login leaves no `codex-home` behind. A review
 * that prepared the home before it checked the login made the three
 * directories first.
 */
const noLoginNoHome = (harness: Harness) =>
  Effect.gen(function* () {
    const { root } = codexHomePaths(harness.dir)
    rmSync(root, { recursive: true, force: false })
    yield* refusedBefore(
      harness,
      reviewedTask(harness, codexReviewClean),
      Schema.is(CodexLoginMissing),
    )
    expect(existsSync(root)).toBe(false)
  })

const pinUnverified = (harness: Harness) => {
  const context = reviewContext(harness)
  const unverified = {
    ...context,
    settings: {
      ...context.settings,
      pins: { ...context.settings.pins, [Clients.Codex]: "codex-cli 0.1.0" },
    },
  }
  return refusedBefore(
    harness,
    taskReview(unverified, { taskFile: harness.taskFile, includes: [] }),
    Schema.is(CodexPinUnverified),
  )
}

const installedNotPinned = (harness: Harness) => {
  const context = reviewContext(harness)
  const other = {
    ...context,
    capabilities: {
      ...context.capabilities,
      readClientVersion: (client: (typeof Clients)[keyof typeof Clients]) =>
        client === Clients.Codex
          ? Effect.succeed({
              exitCode: 0,
              stdout: "codex-cli 0.0.1\n",
              stderr: "",
            })
          : context.capabilities.readClientVersion(client),
    },
  }
  return refusedBefore(
    harness,
    taskReview(other, { taskFile: harness.taskFile, includes: [] }),
    refusedWith(["PinMismatch"]),
  )
}

const heldRestore = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implement(harness.context, { waive: false })
    harness.restorerScript.results = [
      new RestoreIncomplete({ paths: ["greeting.txt"], messages: ["busy"] }),
    ]
    yield* Effect.exit(
      backUp(harness.context, {
        target: new BackUpToOpen(),
        keepCount: true,
        note: "Back.",
        attest: true,
      }),
    )
    harness.trace.length = 0
    harness.client.launches.length = 0
    yield* refusedBefore(
      harness,
      reviewedTask(harness, codexReviewClean),
      refusedWith(["RestoreHeld"]),
    )
  })

const missingTask = (harness: Harness) =>
  refusedBefore(
    harness,
    reviewedTask(harness, codexReviewClean, `${harness.dir}/absent.md`),
    Schema.is(NotARegularFile),
  )

const directoryInclude = (harness: Harness) =>
  Effect.suspend(() => {
    mkdirSync(`${harness.dir}/plans`)
    return refusedBefore(
      harness,
      reviewedTask(harness, codexReviewClean, harness.taskFile, [
        `${harness.dir}/plans`,
      ]),
      Schema.is(NotARegularFile),
    )
  })

const fifoInclude = (harness: Harness) =>
  Effect.suspend(() => {
    const fifo = `${harness.dir}/fifo`
    expect(
      spawnSync("/usr/bin/mkfifo", [fifo], { encoding: "utf8" }).status,
    ).toBe(0)
    return refusedBefore(
      harness,
      reviewedTask(harness, codexReviewClean, harness.taskFile, [fifo]),
      (error) =>
        Schema.is(NotARegularFile)(error) &&
        error.path === `${realpathSync(harness.dir)}/fifo`,
    )
  })

/** A task longer than one argument may be: 140,000 bytes. */
const longTaskBytes = 140_000

const briefTooLarge = (harness: Harness) =>
  Effect.suspend(() => {
    writeFileSync(harness.taskFile, "a".repeat(longTaskBytes))
    return refusedBefore(
      harness,
      reviewedTask(harness, codexReviewClean),
      Schema.is(TaskReviewBriefTooLarge),
    )
  })

/** A task whose text holds a NUL, which no argument of a process can carry (correction 1, finding F3). */
const nulInTask = (harness: Harness) =>
  Effect.suspend(() => {
    writeFileSync(harness.taskFile, "Add a\u0000 greeting.\n")
    return refusedBefore(
      harness,
      reviewedTask(harness, codexReviewClean),
      (error) =>
        Schema.is(TaskReviewBriefHasNul)(error) &&
        error.taskPath === realpathSync(harness.taskFile),
    )
  })

describe("task review refusals", () => {
  it.effect("refuses a task whose text holds a NUL", () =>
    withHarness({}, nulInTask),
  )
  it.effect("refuses without the reviewer's Codex login", () =>
    withHarness({}, noLogin),
  )
  it.effect("refuses without a Codex home and makes none", () =>
    withHarness({}, noLoginNoHome),
  )
  it.effect(
    "refuses when the configured Codex pin is not the verified one",
    () => withHarness({}, pinUnverified),
  )
  it.effect("refuses when the installed Codex is not the configured pin", () =>
    withHarness({}, installedNotPinned),
  )
  it.effect("refuses under a held restore", () => withHarness({}, heldRestore))
  it.effect("refuses a missing task file", () => withHarness({}, missingTask))
  it.effect("refuses an include that is a directory", () =>
    withHarness({}, directoryInclude),
  )
  it.effect("refuses a FIFO include without opening it", () =>
    withHarness({}, fifoInclude),
  )
  it.effect("refuses a brief longer than one argument may be", () =>
    withHarness({}, briefTooLarge),
  )
})

const sessionUnchanged = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implement(harness.context, { waive: false })
    const before = yield* eventsOf(harness)
    yield* reviewedTask(harness, codexReviewClean)
    const after = yield* eventsOf(harness)
    expect(Arr.length(after)).toBe(Arr.length(before) + 3)
    expect(foldSession(after).state).toEqual(foldSession(before).state)
    expect(lineOf(after)).toEqual(lineOf(before))
  })

describe("task review with a session open", () => {
  it.effect("runs and leaves the session's state and line unchanged", () =>
    withHarness({}, sessionUnchanged),
  )
})

/** A line of a private task, which no printed failure may quote. */
const privateLine = "The private plan: rotate the signing key on Friday."

/**
 * Owner ruling R4, F2: Codex cannot start, and the failure the CLI would
 * print in full keeps the program, the other arguments and the reason, but
 * names the brief's copy in place of the brief, so the task's text is not
 * printed. A failure that carried the argv as launched quotes the task.
 */
const startFailureRedacted = (harness: Harness) =>
  Effect.gen(function* () {
    writeFileSync(harness.taskFile, `${privateLine}\n`)
    harness.inject.startFails = true
    const failed = yield* Effect.flip(reviewedTask(harness, codexReviewClean))
    harness.inject.startFails = false
    const intended = yield* Effect.fromOption(
      Arr.findFirst(yield* eventsOf(harness), Schema.is(TaskReviewIntended)),
    )
    const printed = Formatter.formatJson(failed, { space: 2 })
    expect(Schema.is(ClientStartFailed)(failed)).toBe(true)
    expect(printed).not.toContain(privateLine)
    expect(printed).not.toContain("You are the task reviewer")
    expect(printed).toContain("injected")
    expect(printed).toContain("--output-last-message")
    expect(
      Schema.is(ClientStartFailed)(failed) &&
        Arr.contains(failed.argv, `<brief: ${intended.brief.path}>`),
    ).toBe(true)
    expect(readFileSync(intended.brief.path, "utf8")).toContain(privateLine)
  })

describe("task review start failure", () => {
  it.effect(
    "prints the failure with the brief redacted and the diagnostic kept",
    () => withHarness({}, startFailureRedacted),
  )
})

/**
 * Correction 4, finding F4: a directory of the Codex home replaced by a
 * link to the real one, which still holds the login. `review` refuses
 * such a home with `CodexHomeRefused`; a task review that judged only the
 * login, which it does not inspect through a link, offered the login
 * command for the linked location with `CodexLoginMissing` instead.
 */
const linkedHome =
  (pick: (paths: CodexHomePaths) => string) => (harness: Harness) =>
    Effect.gen(function* () {
      const linked = pick(codexHomePaths(harness.dir))
      const moved = `${harness.dir}/moved-home-directory`
      renameSync(linked, moved)
      symlinkSync(moved, linked)
      yield* refusedBefore(
        harness,
        reviewedTask(harness, codexReviewClean),
        Schema.is(CodexHomeRefused),
      )
      expect(lstatSync(linked).isSymbolicLink()).toBe(true)
    })

describe("task review of a linked Codex home", () => {
  it.effect("refuses a link at codex-home as review does", () =>
    withHarness(
      {},
      linkedHome((paths) => paths.root),
    ),
  )
  it.effect("refuses a link at codex/ as review does", () =>
    withHarness(
      {},
      linkedHome((paths) => paths.codexHome),
    ),
  )
})

/** The digest a reading records for uncommitted changes, or none for a clean worktree. */
const changesDigest = (reading: ReviewedWorktree) =>
  Schema.is(WorktreeUncommitted)(reading)
    ? Option.some(reading.changesSha256)
    : Option.none()

/**
 * Owner ruling R4, F3, over a real worktree: clean, it reads as clean; a
 * tracked edit, an untracked file and that file edited each read as HEAD
 * plus uncommitted changes with a digest of their own. A review of the
 * last records that digest beside HEAD, its brief says "HEAD plus
 * uncommitted changes", and `task status` shows both. A review that
 * recorded HEAD alone, or a digest of the tracked diff alone, fails here.
 */
const dirtyWorktree = (harness: Harness) =>
  Effect.gen(function* () {
    const { path } = harness.worktree
    expect(yield* realUncommitted(harness.worktree, harness.base)).toEqual(
      new WorktreeClean(),
    )
    writeFileSync(`${path}/greeting.txt`, "Hello, world.\n")
    const edited = changesDigest(
      yield* realUncommitted(harness.worktree, harness.base),
    )
    writeFileSync(`${path}/notes.txt`, "One.\n")
    const untracked = changesDigest(
      yield* realUncommitted(harness.worktree, harness.base),
    )
    writeFileSync(`${path}/notes.txt`, "Two.\n")
    const untrackedEdited = changesDigest(
      yield* realUncommitted(harness.worktree, harness.base),
    )
    const digests = Arr.getSomes([edited, untracked, untrackedEdited])
    expect(Arr.length(Arr.dedupe(digests))).toBe(3)
    yield* reviewedTask(
      harness,
      codexReviewClean,
      harness.taskFile,
      [],
      realUncommitted,
    )
    const events = yield* eventsOf(harness)
    const intended = yield* Effect.fromOption(
      Arr.findFirst(events, Schema.is(TaskReviewIntended)),
    )
    expect(intended.headRevision).toBe(harness.base)
    expect(changesDigest(intended.worktree)).toEqual(untrackedEdited)
    expect(readFileSync(intended.brief.path, "utf8")).toContain(
      `revision ${harness.base}, HEAD plus uncommitted changes.`,
    )
    const report = taskStatus(
      events,
      intended.taskPath,
      new TaskFilePresent({ sha256: intended.taskSha256 }),
      () => true,
    )
    expect(renderTaskStatus(report)).toContain(
      `head ${harness.base} plus uncommitted changes ${Option.getOrElse(untrackedEdited, () => "")}`,
    )
  })

describe("task review of a worktree with uncommitted changes", () => {
  it.effect(
    "records HEAD plus the digest of its uncommitted changes",
    () => withHarness({ repository: true }, dirtyWorktree),
    repositoryHarnessMillis,
  )
})
