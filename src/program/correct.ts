// `correct --findings <file> [--client <client>] [--reason <text>]
// [--waive] --attest` (plan "Slice A2"; dogfood-24 owner ruling 7; Codex
// editing design): the session's recorded corrector, or the `--client`
// a reason departs to, corrects the reviewed tree after a review that
// asked for changes, by default at most twice per session (decision P9),
// a limit `rounds grant` raises (v0.2.0). The protocol is attempt.ts; this
// file is the corrector's plan. Its rules are checked with the snapshot
// awaited before anything is staged (dogfood-22 owner ruling 6); then the
// attribute check runs again, the snapshot is taken and the rules check
// that it is in the accepted set (the reviewed tree or one that changes
// logged since the review reached; dogfood-25 owner ruling 1) and equals
// the current tree, so a stale review or an unlogged edit refuses and
// appends nothing. Batch I is [`ClientChosen` (a departure only),
// `ReviewChecked`, with the changes logged since the review when the
// snapshot is not the reviewed tree, `HandoffApproved`, `Intended`,
// `BriefRecorded`, `SnapshotKept(KeptAtStart)`], the start tree being that
// snapshot (dogfood-8). The brief lists those changes with their patches,
// each read and checked before batch I (correct-consent.ts,
// change-patches.ts), bounded to one argument's limit, with the largest
// patches as pointers as far as needed, else `BriefTooLarge`. Only the
// owner's findings file reaches the corrector: once the brief fits, it is
// published in the state directory, so a refused correction publishes
// nothing (dogfood-26 ruling 9), and its SHA-256 is recorded in
// `HandoffApproved`. The prior handoff is the last implementer's or
// corrector's. The brief also lists the session's owner rulings. What
// differs by client (the pin check, the profile and temporary directory,
// the argv, the environment, the handoff, the decoding and the rollout)
// is editor-clients.ts.
import { type Cause, Effect, Option } from "effect"
import type { Client } from "../domain/clients.ts"
import { Roles } from "../domain/roles.ts"
import { editingChoiceOf } from "../features/command-rules-gate.ts"
import { Correct } from "../domain/session.ts"
import type { SessionFold } from "../domain/session-state.ts"
import {
  briefTreesOf,
  consentOf,
  type CorrectionInputs,
  correctionInputs,
} from "./correct-consent.ts"
import { briefTests, type TestLaunchFailure } from "./test-launch-admitted.ts"
import { type EditorFailure, editorFor } from "./editor-clients.ts"
import { editingIntentEvents } from "./editing-intent.ts"
import { type EditingPlan, startTreeOf } from "./editing-plan.ts"
import type { TestLaunchRefusal } from "./test-launch.ts"
import { correctBrief } from "../format/brief.ts"
import { runAttemptFor } from "./attempt.ts"
import {
  type LaunchPlan,
  noFinishedExtras,
  type PrepareInput,
} from "./launch-plan.ts"
import { withBriefsIntact } from "./brief-files.ts"
import { briefWithin } from "./change-patches.ts"
import { handoffFacts, handoffTextOf, takeSnapshot } from "./handoff-facts.ts"
import { recordedTask } from "./implement.ts"
import type {
  CheckCommandRefused,
  ProfilePathUnsafe,
} from "../format/claude-settings.ts"
import type { StateFileFailed } from "../runtime/state-file-failure.ts"
import type { SessionContext } from "./session-context.ts"
import type { HandoffGitFailure } from "./session-git.ts"
import {
  type BriefTooLarge,
  type ChangedPathsUnread,
  type ChangePatchChanged,
  type ChangePatchUnreadable,
  type FileNotUtf8,
  type FindingsFileUnreadable,
  type RecordedFileChanged,
  type TaskFileChanged,
} from "./session-errors.ts"

/** The owner's options for `correct`. */
export interface CorrectOptions {
  /**
   * `--findings <file>`: the owner's findings, the only ones the corrector
   * sees.
   */
  readonly findingsFile: string
  /**
   * `--waive`: the owner consents to waive a Claude quota hold for this launch.
   */
  readonly waive: boolean
  /**
   * `--attest`: quiescence and inspection since the last attempt (decision
   * P12).
   */
  readonly attest: boolean
  /**
   * The command with `--client` and `--reason` as given (dogfood-24 owner
   * ruling 7); one with neither when absent.
   */
  readonly command?: Correct
}

