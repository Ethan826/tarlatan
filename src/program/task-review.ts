// `task review <task file> [--include <file>]...` (dogfood-17; design "The
// launch protocol"): Codex reviews a task file, in the controlled
// read-only environment `review` uses, on the supervisor worktree, with or
// without a session open. It is not a session attempt: no admission or
// grant, no snapshot or kept ref, no session line, rounds or handoff
// approval. Under the project lock, in this order (owner ruling 3):
//
// 1. Every path, the task's and each include's, is made absolute, resolved
//    without opening anything, opened once without blocking or following
//    a link, checked with fstat to be a regular file and read through that
//    descriptor (`InspectPath`), so a FIFO is never read; a refusal
//    publishes and appends nothing. Every later step uses these bytes.
//    The task's path is read with a cap of one argument's limit, since
//    every brief holds the whole task: a larger task file is refused with
//    `TaskReviewBriefTooLarge` on the size fstat reports, before any byte
//    is read (dogfood-18a, the owner's ruling R6).
//    In production the paths are also inspected before the context is
//    built, so a refusal creates no state either (correction 1, F1), and
//    so are the configured pin and, with no log, the rules (correction 2,
//    F2).
// 2. The configured Codex pin must be the verified one
//    (`requireVerifiedPin`); then the `TaskReview` rules: the lock, no held
//    restore, the worktree check, the installed Codex against its pin, no
//    non-quota hold. The holds are the log's; the shared ledger is never
//    opened or read (correction 2, F3). Then whether the worktree is
//    clean, or the digest of its uncommitted changes against the revision
//    the worktree check returned, which the intent records and the brief
//    names, with HEAD read again after the observation's last read (owner
//    ruling R4, F3; dogfood-18a; worktree-uncommitted.ts): the reviewer
//    reads the live worktree, and Codex launches after the observation.
// 3. A Codex home that is there must pass `review`'s judgment and the
//    reviewer's login must be in it, both judged without creating
//    anything (correction 2, F2; correction 4, F4); then the home is
//    prepared.
// 4. The brief is built from the task's bytes, holding the task's text
//    exactly as decoded (dogfood-18a ruling 4) and the task path's
//    rulings in force from the log (dogfood-18 owner ruling 3), and refused when it is too
//    long for one argument or holds a NUL, which no argument can carry; then
//    the copies (`task-review.<opId>.task.md`, `.include-<n>`) and the
//    brief (`.brief.md`) are published, flat in the state directory, at
//    mode 0600, as is every later file of the review (correction 3, F4).
// 5. `TaskReviewIntended`, with the copies' digests.
// 6. Codex starts in the worktree with `codexReviewArgv` and
//    `reviewerEnvironment`; `TaskReviewLaunched`; once it exits, the raw
//    output, the final message Codex wrote to
//    `.last-message.txt.streaming`, the handoff and, when findings decoded
//    on a usable outcome, the draft with qualified ids are published
//    (`.raw.jsonl`, `.last-message.txt`, `.handoff.md`,
//    `.findings-draft.md`).
// 7. The rollout is found as `review` finds it and copied to
//    `.rollout.jsonl`.
// 8. `TaskReviewRecorded`.
//
// A failure at any point stops the command and records nothing more: an
// intended review with no record is shown as incomplete by `task status`.
// A failure to start Codex names the brief's copy in place of the brief,
// which holds the task's text (owner ruling R4, F2).
import { Array as Arr, Effect, Option, Result } from "effect"
import {
  type ReviewedWorktree,
  TaskReviewIntended,
  TaskReviewLaunched,
  type TaskRulingAdded,
  type LogPosition,
} from "../domain/events.ts"
import { OpId, type Revision } from "../domain/ids.ts"
import { codexReviewArgv } from "../domain/profiles.ts"
import { defaultRoleClients, Roles } from "../domain/roles.ts"
import { TaskReview } from "../domain/session.ts"
import {
  NotARegularFile,
  TaskReviewBriefHasNul,
  TaskReviewBriefTooLarge,
  maxBriefBytes,
} from "../domain/task-review.ts"
import { CodexLoginMissing } from "../domain/codex-home.ts"
import { ClientStartFailed } from "../domain/process.ts"
import { reviewerEnvironment } from "../features/client-environment.ts"
import {
  judgeCodexHomeBeforeLogin,
  loginPresent,
  requireVerifiedPin,
} from "../features/codex-home.ts"
import { holdsOf } from "../features/holds.ts"
import { foldSession } from "../features/session.ts"
import {
  briefFits,
  briefNulOffset,
  withoutBrief,
} from "../features/task-review.ts"
import { rulingsInForce, taskRulingsOfPath } from "../features/task-rulings.ts"
import { taskReviewBrief } from "../format/task-review-brief.ts"
import { readCodexHome } from "../runtime/codex-home.ts"
import {
  type InspectedPath,
  type InspectPath,
  inspectPath,
} from "../runtime/file-presence.ts"
import { startGit, startGitBytes } from "../runtime/git.ts"
import { entryPresent } from "../runtime/test-launch-files.ts"
import { strictText, utf8Bytes } from "./client-output.ts"
import { codexHomePaths, codexLoginCommand } from "./codex-home.ts"
import {
  type LogRead,
  ownerChecks,
  pinReading,
  presumedChecks,
  readLog,
  recordedWorktree,
  requireAllowed,
  requireUnheld,
  worktreeReading,
} from "./command-start.ts"
import { productionWithoutLedger } from "./production.ts"
import { readConfiguration } from "./production-target.ts"
import {
  type SessionCapabilities,
  type SessionSettings,
  WorktreeUnready,
} from "./session-context.ts"
import { gitHomePath } from "./git-home.ts"
import {
  recordedTaskReview,
  type TaskReviewFiles,
  taskReviewFilesOf,
} from "./task-review-record.ts"
import { readWorktreeEntry } from "./worktree-entries.ts"
import {
  type ReadUncommitted,
  readUncommittedWith,
} from "./worktree-uncommitted.ts"

