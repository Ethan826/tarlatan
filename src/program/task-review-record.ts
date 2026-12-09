// A task review's files and the steps after its reviewer started
// (dogfood-17 owner ruling 3, steps 6 to 8): the output shown and kept,
// the raw output, the final message Codex wrote to its staging path
// (correction 1, F9), empty when it wrote none (correction 3, F5), and the
// handoff, each published at mode 0600 through the atomic, flushed
// private state-file writer once the leader exited (correction 3, F4), the
// outcome classified as a reviewer's, the findings draft published when
// the record carries findings, the rollout found as `review` finds it,
// and `TaskReviewRecorded` with the review's `StepCostRecorded` after it in
// the same append (dogfood-20). Every file is flat in the state directory,
// named `task-review.<opId>.<kind>` (design review M1).
import { Array as Arr, Effect, Option, Result, Stream } from "effect"
import {
  type LogPosition,
  type RecordedFile,
  RolloutMissing,
  RolloutRecorded,
  TaskReviewRecorded,
} from "../domain/events.ts"
import { Clients } from "../domain/clients.ts"
import type { Findings } from "../domain/findings.ts"
import { Roles } from "../domain/roles.ts"
import { classifyAttempt } from "../features/step-outcome.ts"
import { recordedFindings } from "../features/task-review-log.ts"
import { renderFindingsDraft } from "../format/findings.ts"
import type { RunningClient } from "../runtime/client-launch.ts"
import { strictUtf8 } from "../runtime/strict-utf8.ts"
import { modelRefusedNotice } from "./after-result.ts"
import { codexDecoded, shown, utf8Bytes } from "./client-output.ts"
import { findingsOfMessage } from "./review-findings.ts"
import { taskReviewNotice } from "./review-incomplete-notice.ts"
import { type FoundRollout, foundRollout } from "./review-rollout.ts"
import type { SessionCapabilities, SessionSettings } from "./session-context.ts"
import { recordedCost } from "./step-cost.ts"
import type { TaskReviewFiles } from "./task-review-files.ts"

/**
 * What steps 6 to 8 read and write: a task review's capabilities among a
 * session command's, and its state directory.
 */
export interface TaskReviewRecordContext {
  readonly capabilities: Pick<
    SessionCapabilities,
    "log" | "stateFiles" | "show" | "walkFiles"
  >
  readonly settings: Pick<SessionSettings, "stateDir" | "models">
}

/**
 * What steps 6 to 8 run from: the running reviewer, the review's files, the
 * log position after its launch and the task's path as recorded, which a
 * stopped review's notice names (dogfood-32 ruling 4).
 */
export interface RecordInput {
  readonly running: RunningClient
  readonly files: TaskReviewFiles
  readonly position: LogPosition
  readonly taskPath: string
}

/**
 * Steps 6 to 8 once the reviewer started and its launch was appended:
 * shows each output line, waits for the leader's exit, publishes the raw
 * output, the final message and the handoff, each at mode 0600 (the final
 * message and the handoff empty when Codex wrote none, or removed its
 * staging file, so the record always names and hashes all three;
 * correction 3, findings F4 and F5), classifies the outcome as a
 * reviewer's, publishes the draft when the record carries findings, finds
 * the rollout, reads the review's cost back from the published raw file,
 * and appends `TaskReviewRecorded` with its `StepCostRecorded` right after
 * it, then returns `TaskReviewRecorded`, which is printed unchanged.
 */
export const recordedTaskReview = (
  context: TaskReviewRecordContext,
  input: RecordInput,
) =>
  Effect.gen(function* () {
    const { files } = input
    const ran = yield* ranOutput(context, input.running)
    const published = yield* publishedOutput(context, files)
    const classified = classifiedOutput(ran, published.handoffBytes)
    const draft = yield* publishedDraft(context, files, classified.findings)
    const rollout = yield* rolloutRecord(context, ran.lines, files)
    const recorded = new TaskReviewRecorded({
      opId: files.opId,
      outcome: classified.outcome,
      findings: classified.findings,
      rollout,
      files: {
        raw: published.raw,
        handoff: published.handoff,
        lastMessage: published.lastMessage,
        draft,
      },
    })
    const cost = yield* taskReviewCost(context, files)
    yield* context.capabilities.log.append(input.position, [recorded, cost])
    yield* modelRefusedNotice(context.settings, classified.client, ran.exit)
    yield* taskReviewNotice(context, input, classified.outcome, published)
    return recorded
  })

/**
 * The review's cost, read back from its published raw file, never from the
 * lines shown; appended right after `TaskReviewRecorded` (dogfood-20 owner
 * rulings 3 and 4). The reviewer is always Codex, and its cost names the
 * configured model (dogfood-31 ruling 7).
 */
const taskReviewCost = (
  context: TaskReviewRecordContext,
  files: TaskReviewFiles,
) =>
  recordedCost(context.capabilities.stateFiles, {
    opId: files.opId,
    client: Clients.Codex,
    rawPath: files.raw,
    codexModel: codexModelOf(context),
  })

/** The configured Codex model, the one the argv passed to `-m`. */
const codexModelOf = (context: TaskReviewRecordContext) =>
  context.settings.models[Clients.Codex]

/** The reviewer's output lines, each shown, and its exit once it ends. */
const ranOutput = (context: TaskReviewRecordContext, running: RunningClient) =>
  Effect.gen(function* () {
    const { show } = context.capabilities
    const lines = Arr.fromIterable(
      yield* Stream.runCollect(
        Stream.tap(running.lines, (line) => show(shown(line))),
      ),
    )
    return { lines, exit: yield* running.exit }
  })

/**
 * The raw output, the final message and the handoff published, each at mode
 * 0600; the final message and the handoff are empty when Codex wrote none or
 * removed its staging file, so the record always names and hashes all three
 * (correction 3, findings F4 and F5). `handoffBytes` are the message's bytes.
 */
const publishedOutput = (
  context: TaskReviewRecordContext,
  files: TaskReviewFiles,
) =>
  Effect.gen(function* () {
    const { stateFiles } = context.capabilities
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
    return { raw, lastMessage, handoff, handoffBytes }
  })

/**
 * The outcome classified as a reviewer's from the exit and the decoded
 * output, and the findings the record carries.
 */
const classifiedOutput = (
  ran: Effect.Success<ReturnType<typeof ranOutput>>,
  handoffBytes: Uint8Array,
) => {
  const decoded = {
    client: codexDecoded(ran.lines),
    findings: findingsOfMessage(strictUtf8(handoffBytes)),
  }
  const outcome = classifyAttempt(Roles.Reviewer, ran.exit, decoded)
  return {
    outcome,
    findings: recordedFindings(outcome, decoded.findings),
    client: decoded.client,
  }
}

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

/** The rollout found and copied, or the reason it is not recorded. */
const rolloutRecord = (
  context: TaskReviewRecordContext,
  lines: Parameters<typeof foundRollout>[1],
  files: TaskReviewFiles,
) =>
  Effect.map(
    Effect.result(foundRollout(context, lines, files.rollout)),
    Result.match({
      onSuccess: rolloutRecorded(files),
      onFailure: rolloutMissing,
    }),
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
