// `task ruling add --task <file> --text <text> [--supersedes <id>]
// [--settles <opId>:<findingId>]...` (dogfood-18 owner ruling 1; design
// "The commands"): the owner records a ruling on a task file by its path,
// before any session, with one open, or with one awaiting a handoff. It is
// not the session's `ruling add` and never touches the session. Under the
// project lock it reads the log, asks the command rules (the lock and no
// held restore, and nothing else: no worktree check, pin or hold), reads
// the task file as `task review` resolves and reads it, with no byte cap,
// judges `--supersedes` and `--settles` against the path's rulings and
// recorded task reviews, and appends one `TaskRulingAdded`. A refusal
// appends nothing.
//
// In production it runs over its own narrow construction, as `step-ended`
// does (production-exits.ts): the configuration, the target settled as
// `step-ended` settles it, on the recorded target when a binding is
// recorded (`exitTarget`; dogfood-19 owner ruling 5), the state directory,
// the project log, the lock and the task-file read. The task path is
// checked before all of them, opened and judged but not read, so a bad
// task path creates nothing and a held lock fails before any byte of the
// task is read; the one read is under the lock (finding F1 of review
// mxalsemq-oobj49).
// It never opens the shared ledger and never prepares or judges git's
// HOME, so a ledger that cannot be read or a refused git home does not
// stop it.
import { Array as Arr, Effect, Option } from "effect"
import type { Scope } from "effect"
import { TaskRulingAdded } from "../domain/events.ts"
import { type ProjectEvent } from "../domain/project-event.ts"
import type { TaskRulingId } from "../domain/ids.ts"
import { Sha256 } from "../domain/session.ts"
import { AddTaskRuling } from "../domain/session-commands.ts"
import type { SettledFinding } from "../domain/task-rulings.ts"
import { foldSession } from "../features/session.ts"
import { settledRecorded } from "../features/task-review-check.ts"
import {
  nextTaskRulingId,
  settledIds,
  supersedesAllowed,
  taskRulingsOfPath,
} from "../features/task-rulings.ts"
import { inspectPath, inspectPathUnread } from "../runtime/file-presence.ts"
import { openProjectLog } from "../runtime/project-log.ts"
import { tryLock } from "../runtime/project-lock.ts"
import { sha256Of } from "../runtime/state-file-publish.ts"
import { ownerChecks, readLog, requireAllowed } from "./command-start.ts"
import { busyTimeoutMillis } from "./production-capabilities.ts"
import { exitTarget } from "./production-target.ts"
import type { SessionCapabilities } from "./session-context.ts"
import { preparedStoreDirectory } from "./store-directory.ts"
import { taskFileOf } from "./task-review-paths.ts"

/**
 * What `task ruling add` runs over: the log, the lock and the task path's
 * inspection, and nothing else.
 */
export interface TaskRulingContext {
  readonly capabilities: Pick<
    SessionCapabilities,
    "log" | "lock" | "inspectPath"
  >
}

/** The owner's words for `task ruling add`, as the CLI parsed them. */
export interface TaskRulingOptions {
  /** `--task`: the task file as the owner wrote it. */
  readonly taskFile: string
  /**
   * `--text`: the ruling, kept exactly as given; the CLI refuses an empty or
   * blank one.
   */
  readonly text: string
  /**
   * `--supersedes`: the earlier ruling of the same path this one retires, if
   * any.
   */
  readonly supersedes: Option.Option<TaskRulingId>
  /**
   * Each `--settles <opId>:<findingId>`, in the owner's order, repeats
   * included.
   */
  readonly settles: ReadonlyArray<SettledFinding>
}

/**
 * Runs `task ruling add` (see the module comment) and returns the
 * `TaskRulingAdded` it appended: `rulingId` the path's next `T<n>`,
 * counted over the path's rulings with letter case folded; `taskPath`
 * the resolved path; `taskSha256` the digest of the bytes read now; the
 * text as given; `supersedes`; and the settled qualified ids, each once.
 * Fails with `LockHeld` before reading the task file, with
 * `CommandRefused` under a held restore, with `NotARegularFile` or
 * `PathUnreadable` for the task path, with `TaskRulingUnknown` or
 * `TaskRulingSupersededAlready` for `--supersedes`, and with
 * `TaskFindingNotRecorded` for `--settles`; each appends nothing.
 */