/** The capabilities a task review runs over: a session command's that it uses, and the path inspection. */
export interface TaskReviewCapabilities extends Pick<
  SessionCapabilities,
  | "log"
  | "lock"
  | "startClient"
  | "readClientVersion"
  | "stateFiles"
  | "checkWorktree"
  | "newId"
  | "show"
  | "parentEnvironment"
  | "prepareCodexHome"
  | "walkFiles"
> {
  /** Makes a path absolute, resolves it and says whether a regular file is there (step 1). */
  readonly inspectPath: InspectPath
  /** Whether the worktree is clean, or the digest of its uncommitted changes (step 2; owner ruling R4, F3). */
  readonly readUncommitted: ReadUncommitted
}

/** What a task review runs over; a session command's context plus `inspectPath` is one. */
export interface TaskReviewContext {
  readonly capabilities: TaskReviewCapabilities
  readonly settings: Pick<SessionSettings, "stateDir" | "pins">
}

/** The owner's words for `task review`: the task file and the include files, in their order. */
export interface TaskReviewOptions {
  readonly taskFile: string
  readonly includes: ReadonlyArray<string>
}

/** The reviewer's client: Codex, the only task reviewer in v0.3.0 (design ruling 1). */
const reviewer = defaultRoleClients[Roles.Reviewer]

/**
 * Runs `task review` (see the module comment) and returns its
 * `TaskReviewRecorded`. Fails with `NotARegularFile`, `PathUnreadable`,
 * `CodexPinUnverified`, `CommandRefused`, `GitCommandFailed`,
 * `GitOutputUndecodable`, `UncommittedEntryUnreadable`,
 * `WorktreeHeadMoved`, `CodexHomeRefused`,
 * `CodexLoginMissing`, `FileNotUtf8`, `TaskReviewBriefTooLarge` or
 * `TaskReviewBriefHasNul` before
 * anything is published or appended, and with any capability's failure,
 * after which nothing more is written.
 */
