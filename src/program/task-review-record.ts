// A task review's files and the steps after its reviewer started
// (dogfood-17 owner ruling 3, steps 6 to 8): the output shown and kept,
// the raw output, the final message Codex wrote to its staging path
// (correction 1, F9), empty when it wrote none (correction 3, F5), and the
// handoff, each published at mode 0600 through the atomic, flushed
// private state-file writer once the leader exited (correction 3, F4), the
// outcome classified as a reviewer's, the findings draft published when
// the record carries findings, the rollout found as `review` finds it,
// and `TaskReviewRecorded`. Every file is flat in the state directory,
// named `task-review.<opId>.<kind>` (design review M1).
import { Array as Arr, Effect, Option, Result, Stream } from "effect"
import {
  type LogPosition,
  type RecordedFile,
  RolloutMissing,
  RolloutRecorded,
  TaskReviewRecorded,
} from "../domain/events.ts"
import type { Findings } from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"
import { Roles } from "../domain/roles.ts"
import { classifyAttempt } from "../features/step-outcome.ts"
import { recordedFindings } from "../features/task-review.ts"
import { renderFindingsDraft } from "../format/findings.ts"
import type { RunningClient } from "../runtime/spawn.ts"
import { strictUtf8 } from "../runtime/strict-utf8.ts"
import { shown } from "./attempt-run.ts"
import { codexDecoded, utf8Bytes } from "./client-output.ts"
import { findingsOfMessage } from "./review.ts"
import { type FoundRollout, foundRollout } from "./review-rollout.ts"
import type { SessionCapabilities, SessionSettings } from "./session-context.ts"

/** The files of task review `opId`, all in the state directory: `<stateDir>/task-review.<opId>.<kind>`. */
export interface TaskReviewFiles {
  readonly opId: OpId
  /** The task's published copy, which the brief's text and `taskSha256` come from. */
  readonly task: string
  /** The published copy of the include at `index` in the owner's order, counted from 0 and named from 1. */
  readonly include: (index: number) => string
  /** The exact brief Codex receives. */
  readonly brief: string
  /** The published raw output. */
  readonly raw: string
  /** Where the raw output streams while Codex runs. */
  readonly streaming: string
  /** The published handoff: the final message, empty when Codex wrote none. */
  readonly handoff: string
  /** The published final message: what Codex wrote to its staging file, empty when it wrote nothing (correction 3, finding F5). */
  readonly lastMessage: string
  /** Where Codex writes its final message, before it is published at `lastMessage` (correction 1, finding F9). */
  readonly lastMessageStaging: string
  /** The findings draft, with qualified ids, published when the record carries findings. */
  readonly draft: string
  /** The published copy of the review's Codex rollout. */
  readonly rollout: string
}

/** What steps 6 to 8 read and write: a task review's capabilities among a session command's, and its state directory. */
export interface TaskReviewRecordContext {
  readonly capabilities: Pick<
    SessionCapabilities,
    "log" | "stateFiles" | "show" | "walkFiles"
  >
  readonly settings: Pick<SessionSettings, "stateDir">
}

/** What steps 6 to 8 run from: the running reviewer, the review's files and the log position after its launch. */
export interface RecordInput {
  readonly running: RunningClient
  readonly files: TaskReviewFiles
  readonly position: LogPosition
}

/** The files of task review `opId` in `stateDir` (design review M1). */
export const taskReviewFilesOf = (
  stateDir: string,
  opId: OpId,
): TaskReviewFiles => {
  const stem = `${stateDir}/task-review.${opId}`
  return {
    opId,
    task: `${stem}.task.md`,
    include: (index) => `${stem}.include-${String(index + 1)}`,
    brief: `${stem}.brief.md`,
    raw: `${stem}.raw.jsonl`,
    streaming: `${stem}.raw.jsonl.streaming`,
    handoff: `${stem}.handoff.md`,
    lastMessage: `${stem}.last-message.txt`,
    lastMessageStaging: `${stem}.last-message.txt.streaming`,
    draft: `${stem}.findings-draft.md`,
    rollout: `${stem}.rollout.jsonl`,
  }
}

