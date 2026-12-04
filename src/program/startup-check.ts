// The startup worktree check and the HEAD it reads, over git's HOME and
// the handoff's git work; apart from the wiring because `status` runs the
// same check without building every capability.
import { Effect, Formatter, Option, Schema } from "effect"
import {
  type AttributeSourcesRefused,
  AttributeSourcesUnread,
} from "../domain/attributes.ts"
import type { WorktreeCreated } from "../domain/events.ts"
import type { Revision } from "../domain/ids.ts"
import type { WorktreeCheckFailed } from "../domain/worktree.ts"
import type { WorktreeRecordInvalid } from "../domain/worktree-errors.ts"
import { startGit } from "../runtime/git.ts"
import { pinnedGitWith } from "../runtime/git-environment.ts"
import { handoffGitWith, headWith } from "./handoff-git.ts"
import { UnreadAtHead, WorktreeUnready } from "./session-git.ts"
import type { WorktreeProgram } from "./worktree.ts"

/**
 * What the startup check runs over: the worktree entry points, git's HOME and
 * the handoff's git work.
 */
export interface StartupGit {
  /**
   * The worktree entry points, judging attributes under the target's allowance.
   */
  readonly worktree: WorktreeProgram
  /** Git's private HOME, already judged usable. */
  readonly home: string
  /** The handoff's git work, whose attribute check judges the base. */
  readonly handoffGit: ReturnType<ReturnType<typeof handoffGitWith>>
}

/**
 * The startup check (`identifyWorktree`), then the worktree's HEAD read
 * through the runner pinned to the record (plan B11d) and decoded, then
 * the attribute check on `base`, or on that HEAD when `base` is none
 * (batch review B07). It returns the HEAD and never compares it with
 * `base`: a HEAD that moved from the session's base is the command
 * rules' `HeadMoved` refusal (owner ruling of 2026-11-23, which replaced
 * B07's launch on a moved HEAD), and `status` reports it as a finding.
 * `status` runs the same check (production-status.ts).
 * A judgment that the worktree is unready (`WorktreeCheckFailed`,
 * `WorktreeRecordInvalid`, `AttributeSourcesRefused`) becomes
 * `WorktreeUnready`. When the worktree was identified and only its
 * attribute sources are refused, that `WorktreeUnready` keeps the HEAD
 * read, so the rules and `status` still see a moved HEAD (owner finding
 * F2, dogfood-3a round 1). A check that could not run keeps its own failure
 * (`WorktreeCheckUnrun`, review item R01), and a HEAD that does not decode
 * is `GitOutputUndecodable`. A HEAD read that fails keeps its failure
 * whatever the attribute check found (owner finding F2, round 2). An
 * unread attribute source judges nothing (owner ruling on B11c and R01):
 * after a HEAD read it is `UnreadAtHead`, which every command but `status`
 * turns back into its `AttributeSourcesUnread` (owner finding F3).
 */
export const checkedHead = (
  git: StartupGit,
  recorded: WorktreeCreated,
  base: Option.Option<Revision>,
) =>
  Effect.gen(function* () {
    const found = yield* identified(git, recorded)
    const head = yield* headWith(
      pinnedGitWith(startGit)(git.home)(recorded),
      recorded.path,
    )
    if (Option.isSome(found)) {
      return yield* besideHead(head)(found.value)
    }
    const judged = git
      .handoffGit(recorded)
      .checkAttributes(Option.getOrElse(base, () => head))
    yield* Effect.catchTags(judged, {
      AttributeSourcesRefused: besideHead(head),
      AttributeSourcesUnread: besideHead(head),
    })
    return head
  })

/**
 * `identifyWorktree`, with the worktree judged unready when it is not
 * identified. Attribute sources it refused or could not read are returned,
 * so `checkedHead` still reads the HEAD (owner findings F2 and F3).
 */
const identified = (git: StartupGit, recorded: WorktreeCreated) =>
  Effect.catchTags(
    Effect.as(
      git.worktree.identifyWorktree(recorded),
      Option.none<AttributeSourcesRefused | AttributeSourcesUnread>(),
    ),
    {
      WorktreeCheckFailed: unready(Option.none()),
      WorktreeRecordInvalid: unready(Option.none()),
      AttributeSourcesRefused: (refused) =>
        Effect.succeed(Option.some(refused)),
      AttributeSourcesUnread: (unread) => Effect.succeed(Option.some(unread)),
    },
  )

/**
 * An attribute check that did not pass after `head` was read: `WorktreeUnready`
 * or `UnreadAtHead`, each with `head`.
 */
const besideHead =
  (head: Revision) =>
  (
    found: AttributeSourcesRefused | AttributeSourcesUnread,
  ): Effect.Effect<never, WorktreeUnready | UnreadAtHead> =>
    Schema.is(AttributeSourcesUnread)(found)
      ? Effect.fail(new UnreadAtHead({ unread: found, head }))
      : unready(Option.some(head))(found)

/**
 * A judgment that the worktree is unready, with the judgment as its reason and
 * the HEAD read, if any.
 */
const unready =
  (head: Option.Option<Revision>) =>
  (
    judgment:
      WorktreeCheckFailed | WorktreeRecordInvalid | AttributeSourcesRefused,
  ) =>
    Effect.fail(
      new WorktreeUnready({ reason: Formatter.formatJson(judgment), head }),
    )
