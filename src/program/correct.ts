// `correct --findings <file> [--client claude] [--reason <text>] [--waive]
// --attest` (plan "Slice A2"; dogfood-24 owner ruling 7): the corrector of
// the session's recorded policy, Claude, corrects the reviewed tree after a
// review that asked for
// changes, by default at most twice per session (decision P9), a limit
// the owner's `rounds grant` raises (v0.2.0). The launch protocol is
// attempt.ts; this file is the corrector's plan. Its rules are checked
// with the snapshot awaited before anything is staged (dogfood-22 owner
// ruling 6); then the attribute check runs again, the snapshot is taken
// and the rules check that it equals the reviewed tree and the current
// tree, so a stale review or an unlogged edit refuses and appends
// nothing. Batch I is [`ReviewChecked`,
// `HandoffApproved`, `Intended`, `BriefRecorded`,
// `SnapshotKept(KeptAtStart)`], the start tree being that snapshot
// (dogfood-8). Only the owner's findings file reaches
// the corrector: it is published in the state directory and its SHA-256
// is recorded in `HandoffApproved`. The prior handoff in the brief is the
// last implementer's or corrector's, not the reviewer's, whose final
// message holds the reviewer's own findings. The brief also lists the
// session's owner rulings (v0.2.0). Claude's editing profile is
// published for the session's worktree before admission (batch review B03)
// with the configured check commands, which the brief names too (dogfood-3b).
// With configured test commands the launch is prepared as `implement`
// prepares it (dogfood-11; test-launch.ts, test-launch-admitted.ts).
import { type Cause, Effect, Option } from "effect"
import type { EditingClient } from "../domain/client-policy.ts"
import { claudeEditingArgv } from "../domain/profiles.ts"
import { Roles } from "../domain/roles.ts"
import { policyOf } from "../features/review-schedule.ts"
import { Correct } from "../domain/session.ts"
import type { SessionFold } from "../domain/session-state.ts"
import { consentOf } from "./correct-consent.ts"
import {
  briefTests,
  editingEnvironment,
  preparedEditingLaunch,
  type TestLaunchFailure,
} from "./test-launch-admitted.ts"
import type { TestLaunchRefusal } from "./test-launch.ts"
import { correctBrief } from "../format/brief.ts"
import { runAttemptFor } from "./attempt.ts"
import {
  type LaunchPlan,
  noFinishedExtras,
  noIntentEvents,
  nothingAfterExit,
  type PrepareInput,
} from "./launch-plan.ts"
import { claudeDecoded, claudeHandoff } from "./client-output.ts"
import { withBriefsIntact } from "./brief-files.ts"
import {
  awaitedHandoff,
  handoffFacts,
  handoffTextOf,
  lastEdit,
  takeSnapshot,
} from "./handoff-facts.ts"
import { recordedTask } from "./implement.ts"
import type {
  CheckCommandRefused,
  ProfilePathUnsafe,
} from "../format/claude-settings.ts"
import type { StateFileFailed } from "../runtime/state-file-failure.ts"
import { claudeSettingsPath } from "./claude-profile.ts"
import type { SessionContext } from "./session-context.ts"
import type { HandoffGitFailure } from "./session-git.ts"
import { ownerFindings } from "./findings-file.ts"
import {
  type ChangedPathsUnread,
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
  | ChangedPathsUnread
  | TaskFileChanged
  | RecordedFileChanged
  | FileNotUtf8
  | FindingsFileUnreadable
  | StateFileFailed
  | ProfilePathUnsafe
  | CheckCommandRefused
  | TestLaunchRefusal
  | TestLaunchFailure
  | Cause.NoSuchElementError

/**
 * Runs `correct` (see attempt.ts for the protocol and its failures), its
 * client the session's recorded corrector, read from the fold the launch
 * reads under the lock (dogfood-24 owner rulings 7 and 13).
 */
export const correct = (context: SessionContext, options: CorrectOptions) =>
  runAttemptFor(context, (fold) =>
    correctPlan(context, options, policyOf(fold.state).corrector),
  )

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

/** The corrector's launch plan, launching `client`. */
const correctPlan = (
  context: SessionContext,
  options: CorrectOptions,
  client: EditingClient,
): LaunchPlan<CorrectFailure> => ({
  command: correctCommand(options),
  role: Roles.Corrector,
  provider: client,
  waive: options.waive,
  attest: options.attest,
  observe: observedFacts(context, options),
  snapshot: (session) => takeSnapshot(context, session),
  prepare: (input) => prepared(context, options, input),
  argv: (brief) =>
    claudeEditingArgv({
      brief,
      settingsFile: claudeSettingsPath(context.settings.stateDir),
    }),
  environment: editingEnvironment(context),
  handoff: (_files, lines) => claudeHandoff(lines),
  decode: (lines) => ({
    client: claudeDecoded(lines),
    findings: Option.none(),
  }),
  afterHandoff: () => Effect.void,
  finishedExtras: noFinishedExtras,
  afterExit: nothingAfterExit,
})

/**
 * The brief, round and batch I's consent events, from recorded inputs, the
 * findings file and the snapshot.
 */
const prepared = (
  context: SessionContext,
  options: CorrectOptions,
  input: PrepareInput,
) =>
  Effect.gen(function* () {
    const inputs = yield* correctionInputs(context, options, input)
    const launch = yield* preparedEditingLaunch(context, input.session)
    const brief = correctBrief({
      task: yield* recordedTask(context, input.session),
      rulings: input.session.rulings,
      findingsFile: inputs.findings.text,
      priorHandoff: yield* handoffTextOf(
        context,
        input.session,
        inputs.edit.intent.opId,
      ),
      tree: inputs.tree,
      checkCommands: context.settings.checkCommands,
      ...briefTests(launch),
    })
    return {
      brief,
      round: input.session.corrections + 1,
      consent: consentOf(input.session, inputs),
      intentEvents: noIntentEvents,
      admitted: launch.admitted,
    }
  })

/**
 * The snapshot's tree, the awaited review, its reviewed tree, the owner's
 * findings (published) and the last edit, each refused when missing.
 */
const correctionInputs = (
  context: SessionContext,
  options: CorrectOptions,
  input: PrepareInput,
) =>
  Effect.gen(function* () {
    const { session } = input
    const tree = yield* Effect.map(
      Effect.fromOption(input.snapshot),
      (snapshot) => snapshot.tree,
    )
    const review = yield* Effect.fromOption(awaitedHandoff(input.state))
    const reviewedTree = yield* Effect.fromOption(session.reviewedTree)
    const findings = yield* ownerFindings(
      context,
      session,
      review.opId,
      options.findingsFile,
    )
    const edit = yield* Effect.fromOption(lastEdit(session, input.line))
    return { tree, review, reviewedTree, findings, edit }
  })
