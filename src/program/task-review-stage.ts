// Step 4 of a task review: the brief built from the bytes step 1 read, and
// the copies and the brief published at mode 0600 with the intent naming them.
import { Array as Arr, Effect, Option, Record } from "effect"
import {
  type ReviewedWorktree,
  TaskReviewIntended,
  type TaskRulingAdded,
} from "../domain/events.ts"
import { type Revision } from "../domain/ids.ts"
import {
  TaskReviewBriefHasNul,
  TaskReviewBriefTooLarge,
  maxBriefBytes,
} from "../domain/task-review.ts"
import { briefFits, briefNulOffset } from "../features/task-review-log.ts"
import { taskReviewBrief } from "../format/task-review-brief.ts"
import { strictText, utf8Bytes } from "./client-output.ts"
import type { TaskReviewFiles } from "./task-review-files.ts"
import type { Client } from "../domain/clients.ts"
import { type TaskReviewContext } from "./task-review-context.ts"
import type { RegularFile } from "./task-review-paths.ts"
import { OpId } from "../domain/ids.ts"
import { rulingsInForce, taskRulingsOfPath } from "../features/task-rulings.ts"
import type { LogRead } from "./command-start.ts"
import { taskReviewFilesOf } from "./task-review-files.ts"
import type { TaskPathLocation } from "../format/task-review-paths.ts"

/**
 * What step 4 starts from: the files step 1 read, the review's files,
 * the worktree's HEAD and whether it held uncommitted changes.
 */
interface StageInput {
  readonly location: TaskPathLocation
  readonly client: Client
  readonly task: RegularFile
  readonly includes: ReadonlyArray<RegularFile>
  readonly files: TaskReviewFiles
  readonly head: Revision
  readonly worktree: ReviewedWorktree
  /**
   * The task path's rulings in force, which the brief lists (dogfood-18 owner
   * ruling 3).
   */
  readonly rulings: ReadonlyArray<TaskRulingAdded>
}

/** What step 4 built, before anything is published. */
interface Staged {
  readonly input: StageInput
  readonly briefBytes: Uint8Array
  /**
   * The brief as text, decoded from `briefBytes`, so the argv carries exactly
   * them.
   */
  readonly brief: string
}

/** Observed revision, recorded root and whether the worktree was clean. */
export interface ReviewObservation {
  readonly head: Revision
  readonly worktree: string
  readonly uncommitted: ReviewedWorktree
}

/**
 * Step 4 with its inputs: the review's fresh files named, the brief staged
 * with the rulings in force on the task's path (dogfood-18 owner
 * ruling 3), and everything published with the intent that names it.
 */
export const publishedReview = (
  context: TaskReviewContext,
  read: LogRead,
  inputs: {
    readonly task: RegularFile
    readonly includes: ReadonlyArray<RegularFile>
  },
  allowed: ReviewObservation,
  client: Client,
) =>
  Effect.gen(function* () {
    const { stateDir } = context.settings
    const files = taskReviewFilesOf(
      stateDir,
      OpId.make(yield* context.capabilities.newId),
    )
    const staged = yield* stagedReview({
      ...inputs,
      client,
      files,
      head: allowed.head,
      worktree: allowed.uncommitted,
      location: reviewLocation(context, allowed.worktree),
      rulings: rulingsInForce(taskRulingsOfPath(read.events, inputs.task.path)),
    })
    const intended = yield* published(context, staged)
    return { files, brief: staged.brief, intended }
  })

/** The recorded root and tl's parent HOME before wiring the reviewer. */
const reviewLocation = (
  context: TaskReviewContext,
  worktreeRoot: string,
): TaskPathLocation => ({
  worktreeRoot,
  home: Record.get(context.capabilities.parentEnvironment, "HOME"),
})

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
      client: input.client,
      task: yield* strictText(input.task.path, input.task.bytes),
      includeCopies: Arr.map(input.includes, (_include, index) =>
        input.files.include(index),
      ),
      headRevision: input.head,
      worktree: input.worktree,
      rulings: input.rulings,
      ...input.location,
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
    const includes = yield* Effect.forEach(
      staged.input.includes,
      (include, index) => copiedInclude(stateFiles, files, include, index),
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
      client: staged.input.client,
      brief: { path: files.brief, sha256: briefSha256 },
    })
  })

/** One include's copy published at mode 0600, as the intent records it. */
const copiedInclude = (
  stateFiles: TaskReviewContext["capabilities"]["stateFiles"],
  files: TaskReviewFiles,
  include: RegularFile,
  index: number,
) =>
  Effect.map(
    stateFiles.publishPrivate(files.include(index), include.bytes),
    (sha256) => ({
      source: include.path,
      copy: files.include(index),
      sha256,
    }),
  )