export const taskReview = (
  context: TaskReviewContext,
  options: TaskReviewOptions,
) =>
  Effect.scoped(
    Effect.gen(function* () {
      yield* context.capabilities.lock
      const task = yield* taskFileOf(
        context.capabilities.inspectPath,
        options.taskFile,
        Option.some(maxBriefBytes),
      )
      const includes = yield* Effect.forEach(options.includes, (include) =>
        regularFile(context.capabilities.inspectPath(include)),
      )
      const read = yield* readLog(context.capabilities.log)
      const allowed = yield* allowedOn(context, read)
      yield* requireLogin(context.settings.stateDir)
      yield* context.capabilities.prepareCodexHome
      const files = taskReviewFilesOf(
        context.settings.stateDir,
        OpId.make(yield* context.capabilities.newId),
      )
      const rulings = rulingsInForce(taskRulingsOfPath(read.events, task.path))
      const staged = yield* stagedReview({
        task,
        includes,
        files,
        head: allowed.head,
        worktree: allowed.uncommitted,
        rulings,
      })
      const intended = yield* published(context, staged)
      const position = yield* context.capabilities.log.append(read.position, [
        intended,
      ])
      return yield* launched(context, {
        intended,
        files,
        position,
        brief: staged.brief,
        worktree: allowed.worktree,
      })
    }),
  )

/**
 * `task review` in production for the configuration at `configPath`
 * (correction 1, finding F1; correction 2, findings F2 and F3). What can
 * be refused from the paths, the configuration and the log alone is
 * refused before the production context is built, so such a refusal
 * creates nothing: no state or ledger directory, no target binding, no
 * git home, no store. In the order of {@link taskReview}: every path, the
 * task's and each include's, inspected with the production `inspectPath`
 * (file-presence.ts); the configured Codex pin against the verified one
 * (`CodexPinUnverified`); and, when nothing is at the project log's path,
 * the `TaskReview` rules on an empty log, which refuse for the worktree
 * no log records (`CommandRefused`). With no log the installed Codex is
 * presumed to match its pin, since its version is read in the state
 * directory, which may not exist yet; it is read once the state is
 * there. Then the context is built without the shared ledger
 * (`productionWithoutLedger`), which a task review never reads, and
 * {@link taskReview} runs over it, inspecting every path and checking
 * the pin again under the lock (owner ruling 3, steps 1 and 2); its
 * login check creates nothing either.
 */
export const productionTaskReview = (
  configPath: string,
  environment: Readonly<Record<string, string | undefined>>,
  options: TaskReviewOptions,
) => productionTaskReviewWith(inspectPath)(configPath, environment, options)

/**
 * {@link productionTaskReview} with its path inspection `inspect`, used
 * both before the context is built and by {@link taskReview}, so a test
 * can see that the check before anything is built inspects the task with
 * the cap and never reads an oversized task (finding F1 of review
 * mx8f6qdx-g884kb).
 */
export const productionTaskReviewWith =
  (inspect: InspectPath) =>
  (
    configPath: string,
    environment: Readonly<Record<string, string | undefined>>,
    options: TaskReviewOptions,
  ) =>
    Effect.gen(function* () {
      yield* taskFileOf(inspect, options.taskFile, Option.some(maxBriefBytes))
      yield* Effect.forEach(
        options.includes,
        (path) => regularFile(inspect(path)),
        { discard: true },
      )
      const { pins, stateDir } = yield* readConfiguration(configPath)
      yield* Effect.fromResult(requireVerifiedPin(pins[reviewer]))
      if (!(yield* entryPresent(`${stateDir}/${logFileName}`))) {
        const { state } = foldSession([])
        yield* requireAllowed(new TaskReview(), state, {
          ...ownerChecks(false, []),
          provider: reviewer,
          pinMatches: true,
        })
      }
      const built = yield* productionWithoutLedger(configPath, environment)
      const readUncommitted = readUncommittedWith(
        startGit,
        startGitBytes,
        readWorktreeEntry,
      )(gitHomePath(built.settings.stateDir))
      return yield* taskReview(
        {
          capabilities: {
            ...built.capabilities,
            inspectPath: inspect,
            readUncommitted,
          },
          settings: built.settings,
        },
        options,
      )
    })

