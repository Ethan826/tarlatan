// The real paths a launch with test commands checks, and the lookups it is
// given: the model every launch rule reads, apart from the rules.
import { Option, Record } from "effect"
import type { IdentityLookup } from "../domain/path-containment.ts"
import { clientScratchPrefix } from "./test-environment.ts"

/**
 * A real-path lookup: the path with every link resolved, none when it cannot be
 * resolved.
 */
export type RealPathLookup = (path: string) => Option.Option<string>

/**
 * The real paths a launch checks (dogfood-11 rulings 3 and 4): the files
 * `tl-test` runs from and the directories it must never write, by role,
 * the scratch directory the temporary directories go in, the worktree,
 * the state directory and the `writablePaths`; with the client's own
 * area, `/private/tmp/claude-<uid>`, and the lookup of an entry's device
 * and inode by which every containment is also judged (owner's ruling R2).
 */
export interface LaunchPaths {
  /**
   * By role: Node, `tl-test`'s script, tarlatan's root and the state directory.
   */
  readonly protectedPaths: Record.ReadonlyRecord<string, string>
  /**
   * Tarlatan's root, which the profile denies writing, so nothing granted or
   * edited may lie in it.
   */
  readonly tarlatanRoot: string
  readonly scratchRoot: string
  readonly worktree: string
  readonly stateDir: string
  readonly writablePaths: ReadonlyArray<string>
  /**
   * `/private/tmp/claude-<uid>` ({@link clientAreaOf}); compared by identity
   * when it exists.
   */
  readonly clientArea: string
  /**
   * An entry's device and inode, read with lstat, opening nothing (owner's
   * ruling R2).
   */
  readonly identityOf: IdentityLookup
}

/** The separator of path components. */
export const separator = "/"

/**
 * The client's default writable area for the user with id `uid`,
 * `/private/tmp/claude-<uid>` (probe 1): the area whose identity the
 * launch's refusals compare against when it exists (owner's ruling R2).
 */
export const clientAreaOf = (uid: number): string =>
  `${clientScratchPrefix}${globalThis.String(uid)}`
