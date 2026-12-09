// Step 5's client launch, apart from attempt-run.ts so that module stays
// within its length: the plan's argv and environment with what the
// post-admission step adds (a Codex editor's temporary directory
// variables, D6; a Codex review's variables and profile, dogfood-33).
import type { ClientLaunch } from "../runtime/client-launch.ts"
import type { AttemptFiles } from "./attempt-files.ts"
import type { LaunchState } from "./attempt-run.ts"
import type { LaunchPlan } from "./launch-plan.ts"
import type { SessionContext } from "./session-context.ts"

/**
 * The client's launch: the plan's argv with the post-admission step's
 * profile arguments, the worktree, and the plan's environment with the
 * step's variables over it, so they win over any inherited value.
 */
export const clientLaunchOf = <E>(
  context: SessionContext,
  plan: LaunchPlan<E>,
  state: LaunchState,
  files: AttemptFiles,
): ClientLaunch => ({
  argv: plan.argv(
    state.brief,
    files,
    state.session,
    state.admitted.permissions,
  ),
  cwd: state.session.opened.worktree.path,
  env: {
    ...plan.environment(context.capabilities.parentEnvironment),
    ...state.admitted.environment,
  },
  rawPath: files.streaming,
})