/** The project log's name in the state directory, as production opens it. */
const logFileName = "log.sqlite"

/**
 * Step 3's first check (correction 2, finding F2; correction 4, finding
 * F4), by `lstat` alone, before anything is created: a `codex-home` that
 * is there is judged for what already exists and refused with
 * `CodexHomeRefused` as `review` refuses it (a link at `codex-home` or
 * `codex/`, a foreign owner, a wider mode, a forbidden entry), so no
 * login command is offered for a location that would be refused; then
 * `CodexLoginMissing`, naming the login command, when the reviewer's
 * login is not there. A missing `codex-home` is not judged, so a refused
 * login leaves no `codex-home`, `home/` or `codex/` behind. When the
 * login is there, `prepareCodexHome` judges the home and makes only a
 * missing `home/`.
 */
const requireLogin = (stateDir: string) => {
  const paths = codexHomePaths(stateDir)
  return Effect.gen(function* () {
    const reading = yield* readCodexHome(paths.root)
    yield* Effect.fromResult(judgeCodexHomeBeforeLogin(paths.root, reading))
    if (!loginPresent(reading.login)) {
      return yield* new CodexLoginMissing({
        path: paths.login,
        command: codexLoginCommand(paths),
      })
    }
  })
}

/** A path as step 1 found it: absolute and resolved, with the bytes read through its one descriptor. */
export interface RegularFile {
  readonly path: string
  readonly bytes: Uint8Array
}

/**
 * Step 1: the path made absolute and resolved, with the bytes of the
 * regular file there, read once (coordinator's ruling R1), as
 * `inspected` found them; `NotARegularFile` otherwise. Every later step
 * uses these bytes, so the path is never opened again.
 */
const regularFile = <E>(inspected: Effect.Effect<InspectedPath, E>) =>
  Effect.flatMap(inspected, (found) =>
    Option.match(found.bytes, {
      onNone: () => Effect.fail(new NotARegularFile({ path: found.path })),
      onSome: (bytes): Effect.Effect<RegularFile> =>
        Effect.succeed({ path: found.path, bytes }),
    }),
  )

/**
 * Step 1 for a task's path: the resolved path and the bytes of the
 * regular file there, `NotARegularFile` otherwise, read with the cap
 * `maxBytes` when one is given. A task review passes {@link maxBriefBytes},
 * since every brief holds the whole task (the owner's ruling R6 on review
 * mx8eleha-9lq3ss, F1): a larger task file is refused with
 * `TaskReviewBriefTooLarge` on the size fstat reports, before any byte is
 * read, decoded or published. `task ruling add` and `session open` pass
 * none and read a task file of any size (dogfood-18 owner rulings 1 and
 * 4); include paths and `task status` read without a cap too.
 */
export const taskFileOf = (
  inspect: InspectPath,
  path: string,
  maxBytes: Option.Option<number>,
) =>
  regularFile(
    Effect.catchTag(
      inspect(path, Option.getOrUndefined(maxBytes)),
      "FileTooLarge",
      (tooLarge) =>
        Effect.fail(
          new TaskReviewBriefTooLarge({
            bytes: tooLarge.bytes,
            limit: tooLarge.limit,
          }),
        ),
    ),
  )

