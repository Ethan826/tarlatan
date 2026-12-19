// Task review (dogfood-17; design "The launch protocol") runs on the
// supervisor worktree with the chosen client's review profile, with or
// without a session open. No session attempt, grant, snapshot, kept ref,
// session line, rounds or handoff approval. Under the project lock:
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
// 2. For Codex, the configured pin and model must be the verified pair or one
//    the owner accepted (`requireTrustedReviewPin`, dogfood-29 and -31);
//    then the `TaskReview` rules: the lock, no held
//    restore, the worktree check, the chosen client against its pin, no
//    non-quota hold. The holds are the log's; the shared ledger is never
//    opened or read (correction 2, F3). Then whether the worktree is
//    clean, or the digest of its uncommitted changes against the revision
//    the worktree check returned, which the intent records and the brief
//    names, with HEAD read again after the observation's last read (owner
//    ruling R4, F3; dogfood-18a; worktree-uncommitted.ts): the reviewer
//    reads the live worktree, launching after the observation.
// 3. For Claude, publish the review settings. For Codex, the home must pass
//    `review`'s judgment and the
//    reviewer's login must be in it, both judged without creating
//    anything (correction 2, F2; correction 4, F4); then the home is
//    prepared, then the scratch directory, and the review's profile is
//    checked against a stand-in in it for the worktree's full recorded
//    identity (review-scratch.ts; dogfood-33 ruling 1).
// 4. The brief is built from the task's bytes, holding the task's text
//    exactly as decoded (dogfood-18a ruling 4) and the task path's
//    rulings in force from the log (dogfood-18 owner ruling 3), and refused
//    when it is too long for one argument or holds a NUL, which no argument
//    can carry; then
//    the copies (`task-review.<opId>.task.md`, `.include-<n>`) and the
//    brief (`.brief.md`) are published, flat in the state directory, at
//    mode 0600, as is every later file of the review (correction 3, F4).
// 5. For Codex, the temporary directory `task-review.<opId>.<unique>` is
//    named from the intended op id, its profile checked on it by identity;
//    a failed creation appends nothing, and release is a scoped finalizer
//    (launch-scratch.ts; dogfood-33 ruling 2). Then for either client, one
//    UTC process listing for the launcher record; `TaskReviewIntended`
//    with the copies' digests and `LauncherRecorded` in the same append
//    (dogfood-21 owner ruling 4); announce once appended (dogfood-19 ruling 3).
// 6. The chosen client starts in the worktree with its review profile:
//    Codex with `codexReviewArgv`, its configured model and
//    `reviewerEnvironment` with the scratch variables; Claude with
//    `claudeReviewArgv` and the Claude review environment. Then
//    `TaskReviewLaunched`; once it exits, publish the raw output, final
//    message (Codex's `.last-message.txt.streaming` or Claude's last
//    result), handoff and, when findings decoded on a usable outcome,
//    the draft with qualified ids
//    (`.raw.jsonl`, `.last-message.txt`, `.handoff.md`,
//    `.findings-draft.md`).
// 7. For Codex, the rollout is found as `review` finds it and copied to
//    `.rollout.jsonl`.
// 8. `TaskReviewRecorded`.
//
// A failure at any point stops the command and records nothing more: an
// intended review with no record is shown as incomplete by `task status`.
// A failure to start the client names the brief's copy in place of the brief,
// which holds the task's text (owner ruling R4, F2).
import { Effect, Match } from "effect"
import { type Client, Clients } from "../domain/clients.ts"
import { taskReviewerOf } from "../domain/task-rulings.ts"
import type { RecordedGitIdentity } from "../domain/session.ts"
import { claudeReviewPieces } from "./claude-reviewer.ts"
import type { ReviewerAdmitted } from "./review-clients.ts"
import { type InspectPath, inspectPath } from "../runtime/file-presence.ts"
import { startGit, startGitBytes } from "../runtime/git.ts"
import { readLog } from "./command-start.ts"
import { productionWithoutLedger } from "./production.ts"
import { readConfiguration } from "./production-target.ts"
import { gitHomePath } from "./git-home.ts"
import { readWorktreeEntry } from "./worktree-entries.ts"
import { readUncommittedWith } from "./worktree-uncommitted.ts"
import type {
  TaskReviewContext,
  TaskReviewOptions,
} from "./task-review-context.ts"
import { inspectedPaths, rulesOnEmptyLog } from "./task-review-before.ts"
import { allowedOn, requireLogin, reviewerPin } from "./task-review-checks.ts"
import {
  intendedAndLaunched,
  taskReviewScratchPrefix,
} from "./task-review-launch.ts"
import {
  admittedReviewScratch,
  preparedReviewScratch,
} from "./review-scratch.ts"
import { inspectedInputs } from "./task-review-paths.ts"
import { publishedReview } from "./task-review-stage.ts"

