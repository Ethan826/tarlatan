// The checks each command's own first check builds, as `next` judges
// them from what `status` read; apart from `next` because only the
// verdicts need them.
import { Match, Option } from "effect"
import { type Client, Clients } from "../domain/clients.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import { defaultRoleClients, Roles } from "../domain/roles.ts"
import type { SessionCommand } from "../domain/session.ts"
import type { SessionState } from "../domain/session-state.ts"
import type { CommandChecks } from "../features/command-checks.ts"
import { reviewChoiceOf } from "../features/command-rules-gate.ts"
import { keptTargetOf } from "./back-up.ts"
import { presumedChecks } from "./command-start.ts"
import { keptStartOf } from "./retry.ts"
import type { StatusObserved } from "./status-report.ts"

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
  const provider = providerOf(command)
  const { report, head, events } = observed.status
  return {
    ...presumedChecks(provider, true),
    worktreeCheckPassed: report.worktree.passed,
    head,
    pinMatches: report.pinsMatch[provider],
    holds: report.holds,
    reportsIntact: observed.reportsIntact,
    keptStart: keptStartFor(command, events, observed.state),
    keptTarget: keptTargetFor(command, events, observed.state),
  }
}

/**
 * The client a command launches: the role's default client for
 * `implement` and `correct`; for `review`, the client its flags choose,
 * the schedule's when none is given (dogfood-23 owner ruling 12), so a
 * Claude review is judged by Claude's pin and hold; the reviewer's (Codex)
 * for `task review` (dogfood-17 owner ruling 6); Claude for the rest, as
 * `ownerChecks` sets it.
 */
const providerOf = (command: SessionCommand): Client =>
  Match.value(command).pipe(
    Match.tag("Implement", () => defaultRoleClients[Roles.Implementer]),
    Match.tag("Review", (review) => reviewChoiceOf(review).chosen.client),
    Match.tag("TaskReview", () => defaultRoleClients[Roles.Reviewer]),
    Match.tag("Correct", () => defaultRoleClients[Roles.Corrector]),
    Match.orElse(() => Clients.Claude),
  )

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