/** Why a correction stopped in its own steps, before or around the launch. */
export type CorrectFailure =
  | HandoffGitFailure
  | BriefTooLarge
  | ChangedPathsUnread
  | TaskFileChanged
  | RecordedFileChanged
  | FileNotUtf8
  | FindingsFileUnreadable
  | ChangePatchChanged
  | ChangePatchUnreadable
  | StateFileFailed
  | ProfilePathUnsafe
  | CheckCommandRefused
  | TestLaunchRefusal
  | TestLaunchFailure
  | Cause.NoSuchElementError
  | EditorFailure

/**
 * Runs `correct` (see attempt.ts for the protocol and its failures), its
 * client the session's recorded corrector, read from the fold the launch
 * reads under the lock (dogfood-24 owner rulings 7 and 13).
 */
export const correct = (context: SessionContext, options: CorrectOptions) =>
  runAttemptFor(context, (fold) => correctPlan(context, options, fold))

/** The command `options` carry, or one with no flag. */
const correctCommand = (options: CorrectOptions): Correct =>
  Option.getOrElse(Option.fromNullishOr(options.command), () => new Correct())

/**
 * The handoff facts before the rules: the owner's `--attest`, the reports
 * and briefs intact, and the snapshot awaited (dogfood-22 owner ruling 6).
 */
const observedFacts =
  (context: SessionContext, options: CorrectOptions) => (fold: SessionFold) =>
    withBriefsIntact(
      context,
      fold.state,
    )(handoffFacts(context, fold.state, options.attest))

/**
 * The corrector's launch plan from the fold the launch reads under the
 * lock: the editor the flags choose over the session's recorded corrector
 * (Codex editing design, "Lifting the refusal"), with its pieces from
 * `editorFor`; its pin check runs before the handoff facts.
 */
const correctPlan = (
  context: SessionContext,
  options: CorrectOptions,
  fold: SessionFold,
): LaunchPlan<CorrectFailure> => {
  const command = correctCommand(options)
  const choice = editingChoiceOf(command, fold.state)
  const editor = editorFor(context, choice.chosen)
  return {
    command,
    role: Roles.Corrector,
    provider: choice.chosen,
    waive: options.waive,
    attest: options.attest,
    observe: (observed) =>
      Effect.andThen(
        editor.verified,
        observedFacts(context, options)(observed),
      ),
    snapshot: (session) => takeSnapshot(context, session),
    prepare: (input) =>
      prepared(context, options, input, { editor, command, choice }),
    argv: editor.argv,
    environment: editor.environment,
    handoff: editor.handoff,
    decode: (lines) => ({
      client: editor.decoded(lines),
      findings: Option.none(),
    }),
    afterHandoff: () => Effect.void,
    finishedExtras: noFinishedExtras,
    afterExit: editor.afterExit,
  }
}

/**
 * The brief, round and batch I's consent events, from recorded inputs, the
 * findings file and the snapshot.
 */
const prepared = (
  context: SessionContext,
  options: CorrectOptions,
  input: PrepareInput,
  plan: EditingPlan,
) =>
  Effect.gen(function* () {
    const inputs = yield* correctionInputs(context, options.findingsFile, input)
    const start = yield* startTreeOf(input)
    const launch = yield* plan.editor.prepared(input.session, start)
    const brief = yield* briefOf(context, input, inputs, {
      launch,
      client: plan.choice.chosen,
    })
    yield* inputs.findings.publish
    return {
      brief,
      round: input.session.corrections + 1,
      consent: consentOf(input.session, inputs),
      intentEvents: editingIntentEvents(
        input.session,
        plan.command,
        plan.choice,
      ),
      admitted: launch.admitted,
    }
  })

/**
 * The corrector's brief from the recorded task, the session's rulings,
 * `inputs` and the prior handoff, bounded to one argument's limit with the
 * largest patches as pointers as far as needed; `BriefTooLarge` when it
 * does not fit with every patch a pointer (finding F1 of review
 * mxdl9zjt-ac9eg2).
 */
const briefOf = (
  context: SessionContext,
  input: PrepareInput,
  inputs: CorrectionInputs,
  editing: {
    readonly launch: Parameters<typeof briefTests>[0]
    readonly client: Client
  },
) =>
  Effect.gen(function* () {
    const task = yield* recordedTask(context, input.session)
    const priorHandoff = yield* handoffTextOf(
      context,
      input.session,
      inputs.edit.intent.opId,
    )
    return yield* briefWithin(inputs.logged, (loggedChanges) =>
      correctBrief({
        task,
        rulings: input.session.rulings,
        findingsFile: inputs.findings.text,
        priorHandoff,
        ...briefTreesOf(inputs),
        loggedChanges,
        checkCommands: context.settings.checkCommands,
        client: editing.client,
        ...briefTests(editing.launch),
      }),
    )
  })