/**
 * Steps 6 to 8 once the reviewer started and its launch was appended:
 * shows each output line, waits for the leader's exit, publishes the raw
 * output, the final message and the handoff, each at mode 0600 (the final
 * message and the handoff empty when Codex wrote none, or removed its
 * staging file, so the record always names and hashes all three;
 * correction 3, findings F4 and F5), classifies the outcome as a
 * reviewer's, publishes the draft when the record carries findings, finds
 * the rollout, and appends and returns `TaskReviewRecorded`.
 */
export const recordedTaskReview = (
  context: TaskReviewRecordContext,
  input: RecordInput,
) =>
  Effect.gen(function* () {
    const { stateFiles, show } = context.capabilities
    const { files } = input
    const lines = Arr.fromIterable(
      yield* Stream.runCollect(
        Stream.tap(input.running.lines, (line) => show(shown(line))),
      ),
    )
    const exit = yield* input.running.exit
    const raw = yield* publishedFile(
      context,
      files.raw,
      yield* stateFiles.read(files.streaming),
    )
    const message = yield* stateFiles.readIfPresent(files.lastMessageStaging)
    const handoffBytes = Option.getOrElse(message, () => new Uint8Array())
    const lastMessage = yield* publishedFile(
      context,
      files.lastMessage,
      handoffBytes,
    )
    const handoff = yield* publishedFile(context, files.handoff, handoffBytes)
    const decoded = {
      client: codexDecoded(lines),
      findings: findingsOfMessage(strictUtf8(handoffBytes)),
    }
    const outcome = classifyAttempt(Roles.Reviewer, exit, decoded)
    const findings = recordedFindings(outcome, decoded.findings)
    const draft = yield* publishedDraft(context, files, findings)
    const rollout = yield* Effect.result(
      foundRollout(context, lines, files.rollout),
    )
    const recorded = new TaskReviewRecorded({
      opId: files.opId,
      outcome,
      findings,
      rollout: Result.match(rollout, {
        onSuccess: rolloutRecorded(files),
        onFailure: rolloutMissing,
      }),
      files: { raw, handoff, lastMessage, draft },
    })
    yield* context.capabilities.log.append(input.position, [recorded])
    return recorded
  })

/**
 * Publishes `bytes` at `path` at mode 0600 and returns the file with the
 * digest the publication gave. Every file a task review publishes after
 * its reviewer ran can quote the task, so none is left for the umask to
 * decide (correction 3, finding F4).
 */
const publishedFile = (
  context: TaskReviewRecordContext,
  path: string,
  bytes: Uint8Array,
) =>
  Effect.map(
    context.capabilities.stateFiles.publishPrivate(path, bytes),
    (sha256): RecordedFile => ({ path, sha256 }),
  )

/**
 * Publishes the findings draft with qualified ids (dogfood-14 owner ruling
 * 7) when the record carries `findings`, and nothing otherwise, so a
 * review whose findings are absent leaves no draft. Returns the draft with
 * the digest its publication gave, which the record keeps so `task status`
 * judges it (correction 2, finding F5); none when nothing was published.
 */
const publishedDraft = (
  context: TaskReviewRecordContext,
  files: TaskReviewFiles,
  findings: Option.Option<Findings>,
) =>
  Effect.transposeOption(
    Option.map(findings, (decoded) =>
      Effect.flatMap(
        utf8Bytes(renderFindingsDraft(files.opId, decoded)),
        (bytes) => publishedFile(context, files.draft, bytes),
      ),
    ),
  )

/** The record of a rollout found and copied to the review's rollout file. */
const rolloutRecorded = (files: TaskReviewFiles) => (found: FoundRollout) =>
  new RolloutRecorded({
    threadId: found.threadId,
    sourcePath: found.sourcePath,
    rolloutPath: files.rollout,
    rolloutSha256: found.rolloutSha256,
  })

/** The record of a rollout not recorded, for `reason`. */
const rolloutMissing = (reason: string) => new RolloutMissing({ reason })
