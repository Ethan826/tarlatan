// Shared steps of the snapshot-keeper tests: a keeper over a repository, the
// refs under it, the supervisor branch and symbolic or present refs.
import { Array as Arr, Effect, Exit, Option, String } from "effect"
import { lstatSync } from "node:fs"
import { noAttributeAllowance } from "../../src/domain/attribute-allowance.ts"
import {
  type KeptRefEntry,
  type KeptRefListing,
} from "../../src/domain/kept-ref-reading.ts"
import { SessionId } from "../../src/domain/session.ts"
import { snapshotKeeperWith } from "../../src/program/snapshot-keeper.ts"
import { startGit } from "../../src/runtime/git.ts"
import { cleanRun, emptyHome, git, withRepo } from "../runtime/git-repo.ts"
import { reftableSetting, type Setting } from "./snapshot-setting.ts"

export const sessionId = SessionId.make("s-1")

/** The number of hex digits in a SHA-1 object id. */
export const objectIdLength = 40

/** The keeper over the real process call for the setting's worktree. */
export const keeperOf = (setting: Setting) =>
  snapshotKeeperWith(startGit, noAttributeAllowance)(emptyHome, setting.state)(
    setting.identity,
  )

/**
 * A complete listing of `entries`, as the files backend gives (review 3 F3).
 */
export const complete = (
  entries: ReadonlyArray<KeptRefEntry>,
): KeptRefListing => ({
  entries,
  incomplete: Option.none(),
})

/** The refs under `prefix`, one name per element. */
export const refsUnder = (setting: Setting, prefix: string) =>
  Effect.map(
    git(setting.identity.path, "for-each-ref", "--format=%(refname)", prefix),
    (text) => Arr.filter(String.split(text, "\n"), String.isNonEmpty),
  )

/** The supervisor branch of every setting (`snapshot-setting.ts`). */
export const supervisorBranch = "refs/heads/tarlatan/t"

/** A ref that exists nowhere, for a dangling symbolic ref to name. */
export const nowhere = "refs/heads/nowhere"

/**
 * Whether `ref` is still a symbolic ref, dangling or not:
 * `symbolic-ref --quiet` exits 0.
 */
export const isSymbolic = (setting: Setting, ref: string) =>
  Effect.map(
    cleanRun(setting.identity.path, ["symbolic-ref", "--quiet", ref]),
    (run) => run.exitCode === 0,
  )

/**
 * Whether an entry exists at `path` itself, a dangling symbolic link included.
 */
export const presentAt = (path: string) =>
  Effect.map(
    Effect.exit(
      Effect.try({ try: () => lstatSync(path), catch: (cause) => cause }),
    ),
    Exit.isSuccess,
  )

/** Where a branch's name starts: after `refs/heads/`. */
export const branchRoot = "refs/heads/"

/**
 * A test over a fresh repository that `make` sets up, a reftable one by
 * default.
 */
export const inReftable =
  <A, E>(
    use: (setting: Setting) => Effect.Effect<A, E>,
    make: (dir: string) => Effect.Effect<Setting, unknown> = reftableSetting,
  ) =>
  () =>
    withRepo((dir) => Effect.flatMap(make(dir), use))
