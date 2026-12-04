// Snapshots kept by ref (v0.2.0 design, "What is kept"; dogfood-8 owner
// rulings 3, 5 and 8). The keeper is one injected capability in
// `SessionCapabilities`: production wires the real one, built here over
// the process call, git's HOME, the state directory and the target's
// attribute allowance; a test may pass a fake that records each call.
// Every git command runs through the runner pinned to the session's
// recorded identity. Keeping a tree is `commit-tree <tree> -p <base>`
// under a fixed identity, then `update-ref --no-deref <ref> <commit>
// <zero>`, so the ref must not exist, not even as a symbolic ref (claim
// C7; review F2), always before the log batch that records
// it: a crash between the two leaves an orphan ref, which status lists.
// A listing is complete or says it is not (review 3 F3): on the files
// backend the loose ref files find what `for-each-ref` skips; on any
// other ref storage, such as `reftable`, git documents no listing of a
// ref that resolves to no object, so the listing is marked incomplete
// with the reason, a dangling symbolic ref may remain after a finished
// close, and status reports the listing as incomplete. Git's answer on
// the ref format counts only when it names a known format; a git that
// echoes the option instead, as 2.43 does, leaves the answer to the
// repository's own config (review F3C). `for-each-ref` is asked only for
// each ref's name and object id, fields that do not need the object; each
// ref's object is then looked up on its own, so a ref git names whose
// object is missing is unresolved, keeps the listed id that its deletion
// checks (dogfood-8a4 F1), and the listing goes on, where asking for
// `%(tree)` would fail the whole listing (dogfood-8a3 ruling 1). A
// commit's tree is the id the commit records, read without the tree
// object (dogfood-8a4 F2). A loose ref `for-each-ref` omits
// is resolved as that exact ref, never expanded, before it is called
// unresolved (review F3B, F4B); one whose object is missing is unresolved
// and the listing goes on (review F5B), and one that resolves through an
// annotated tag is listed with its commit's tree (review F5C). No ref is
// deleted through a symbolic link, from the refs or the logs directory
// down, or outside the session's prefix, nor at all unless git's ref root
// is the recorded common directory as written (review F3A, F4A, F5A, F5D).
import { Effect } from "effect"
import type { AttributeAllowance } from "../domain/attributes.ts"
import type { Revision } from "../domain/ids.ts"
import { type KeptRefListing, keptRefRoot } from "../domain/kept-snapshots.ts"
import { SnapshotKept } from "../domain/session-events.ts"
import { type RecordedGitIdentity } from "../domain/session.ts"
import { pinnedGitWith, type StartGit } from "../runtime/git.ts"
import { checkedSnapshot, handoffGitWith } from "./handoff-git.ts"
import type { HandoffGitFailure } from "./session-git.ts"
import type { KeepFailure, KeepRequest } from "./snapshot-keeping.ts"
import { keepWith } from "./snapshot-keeping.ts"
export type { KeepFailure, KeepRequest } from "./snapshot-keeping.ts"
import { listedWith, unlistedReason } from "./snapshot-listing.ts"
import { removedWith, type SessionRefRemoval } from "./snapshot-removal.ts"
export type { SessionRefRemoval } from "./snapshot-removal.ts"

/**
 * Why a snapshot was not taken and kept: the attribute checks, the snapshot
 * itself, or the keeping.
 */
export type TakeAndKeepFailure = HandoffGitFailure | KeepFailure

/** The keeper's work in one recorded worktree. */
export interface SnapshotKeeper extends SessionRefRemoval {
  /**
   * Takes a snapshot from `request.base` the way the handoff does (the
   * attribute check of the base, the snapshot, the attribute check of the
   * staged tree) and keeps it. A snapshot the raw checks refuse fails with
   * its `SnapshotRefused`; nothing is kept then.
   */
  readonly takeAndKeep: (
    request: KeepRequest,
  ) => Effect.Effect<SnapshotKept, TakeAndKeepFailure>
  /** Keeps `tree`, already taken, on the request's ref. */
  readonly keep: (
    tree: Revision,
    request: KeepRequest,
  ) => Effect.Effect<SnapshotKept, KeepFailure>
}

/** Every ref under `refs/tarlatan/` could not be listed; `reason` says why. */
export interface KeptRefsUnlisted {
  readonly reason: string
}

/**
 * Lists every ref under `refs/tarlatan/` in a recorded worktree's
 * repository, each with its commit's tree, and every ref there that git
 * cannot resolve, a dangling symbolic ref (review 2 F2) or a ref whose
 * object is missing (dogfood-8a3 ruling 1) among them:
 * the read-only listing status shows (dogfood-8 owner ruling 6). The
 * listing says when it may be incomplete and why: in a repository whose
 * ref storage is not files, a dangling symbolic ref may be missing
 * (review 3 F3). Fails with the reason when git cannot run, its output
 * does not decode, or the loose refs cannot be read.
 */
export type ListKeptRefs = (
  identity: RecordedGitIdentity,
) => Effect.Effect<KeptRefListing, KeptRefsUnlisted>

/**
 * The production keeper over the process call `start`, judging the root
 * `.gitattributes` under `allowance`, for git's HOME `home` and the state
 * directory `stateDir` that holds the snapshot's temporary index.
 */
export const snapshotKeeperWith =
  (start: StartGit, allowance: AttributeAllowance) =>
  (home: string, stateDir: string) =>
  (identity: RecordedGitIdentity): SnapshotKeeper => {
    const run = pinnedGitWith(start)(home)(identity)
    const git = handoffGitWith(start, allowance)(home, stateDir)(identity)
    const keep = keepWith(run, identity)
    return {
      takeAndKeep: (request) =>
        Effect.flatMap(checkedSnapshot(git, request.base), (tree) =>
          keep(tree, request),
        ),
      keep,
      removeSessionRefs: (sessionId) => removedWith(run, identity, sessionId),
    }
  }

/**
 * The production listing over `start`, for git's HOME `home`; see {@link
 * ListKeptRefs}.
 */
export const listKeptRefsWith =
  (start: StartGit) =>
  (home: string): ListKeptRefs =>
  (identity) =>
    Effect.mapError(
      listedWith(pinnedGitWith(start)(home)(identity), identity, keptRefRoot),
      (failure) => ({
        reason: unlistedReason(failure),
      }),
    )
