// Steps 2 and 3 of a task review: the rules and the worktree's state, and
// the reviewer's Codex home and login, judged before anything is created.
import { Effect, Match, Result } from "effect"
import {
  ClientUnpinned,
  type CodexPinSettings,
  pinOf,
} from "../domain/client-pins.ts"
import { type Client, Clients } from "../domain/clients.ts"
import { TaskReview } from "../domain/session-commands.ts"
import { CodexLoginMissing } from "../domain/codex-home.ts"
import {
  judgeCodexHomeBeforeLogin,
  loginPresent,
  requireTrustedReviewPin,
} from "../features/codex-home.ts"
import { holdsOf } from "../features/holds.ts"
import { foldSession } from "../features/session.ts"
import { readCodexHome } from "../runtime/codex-home.ts"
import { codexHomePaths, codexLoginCommand } from "./codex-home.ts"
import {
  type LogRead,
  ownerChecks,
  pinReading,
  presumedChecks,
  requireAllowed,
  requireUnheld,
} from "./command-start.ts"
import { recordedWorktree, worktreeReading } from "./worktree-reading.ts"
import { WorktreeUnready } from "./session-git.ts"
import { type TaskReviewContext } from "./task-review-context.ts"

/**
 * Step 2: the configured pin, then the rules of `TaskReview` on the log as
 * read; the worktree's HEAD and path once they allow it, and what it holds
 * beyond that HEAD, the revision the worktree check returned (owner ruling
 * R4, F3; dogfood-18a ruling 3). The holds are
 * the log's own (`holdsOf`), with no quota release by ledger readings:
 * the rules refuse only a hold that is not a quota hold, and the ledger
 * can release only quota holds, so the ledger is never read and a busy or
 * unreadable ledger cannot refuse a task review (correction 2, finding
 * F3).
 */
export const allowedOn = (
  context: TaskReviewContext,
  read: LogRead,
  reviewer: Client,
) =>
  Effect.gen(function* () {
    yield* reviewerPin(context.settings, reviewer)
    const { state } = foldSession(read.events)
    const command = new TaskReview()
    yield* requireUnheld(command, state, presumedChecks(reviewer, true))
    const worktree = yield* worktreeReading(context, read.events)
    const pinMatches = yield* pinReading(context, reviewer)
    const checks = {
      ...ownerChecks(Result.isSuccess(worktree.verdict), holdsOf(read.logged)),
      provider: reviewer,
      pinMatches,
    }
    yield* requireAllowed(command, state, checks)
    const head = yield* Effect.mapError(
      Effect.fromResult(worktree.verdict),
      (reason) => new WorktreeUnready({ reason }),
    )
    const recorded = yield* Effect.fromOption(recordedWorktree(read.events))
    const uncommitted = yield* context.capabilities.readUncommitted(
      recorded,
      head,
    )
    return { head, worktree: recorded.path, identity: recorded, uncommitted }
  })

/** Requires a pin for the chosen reviewer and verifies Codex's pair. */
export const reviewerPin = (settings: CodexPinSettings, client: Client) =>
  Effect.andThen(
    Effect.fromOption(
      pinOf(settings.pins, client),
      () => new ClientUnpinned({ role: "the task reviewer", client }),
    ),
    Match.value(client).pipe(
      Match.when(Clients.Codex, () =>
        Effect.fromResult(requireTrustedReviewPin(settings)),
      ),
      Match.when(Clients.Claude, () => Effect.void),
      Match.exhaustive,
    ),
  )

/**
 * Step 3's first check (correction 2, finding F2; correction 4, finding
 * F4), by `lstat` alone, before anything is created: a `codex-home` that
 * is there is judged for what already exists and refused with
 * `CodexHomeRefused` as `review` refuses it (a link at `codex-home` or
 * `codex/`, a foreign owner, a wider mode, a forbidden entry), so no
 * login command is offered for a location that would be refused; then
 * `CodexLoginMissing`, naming the login command, when the reviewer's
 * login is not there. A missing `codex-home` is not judged, so a refused
 * login leaves no `codex-home`, `home/` or `codex/` behind. When the
 * login is there, `prepareCodexHome` judges the home and makes only a
 * missing `home/`.
 */
export const requireLogin = (stateDir: string) => {
  const paths = codexHomePaths(stateDir)
  return Effect.gen(function* () {
    const reading = yield* readCodexHome(paths.root)
    yield* Effect.fromResult(judgeCodexHomeBeforeLogin(paths.root, reading))
    if (!loginPresent(reading.login)) {
      return yield* new CodexLoginMissing({
        path: paths.login,
        command: codexLoginCommand(paths),
      })
    }
  })
}