export const addTaskRuling = (
  context: TaskRulingContext,
  options: TaskRulingOptions,
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const { capabilities } = context
      yield* capabilities.lock
      const read = yield* readLog(capabilities.log)
      yield* requireAllowed(
        new AddTaskRuling(),
        foldSession(read.events).state,
        ownerChecks(false, Arr.empty()),
      )
      const task = yield* taskFileOf(
        capabilities.inspectPath,
        options.taskFile,
        Option.none(),
      )
      const added = yield* checkedRuling(read.events, task, options)
      yield* capabilities.log.append(read.position, [added])
      return added
    }),
  )

/**
 * `task ruling add` in production for the configuration at `configPath`
 * (`environment` supplies `HOME` for the default ledger directory when no
 * binding is recorded; the ledger itself is never opened), reading the
 * task file under the lock with `inspectPath`. The task path is checked
 * first, before the target is settled, with `inspectPathUnread`, which
 * resolves, opens and judges it but reads no byte, so a task path that is
 * missing or not a regular file fails with nothing created, on first use
 * as well (dogfood-19 owner ruling 5), and a held lock fails with
 * `LockHeld` before any byte of the task is read (finding F1 of review
 * mxalsemq-oobj49); {@link addTaskRuling} reads it once, under the lock,
 * and that read is the one recorded. The target is settled as `step-ended`
 * settles it, with `exitTarget` (dogfood-19 owner ruling 5): with a
 * binding, the recorded target, whose layout is checked, its ledger
 * directory included, whatever the configuration names, so a configured
 * ledger directory that cannot be reached, or a configuration naming
 * another target, does not stop it; with none, the configured target and
 * layout. It records no binding. Then the state directory is judged and
 * made when missing, the log and the lock are opened there, and
 * {@link addTaskRuling} runs with `inspectPath`. A test sees the reads of
 * both phases by recording node:fs (production-task-ruling-reads.test.ts).
 */
export const productionAddTaskRuling = (
  configPath: string,
  environment: Readonly<Record<string, string | undefined>>,
  options: TaskRulingOptions,
): Effect.Effect<TaskRulingAdded, unknown, Scope.Scope> =>
  Effect.gen(function* () {
    yield* taskFileOf(inspectPathUnread, options.taskFile, Option.none())
    const { config } = yield* exitTarget(configPath, environment)
    const stateDir = yield* preparedStoreDirectory(config.stateDir)
    const logPath = `${stateDir}/log.sqlite`
    const context: TaskRulingContext = {
      capabilities: {
        log: yield* openProjectLog(logPath, busyTimeoutMillis),
        lock: tryLock(`${stateDir}/lock.sqlite`),
        inspectPath,
      },
    }
    return yield* addTaskRuling(context, options)
  })

/**
 * The `TaskRulingAdded` for the task read as `task`, once `--supersedes`
 * names an earlier ruling of the same path that is not yet retired and each
 * `--settles` names a finding recorded in a review of it.
 */
const checkedRuling = (
  events: ReadonlyArray<ProjectEvent>,
  task: { readonly path: string; readonly bytes: Uint8Array },
  options: TaskRulingOptions,
) =>
  Effect.gen(function* () {
    const rulings = taskRulingsOfPath(events, task.path)
    yield* Effect.fromResult(
      supersedesAllowed(rulings, task.path, options.supersedes),
    )
    yield* Effect.fromResult(
      settledRecorded(events, task.path, options.settles),
    )
    return new TaskRulingAdded({
      rulingId: nextTaskRulingId(rulings),
      taskPath: task.path,
      taskSha256: Sha256.make(sha256Of(task.bytes)),
      text: options.text,
      supersedes: options.supersedes,
      settles: settledIds(options.settles),
    })
  })
