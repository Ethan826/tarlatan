// The checks each command's own first check builds, as `next` judges
// them from what `status` read; apart from `next` because only the
// verdicts need them.
import { editingChoiceOf } from "../features/command-rules-gate.ts"
import { codexEditorRefusals } from "../features/next-editor.ts"
import type { CodexHomeJudged } from "./codex-home.ts"
import { Array as Arr, Match, Option, Result, Schema } from "effect"
import { legacyPolicy } from "../domain/client-policy.ts"
import { type Client, Clients } from "../domain/clients.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import { defaultRoleClients, Roles } from "../domain/roles.ts"
import {
  Correct,
  Implement,
  type Review,
  type SessionCommand,
} from "../domain/session.ts"
import type { SessionState } from "../domain/session-state.ts"
import type { ConfiguredTestCommand } from "../domain/test-commands.ts"
import type { CommandChecks } from "../features/command-checks.ts"
import {
  policyOf,
  reviewChoiceOf,
  scheduledReviewOf,
} from "../features/review-schedule.ts"
import { keptTargetOf } from "./back-up.ts"
import { presumedChecks } from "./command-start.ts"
import { keptStartOf } from "./retry.ts"
import type { StatusObserved, StatusReport } from "./status-report.ts"

/**
 * What a verdict reads besides the state and the command: what `status` and the
 * integrity reads observed.
 */
export interface Observed {
  readonly status: StatusObserved
  readonly state: SessionState
  readonly reportsIntact: boolean
}

/**
 * The checks of `command` as its own first check builds them (owner
 * ruling 2): `presumedChecks` for the command's client with the owner's
 * attestation, the snapshot awaited, which no snapshot rule judges, so
 * `next` takes none and shows no `Drift` or `TreeChanged` (dogfood-22
 * owner ruling 6), and every observation as `status` read it: the
 * worktree check, the HEAD, the client's pin, the holds, the reports and
 * briefs, and, for `retry` and `back-up`, the kept tree the rules read.
 */
export const checksFor = (
  command: SessionCommand,
  observed: Observed,
): CommandChecks => {
  const provider = providerOf(command, observed.state)
  const { report, head, events } = observed.status
  return {
    ...presumedChecks(provider, true),
    worktreeCheckPassed: report.worktree.passed,
    head,
    pinMatches: report.pinsMatch[provider] === true,
    holds: report.holds,
    reportsIntact: observed.reportsIntact,
    keptStart: keptStartFor(command, events, observed.state),
    keptTarget: keptTargetFor(command, events, observed.state),
  }
}

/**
 * The client a command launches in `state`: the session's recorded
 * implementer and corrector for `implement` and `correct` (dogfood-24
 * owner ruling 7); for `review`, the client its flags choose, the
 * schedule's when none is given (dogfood-23 owner ruling 12; dogfood-24
 * owner rulings 6 and 14), so a scheduled Claude review is judged by
 * Claude's pin and hold; the reviewer's (Codex) for `task review`
 * (dogfood-17 owner ruling 6); Claude for the rest, as `ownerChecks` sets
 * it.
 */
const providerOf = (command: SessionCommand, state: SessionState): Client =>
  Match.value(command).pipe(
    Match.tag("Implement", () => policyOf(state).implementer),
    Match.tag("Review", chosenClientIn(state)),
    Match.tag("TaskReview", () => defaultRoleClients[Roles.Reviewer]),
    Match.tag("Correct", () => policyOf(state).corrector),
    Match.orElse(() => Clients.Claude),
  )

/**
 * The client `review` chooses in `state`: where the schedule names a review
 * (dogfood-24 owner ruling 14), its flag's client, else the scheduled one;
 * where it names none, so the `review` line shows no schedule, its flag's
 * client, else Codex, the client `next` judged every review by before
 * dogfood-24, so a standing Claude gate does not add Claude's pin to the
 * verdict of a review the state refuses anyway.
 */
const chosenClientIn = (state: SessionState) => (review: Review) =>
  Option.match(scheduledReviewOf(state), {
    onNone: () => Option.getOrElse(review.client, () => legacyPolicy.gate),
    onSome: () => reviewChoiceOf(review, state).chosen.client,
  })

/** `retry`'s kept start, as `retry` reads it; none for any other command. */
const keptStartFor = (
  command: SessionCommand,
  events: ReadonlyArray<ProjectEvent>,
  state: SessionState,
) =>
  Match.value(command).pipe(
    Match.tag("Retry", () => keptStartOf(events, state)),
    Match.orElse(() => Option.none()),
  )

/**
 * `back-up`'s kept target tree, as `back-up` reads it; none for any other
 * command.
 */
const keptTargetFor = (
  command: SessionCommand,
  events: ReadonlyArray<ProjectEvent>,
  state: SessionState,
) =>
  Match.value(command).pipe(
    Match.tag("BackUp", (backUp) => keptTargetOf(events, state, backUp.target)),
    Match.orElse(() => Option.none()),
  )

/**
 * The refusal tags of `command`'s own checks outside the rules (Codex
 * editing design, "The pin"): for an `implement` or `correct` whose editor
 * in `state` is Codex, the verified editing pin as `status` reported it,
 * whether a test command of `testCommands` names `writablePaths` (D5;
 * review finding R3 of 2026-12-08), and the Codex home and login as
 * `codexHome` judged them; none for any other command or editor.
 */
export const editorRefusalsFor =
  (
    state: SessionState,
    report: StatusReport,
    codexHome: CodexHomeJudged,
    testCommands: ReadonlyArray<ConfiguredTestCommand>,
  ) =>
  (command: SessionCommand): ReadonlyArray<string> =>
    Schema.is(Implement)(command) || Schema.is(Correct)(command)
      ? editingChoiceOf(command, state).chosen === Clients.Codex
        ? codexEditorRefusals({
            pinVerified: report.editingProfile.matches,
            writablePaths: Arr.some(testCommands, namesWritablePaths),
            homeUsable: Result.isSuccess(codexHome.home),
            loginPresent: codexHome.loginPresent,
          })
        : []
      : []

/** Whether `command` names any `writablePaths`. */
const namesWritablePaths = (command: ConfiguredTestCommand): boolean =>
  Arr.isReadonlyArrayNonEmpty(command.writablePaths)
