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
//    rulings in force from the log (dogfood-18 owner ruling 3), and refused
//    when it is too long for one argument or holds a NUL, which no argument
//    can carry; then
//    the copies (`task-review.<opId>.task.md`, `.include-<n>`) and the
//    brief (`.brief.md`) are published, flat in the state directory, at
//    mode 0600, as is every later file of the review (correction 3, F4).
// 5. One UTC process listing for the launcher record, then
//    `TaskReviewIntended`, with the copies' digests, and right after it in
//    the same append `LauncherRecorded` (dogfood-21 owner ruling 4); once
//    it is appended the review is announced (`announce`, dogfood-19 owner
//    ruling 3).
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
import { configuredCodexPin } from "../features/codex-home.ts"
import { pinOf } from "../domain/client-pins.ts"
import { Effect, Option } from "effect"
import { TaskReview } from "../domain/session-commands.ts"
import { maxBriefBytes } from "../domain/task-review.ts"
import { requireVerifiedPin } from "../features/codex-home.ts"
import { foldSession } from "../features/session.ts"
import { type InspectPath, inspectPath } from "../runtime/file-presence.ts"
import { startGit, startGitBytes } from "../runtime/git.ts"
import { entryPresent } from "../runtime/launch-entry-identity.ts"
import { ownerChecks, readLog, requireAllowed } from "./command-start.ts"
import { productionWithoutLedger } from "./production.ts"
import { readConfiguration } from "./production-target.ts"
import { gitHomePath } from "./git-home.ts"
import { readWorktreeEntry } from "./worktree-entries.ts"
import { readUncommittedWith } from "./worktree-uncommitted.ts"
import { reviewer } from "./task-review-context.ts"
import type {
  TaskReviewContext,
  TaskReviewOptions,
} from "./task-review-context.ts"
import { regularFile, taskFileOf } from "./task-review-paths.ts"
import { allowedOn, requireLogin } from "./task-review-checks.ts"
import { launched } from "./task-review-launch.ts"
import { launcherRecord } from "./launcher-record.ts"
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

/** The project log's name in the state directory, as production opens it. */
const logFileName = "log.sqlite"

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
      const { capabilities, settings } = context
      yield* capabilities.lock
      const inputs = yield* inspectedInputs(context, options)
      const read = yield* readLog(capabilities.log)
      const allowed = yield* allowedOn(context, read)
      yield* requireLogin(settings.stateDir)
      yield* capabilities.prepareCodexHome
      const ready = yield* publishedReview(context, read, inputs, allowed)
      const launcher = yield* launcherRecord(capabilities, ready.intended.opId)
      const position = yield* capabilities.log.append(read.position, [
        ready.intended,
        launcher,
      ])
      yield* capabilities.announce(ready.intended.opId)
      return yield* launched(context, {
        intended: ready.intended,
        files: ready.files,
        position,
        brief: ready.brief,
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
      const { pins, stateDir } = yield* readConfiguration(configPath)
      yield* Effect.fromResult(
        requireVerifiedPin(configuredCodexPin(pinOf(pins, reviewer))),
      )
      yield* rulesOnEmptyLog(stateDir)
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

/**
 * Step 1 before the context is built: the task's path with the cap and each
 * include's path inspected, so a refusal creates no state (correction 1,
 * finding F1).
 */
const inspectedPaths = (inspect: InspectPath, options: TaskReviewOptions) =>
  Effect.gen(function* () {
    yield* taskFileOf(inspect, options.taskFile, Option.some(maxBriefBytes))
    yield* Effect.forEach(
      options.includes,
      (path) => regularFile(inspect(path)),
      { discard: true },
    )
  })

/**
 * With nothing at the project log's path, the `TaskReview` rules on an empty
 * log, which refuse for the worktree no log records (`CommandRefused`).
 */
const rulesOnEmptyLog = (stateDir: string) =>
  Effect.gen(function* () {
    if (yield* entryPresent(`${stateDir}/${logFileName}`)) return
    const { state } = foldSession([])
    yield* requireAllowed(new TaskReview(), state, {
      ...ownerChecks(false, []),
      provider: reviewer,
      pinMatches: true,
    })
  })