/**
 * The owner's words for `task review` in production: the task file and the
 * includes, and whether `--follow` was given, which chooses the production
 * `show` (dogfood-19 owner ruling 2).
 */
export interface ProductionTaskReviewOptions extends TaskReviewOptions {
  readonly follow: boolean
}

/**
 * Runs `task review` (see the module comment) and returns its
 * `TaskReviewRecorded`. Fails with `NotARegularFile`, `PathUnreadable`,
 * `ClientUnpinned`, `CodexPinUnverified`, `CommandRefused`,
 * `GitCommandFailed`, `GitOutputUndecodable`, `UncommittedEntryUnreadable`,
 * `WorktreeHeadMoved`, `CodexHomeRefused`, `CodexLoginMissing`,
 * `FileNotUtf8`, `TaskReviewBriefTooLarge` or `TaskReviewBriefHasNul` before
 * anything is published or appended, and with any capability's failure,
 * after which nothing more is written.
 */
export const taskReview = (
  context: TaskReviewContext,
  options: TaskReviewOptions,
) =>
  Effect.gen(function* () {
    const { capabilities, settings } = context
    yield* capabilities.lock
    const inputs = yield* inspectedInputs(context, options)
    const read = yield* readLog(capabilities.log)
    const client = taskReviewerOf(settings.taskReview, options.client)
    const allowed = yield* allowedOn(context, read, client)
    const admitted = yield* preparedReviewer(context, client, allowed.identity)
    const ready = yield* publishedReview(context, read, inputs, allowed, client)
    return yield* intendedAndLaunched(context, {
      ready,
      admitted,
      position: read.position,
      worktree: allowed.worktree,
    })
  }).pipe(Effect.scoped)

/**
 * `task review` for the configuration at `configPath` (correction 1, F1;
 * correction 2, F2 and F3). Refusals from the paths, configuration and log
 * alone precede context construction: they create no state or ledger
 * directory, target binding, git home or store. Inspect every task and
 * include path with `inspectPath`, require the chosen client's pin
 * (`ClientUnpinned`) and, for Codex, the verified or accepted pin/model pair
 * (`CodexPinUnverified`), then apply the `TaskReview` rules if no log exists,
 * refusing for the worktree no log records (`CommandRefused`). With no log
 * the installed client is presumed to match its pin because its version is
 * read in the state directory, which may not exist yet. Build the context
 * with `productionWithoutLedger`, since task review never reads the shared
 * ledger, then {@link taskReview} inspects the paths and checks the pin
 * again under the lock (owner ruling 3, steps 1 and 2). The Codex login
 * check creates nothing either.
 */
export const productionTaskReview = (
  configPath: string,
  environment: Readonly<Record<string, string | undefined>>,
  options: ProductionTaskReviewOptions,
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
    options: ProductionTaskReviewOptions,
  ) =>
    Effect.gen(function* () {
      yield* inspectedPaths(inspect, options)
      const config = yield* readConfiguration(configPath)
      const client = taskReviewerOf(config.taskReview, options.client)
      yield* reviewerPin(config, client)
      yield* rulesOnEmptyLog(config.stateDir, client)
      const built = yield* productionWithoutLedger(
        configPath,
        environment,
        options.follow,
      )
      return yield* taskReview(
        {
          capabilities: {
            ...built.capabilities,
            inspectPath: inspect,
            readUncommitted: uncommittedIn(built.settings.stateDir),
          },
          settings: built.settings,
        },
        options,
      )
    })

/** Prepares only the selected client's review profile. */
const preparedReviewer = (
  context: TaskReviewContext,
  client: Client,
  identity: RecordedGitIdentity,
) =>
  Match.value(client).pipe(
    Match.when(Clients.Claude, () =>
      claudeReviewPieces(context).prepare(identity),
    ),
    Match.when(Clients.Codex, () => preparedCodex(context, identity)),
    Match.exhaustive,
  )

/** Codex alone checks its login and prepares its per-review scratch. */
const preparedCodex = (
  context: TaskReviewContext,
  identity: RecordedGitIdentity,
) =>
  Effect.gen(function* () {
    yield* requireLogin(context.settings.stateDir)
    yield* context.capabilities.prepareCodexHome
    const scratch = yield* preparedReviewScratch(
      context,
      identity,
      taskReviewScratchPrefix,
    )
    return ((opId, watch) =>
      admittedReviewScratch(
        context,
        scratch,
        watch,
        `${taskReviewScratchPrefix}${opId}.`,
      )) satisfies ReviewerAdmitted
  })

/**
 * The production reading of the worktree's uncommitted changes, run with
 * git's private HOME in the state directory `stateDir`.
 */
const uncommittedIn = (stateDir: string) =>
  productionUncommitted(gitHomePath(stateDir))

/** The production reading of uncommitted changes, given git's HOME. */
const productionUncommitted = readUncommittedWith(
  startGit,
  startGitBytes,
  readWorktreeEntry,
)
