// A task review's output files, outcome and atomic record and cost append
// (dogfood-17 owner ruling 3, steps 6 to 8).
import { Array as Arr, Effect, Match, Option, Stream } from "effect"
import {
  type LogPosition,
  type RecordedFile,
  TaskReviewRecorded,
} from "../domain/events.ts"
import { type Client, Clients } from "../domain/clients.ts"
import type { Findings } from "../domain/findings.ts"
import { Roles } from "../domain/roles.ts"
import { classifyAttempt } from "../features/step-outcome.ts"
import { recordedFindings } from "../features/task-review-log.ts"
import { renderFindingsDraft } from "../format/findings.ts"
import type { RunningClient } from "../runtime/client-launch.ts"
import { strictUtf8 } from "../runtime/strict-utf8.ts"
import { modelRefusedNotice } from "./after-result.ts"
import {
  claudeDecoded,
  claudeHandoff,
  codexDecoded,
  shown,
  utf8Bytes,
} from "./client-output.ts"
import { findingsOfMessage } from "./review-findings.ts"
import { taskReviewNotice } from "./review-incomplete-notice.ts"
import { rolloutRecord } from "./task-review-rollout.ts"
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
  readonly client: Client
  readonly running: RunningClient
  readonly files: TaskReviewFiles
  readonly position: LogPosition
  readonly taskPath: string
}

/**
 * Steps 6 to 8: shows each line, waits for the leader's exit, publishes
 * output, classifies the review, publishes any recorded findings' draft,
 * records the rollout and reads cost from the published raw file. Appends
 * `TaskReviewRecorded` then `StepCostRecorded` atomically (dogfood-20),
 * reports recovery notices and returns the record to be printed unchanged.
 */
export const recordedTaskReview = (
  context: TaskReviewRecordContext,
  input: RecordInput,
) =>
  Effect.gen(function* () {
    const ran = yield* ranOutput(context, input.running)
    const published = yield* publishedOutput(context, input, ran.lines)
    const classified = classifiedOutput(
      ran,
      published.handoffBytes,
      input.client,
    )
    const recorded = yield* reviewRecord(
      context,
      input,
      ran,
      published,
      classified,
    )
    const cost = yield* taskReviewCost(context, input)
    yield* context.capabilities.log.append(input.position, [recorded, cost])
    yield* modelRefusedNotice(context.settings, classified.client, ran.exit)
    yield* taskReviewNotice(context, input, classified.outcome, published)
    return recorded
  })

/** Publishes the findings and rollout and assembles the review record. */
const reviewRecord = (
  context: TaskReviewRecordContext,
  input: RecordInput,
  ran: Effect.Success<ReturnType<typeof ranOutput>>,
  published: Effect.Success<ReturnType<typeof publishedOutput>>,
  classified: ReturnType<typeof classifiedOutput>,
) =>
  Effect.gen(function* () {
    const { files } = input
    const draft = yield* publishedDraft(context, files, classified.findings)
    const rollout = yield* rolloutRecord(context, ran.lines, input)
    return new TaskReviewRecorded({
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
  })

/**
 * The review's cost, read back from its published raw file, never from the
 * lines shown; appended right after `TaskReviewRecorded` (dogfood-20 owner
 * rulings 3 and 4). Codex's cost names its configured model.
 */
const taskReviewCost = (context: TaskReviewRecordContext, input: RecordInput) =>
  recordedCost(context.capabilities.stateFiles, {
    opId: input.files.opId,
    client: input.client,
    rawPath: input.files.raw,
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
 * Raw output, final message and handoff at mode 0600. Empty message files
 * if none was left (or Codex removed its staging file) ensure the record
 * names and hashes all three (correction 3, F4 and F5).
 */
const publishedOutput = (
  context: TaskReviewRecordContext,
  input: RecordInput,
  lines: Parameters<typeof claudeHandoff>[0],
) =>
  Effect.gen(function* () {
    const { files } = input
    const { stateFiles } = context.capabilities
    const raw = yield* publishedFile(
      context,
      files.raw,
      yield* stateFiles.read(files.streaming),
    )
    const handoffBytes = yield* handoffOf(context, input, lines)
    const lastMessage = yield* publishedFile(
      context,
      files.lastMessage,
      handoffBytes,
    )
    const handoff = yield* publishedFile(context, files.handoff, handoffBytes)
    return { raw, lastMessage, handoff, handoffBytes }
  })

/** Reads the final message using the selected client's output protocol. */
const handoffOf = (
  context: TaskReviewRecordContext,
  input: RecordInput,
  lines: Parameters<typeof claudeHandoff>[0],
) =>
  Match.value(input.client).pipe(
    Match.when(Clients.Claude, () => claudeHandoff(lines)),
    Match.when(Clients.Codex, () =>
      Effect.map(
        context.capabilities.stateFiles.readIfPresent(
          input.files.lastMessageStaging,
        ),
        Option.getOrElse(() => new Uint8Array()),
      ),
    ),
    Match.exhaustive,
  )

/**
 * The outcome classified as a reviewer's from the exit and the decoded
 * output, and the findings the record carries.
 */
const classifiedOutput = (
  ran: Effect.Success<ReturnType<typeof ranOutput>>,
  handoffBytes: Uint8Array,
  client: Client,
) => {
  const decoded = {
    client:
      client === Clients.Claude
        ? claudeDecoded(ran.lines)
        : codexDecoded(ran.lines),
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
 * Publishes `bytes` at `path` atomically, flushed, at mode 0600, returning
 * the path and digest. Every output file can quote the task, so none is
 * left for the umask to decide (correction 3, F4).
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