/**
 * Step 2: the configured pin, then the rules of `TaskReview` on the log as
 * read; the worktree's HEAD and path once they allow it, and what it holds
 * beyond that HEAD, the revision the worktree check returned (owner ruling
 * R4, F3; dogfood-18a ruling 3). The holds are
 * the log's own (`holdsOf`), with no quota release by ledger readings:
 * the rules refuse only a hold that is not a quota hold, and the ledger
 * can release only quota holds, so the ledger is never read and a busy or
 * unreadable ledger cannot refuse a task review (correction 2, finding
 * F3).
 */
const allowedOn = (context: TaskReviewContext, read: LogRead) =>
  Effect.gen(function* () {
    yield* Effect.fromResult(
      requireVerifiedPin(context.settings.pins[reviewer]),
    )
    const { state } = foldSession(read.events)
    const command = new TaskReview()
    yield* requireUnheld(command, state, presumedChecks(reviewer, state))
    const worktree = yield* worktreeReading(context, read.events)
    const pinMatches = yield* pinReading(context, reviewer)
    const checks = {
      ...ownerChecks(Result.isSuccess(worktree.verdict), holdsOf(read.logged)),
      provider: reviewer,
      pinMatches,
    }
    yield* requireAllowed(command, state, checks)
    const head = yield* Effect.mapError(
      Effect.fromResult(worktree.verdict),
      (reason) => new WorktreeUnready({ reason }),
    )
    const recorded = yield* Effect.fromOption(recordedWorktree(read.events))
    const uncommitted = yield* context.capabilities.readUncommitted(
      recorded,
      head,
    )
    return { head, worktree: recorded.path, uncommitted }
  })

/**
 * What step 4 starts from: the files step 1 read, the review's files,
 * the worktree's HEAD and whether it held uncommitted changes.
 */
interface StageInput {
  readonly task: RegularFile
  readonly includes: ReadonlyArray<RegularFile>
  readonly files: TaskReviewFiles
  readonly head: Revision
  readonly worktree: ReviewedWorktree
  /** The task path's rulings in force, which the brief lists (dogfood-18 owner ruling 3). */
  readonly rulings: ReadonlyArray<TaskRulingAdded>
}

/** What step 4 built, before anything is published. */
interface Staged {
  readonly input: StageInput
  readonly briefBytes: Uint8Array
  /** The brief as text, decoded from `briefBytes`, so the argv carries exactly them. */
  readonly brief: string
}

/**
 * Step 4's brief, built from the task's bytes as step 1 read them, which
 * are the bytes the copy is published with, and refused with
 * `TaskReviewBriefTooLarge` when it does not fit one argument and with
 * `TaskReviewBriefHasNul` when it holds a NUL, which no argument can
 * carry (correction 1, finding F3). A task file too large for any brief
 * was refused in step 1, unread (the owner's ruling R6). Nothing is
 * published yet.
 */
const stagedReview = (input: StageInput) =>
  Effect.gen(function* () {
    const text = taskReviewBrief({
      task: yield* strictText(input.task.path, input.task.bytes),
      includeCopies: Arr.map(input.includes, (_include, index) =>
        input.files.include(index),
      ),
      headRevision: input.head,
      worktree: input.worktree,
      rulings: input.rulings,
    })
    const briefBytes = yield* utf8Bytes(text)
    if (!briefFits(briefBytes.byteLength)) {
      return yield* new TaskReviewBriefTooLarge({
        bytes: briefBytes.byteLength,
        limit: maxBriefBytes,
      })
    }
    const nul = briefNulOffset(briefBytes)
    if (Option.isSome(nul)) {
      return yield* new TaskReviewBriefHasNul({
        taskPath: input.task.path,
        offset: nul.value,
      })
    }
    const brief = yield* strictText(input.files.brief, briefBytes)
    return { input, briefBytes, brief } satisfies Staged
  })

