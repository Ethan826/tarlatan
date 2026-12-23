// What every part of a restore shares: where it runs, what it puts back,
// how a refusal and a failure read, and the fresh snapshot both the
// pre-checks and the steps take.
import { Array as Arr, Formatter } from "effect"
import type { AttributeAllowance } from "../domain/attribute-allowance.ts"
import type { Revision } from "../domain/ids.ts"
import { RestoreRefused } from "../domain/restore.ts"
import type { RecordedGitIdentity, Sha256 } from "../domain/session.ts"
import type { StartGit } from "../runtime/git-runners.ts"
import { checkedSnapshot, handoffGitWith } from "./handoff-git.ts"

/**
 * Where a restore runs: the recorded worktree, the session's base and the state
 * directory.
 */
export interface RestoreSite {
  /**
   * The supervisor worktree's recorded identity, which pins every git command.
   */
  readonly worktree: RecordedGitIdentity
  /** The session's base revision: HEAD must be it, and it never moves. */
  readonly base: Revision
  /**
   * Tarlatan's state directory, which holds each snapshot's temporary index.
   */
  readonly stateDir: string
}

/**
 * What a restore puts back: a kept tree and the digest of `info/exclude`
 * recorded with it.
 */
export interface RestoreTarget {
  readonly tree: Revision
  readonly excludeDigest: Sha256
}

/** A refusal with `why` and the paths to move. */
export const refused = (
  why: string,
  paths: ReadonlyArray<string> = Arr.empty(),
) => new RestoreRefused({ paths, why })

/** A failure as words: its fields as JSON. */
export const described = (failure: unknown): string =>
  Formatter.formatJson(failure)

/**
 * A fresh snapshot of the worktree from the base, with the handoff's
 * attribute checks around it.
 */
export const freshTree = (
  start: StartGit,
  allowance: AttributeAllowance,
  home: string,
  site: RestoreSite,
) =>
  checkedSnapshot(
    handoffGitWith(start, allowance)(home, site.stateDir)(site.worktree),
    site.base,
  )
