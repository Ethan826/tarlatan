// The facts a launch's rules read (plan "Write protocol", step 1): the
// check facts of the log and the configuration, which the log phase reads
// with every other observation presumed (dogfood-27 rulings 2 and 3), and
// the first check's observations. Apart from attempt.ts so each stays short.
import { Effect, Option, Result } from "effect"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { SessionFold, SessionState } from "../domain/session-state.ts"
import { type CheckFactsRead, logCheckFacts } from "../features/check-facts.ts"
import type { CommandChecks } from "../features/command-checks.ts"
import { holdsNow, type LogRead, pinReading } from "./command-start.ts"
import type { LaunchPlan } from "./launch-plan.ts"
import type { SessionContext, SessionSettings } from "./session-context.ts"
import { worktreeReading } from "./worktree-reading.ts"

/**
 * The check facts of the log and the configuration: whether `settings`
 * configure `checks`, and the open session's checks and waivers in
 * `events`. `review` and `close --finished` judge their check gate with
 * them, in the log phase and after; the other commands' rules read none.
 */
export const checkFactsOf = (
  settings: Pick<SessionSettings, "checks">,
  events: ReadonlyArray<ProjectEvent>,
  state: SessionState,
): CheckFactsRead =>
  logCheckFacts(Option.isSome(settings.checks), events, state)

/** The facts the first prerequisite check reads, with the holds in place. */
export const firstChecks = <E>(
  context: SessionContext,
  plan: LaunchPlan<E>,
  read: LogRead,
  fold: SessionFold,
) =>
  Effect.gen(function* () {
    const facts = yield* plan.observe(fold, read.events)
    const holds = yield* holdsNow(context, read)
    const worktree = yield* worktreeReading(context, read.events)
    const checks: CommandChecks = {
      lockHeld: true,
      worktreeCheckPassed: Result.isSuccess(worktree.verdict),
      head: worktree.head,
      provider: plan.provider,
      pinMatches: yield* pinReading(context, plan.provider),
      holds,
      keptStart: Option.none(),
      keptTarget: Option.none(),
      checkFacts: checkFactsOf(context.settings, read.events, fold.state),
      ...facts,
    }
    return { checks, holds }
  })