/**
 * Step 4's publications, the copies then the brief, and the
 * `TaskReviewIntended` that names them with their digests. Each holds the
 * task's text or an include's, so each is published at mode 0600 through
 * `publishPrivate`, whatever the umask or the state directory's mode
 * (correction 3, finding F4): a task file only its owner may read is
 * never copied where another local user can read it.
 */
const published = (context: TaskReviewContext, staged: Staged) =>
  Effect.gen(function* () {
    const { stateFiles } = context.capabilities
    const { files } = staged.input
    const taskSha256 = yield* stateFiles.publishPrivate(
      files.task,
      staged.input.task.bytes,
    )
    const publishInclude = (include: RegularFile, index: number) =>
      Effect.map(
        stateFiles.publishPrivate(files.include(index), include.bytes),
        (sha256) => ({
          source: include.path,
          copy: files.include(index),
          sha256,
        }),
      )
    const includes = yield* Effect.forEach(
      staged.input.includes,
      publishInclude,
    )
    const briefSha256 = yield* stateFiles.publishPrivate(
      files.brief,
      staged.briefBytes,
    )
    return new TaskReviewIntended({
      opId: files.opId,
      taskPath: staged.input.task.path,
      taskCopy: files.task,
      taskSha256,
      includes,
      headRevision: staged.input.head,
      worktree: staged.input.worktree,
      client: reviewer,
      brief: { path: files.brief, sha256: briefSha256 },
    })
  })

/** What steps 6 to 8 run with. */
interface LaunchInput {
  readonly intended: TaskReviewIntended
  readonly files: TaskReviewFiles
  readonly position: LogPosition
  readonly brief: string
  readonly worktree: string
}

/**
 * Step 6's launch: the two staging files made empty at mode 0600 first,
 * then Codex in the worktree with the review profile and the reviewer's
 * environment, then `TaskReviewLaunched`, then the run to its end and
 * steps 6 to 8 after it (task-review-record.ts). The raw output streams
 * into its staging file by appending, and Codex writes its final message
 * over the existing one, so each keeps the mode 0600 it was made with and
 * no other local user can read the output, which may quote the task
 * (correction 3, finding F4).
 */
const launched = (context: TaskReviewContext, input: LaunchInput) =>
  Effect.gen(function* () {
    const { capabilities, settings } = context
    yield* Effect.forEach(
      [input.files.streaming, input.files.lastMessageStaging],
      (path) => capabilities.stateFiles.publishPrivate(path, new Uint8Array()),
      { discard: true },
    )
    const started = capabilities.startClient({
      argv: codexReviewArgv({
        brief: input.brief,
        lastMessageFile: input.files.lastMessageStaging,
      }),
      cwd: input.worktree,
      env: reviewerEnvironment(
        capabilities.parentEnvironment,
        codexHomePaths(settings.stateDir),
      ),
      rawPath: input.files.streaming,
    })
    const running = yield* Effect.mapError(started, (failed) =>
      briefRedacted(failed, input),
    )
    const launch = new TaskReviewLaunched({
      opId: input.files.opId,
      pgid: running.pgid,
      leaderStartedAt: running.leaderStartedAt,
    })
    const position = yield* capabilities.log.append(input.position, [launch])
    return yield* recordedTaskReview(context, {
      running,
      files: input.files,
      position,
    })
  })

/**
 * A start failure with the brief redacted from its argv and its reason
 * (owner ruling R4, F2): the CLI prints every field of a failure, and the
 * brief holds the task's text, so each element and the reason name the
 * brief's published copy in its place (`withoutBrief`). The program, the
 * other arguments and the reason's diagnostic are kept.
 */
const briefRedacted = (failed: ClientStartFailed, input: LaunchInput) => {
  const redacted = (text: string) =>
    withoutBrief(text, input.brief, input.files.brief)
  return new ClientStartFailed({
    argv: Arr.map(failed.argv, redacted),
    reason: redacted(failed.reason),
  })
}
