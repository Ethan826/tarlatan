// Test helper for the snapshot against real disposable repositories (plan
// A2, "Snapshot identity and raw checks"): a supervisor worktree added
// from the owner's repository with its identity recorded, as at creation,
// a state directory beside it, and the snapshot over a process call the
// test chooses, such as one that records every git command.
import { Effect } from "effect"
import { chmodSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs"
import { Revision } from "../../src/domain/ids.ts"
import { snapshotProgramWith } from "../../src/program/snapshot.ts"
import { startGit } from "../../src/runtime/git.ts"
import {
  type GitInvocation,
  type StartGit,
} from "../../src/runtime/git-runners.ts"
import { type RecordedGitIdentity } from "../../src/runtime/git-environment.ts"
import { addWorktreeWith } from "../../src/runtime/worktree.ts"
import { cleanRun, emptyHome, git, withRepo } from "../runtime/git-repo.ts"

/**
 * The supervisor worktree's recorded identity, the base it was created at, and
 * the state directory.
 */
export interface Setting {
  readonly identity: RecordedGitIdentity
  readonly base: Revision
  readonly state: string
}

/**
 * Commits `a.txt`, `run.sh` (executable) and `link` (to `a.txt`) in the
 * owner's repository, adds `<dir>/worktree` on `tarlatan/t` at that commit,
 * records its identity and makes `<dir>/state`.
 */
export const supervisor = (dir: string, owner: string) =>
  Effect.gen(function* () {
    writeFileSync(`${owner}/a.txt`, "alpha\n")
    writeFileSync(`${owner}/run.sh`, "#!/bin/sh\n")
    chmodSync(`${owner}/run.sh`, 0o755)
    symlinkSync("a.txt", `${owner}/link`)
    yield* git(owner, "add", "-A")
    yield* git(owner, "commit", "--quiet", "-m", "fixtures")
    const base = Revision.make(yield* git(owner, "rev-parse", "HEAD"))
    const path = `${dir}/worktree`
    yield* addWorktreeWith(cleanRun)(owner, {
      branch: "tarlatan/t",
      path,
      base,
    })
    const identity = {
      path: yield* git(path, "rev-parse", "--show-toplevel"),
      gitDir: yield* git(path, "rev-parse", "--absolute-git-dir"),
      commonDir: yield* git(
        path,
        "rev-parse",
        "--path-format=absolute",
        "--git-common-dir",
      ),
    }
    mkdirSync(`${dir}/state`)
    return { identity, base, state: `${dir}/state` }
  })

/**
 * A repository at `<dir>/rt` that keeps its refs in a reftable (`git init
 * --ref-format=reftable`; review 3 F3), with one commit, recorded as its
 * own worktree: its top level, its git directory and its common
 * directory, the commit as the base, and `<dir>/state`. Fails when git
 * did not set `extensions.refStorage` to `reftable`.
 */
export const reftableSetting = (dir: string) =>
  Effect.gen(function* () {
    yield* git(
      dir,
      "init",
      "--quiet",
      "--ref-format=reftable",
      "-b",
      "main",
      "rt",
    )
    const path = `${dir}/rt`
    yield* git(path, "config", "user.name", "Tarlatan Test")
    yield* git(path, "config", "user.email", "test@example.invalid")
    yield* git(path, "commit", "--quiet", "--allow-empty", "-m", "first")
    const storage = yield* git(path, "config", "--get", "extensions.refStorage")
    if (storage !== "reftable")
      return yield* Effect.fail(
        `extensions.refStorage is ${storage}, not reftable`,
      )
    const identity = {
      path: yield* git(path, "rev-parse", "--show-toplevel"),
      gitDir: yield* git(path, "rev-parse", "--absolute-git-dir"),
      commonDir: yield* git(
        path,
        "rev-parse",
        "--path-format=absolute",
        "--git-common-dir",
      ),
    }
    const base = Revision.make(yield* git(path, "rev-parse", "HEAD"))
    mkdirSync(`${dir}/state`)
    return { identity, base, state: `${dir}/state` } satisfies Setting
  })

/**
 * A {@link reftableSetting} whose config disagrees with git about the ref
 * storage (review 3 F3 re-review): `extensions.worktreeConfig` is on and
 * the worktree's `config.worktree` sets `extensions.refStorage` to
 * `files`. Git picks the backend from the repository's own `config` and
 * still uses the reftable; merged config shows `files`. Fails unless
 * merged config says `files` and `rev-parse --show-ref-format` says
 * `reftable`, so the test proves the conflict it relies on.
 */
export const reftableWithFilesWorktreeConfig = (dir: string) =>
  Effect.gen(function* () {
    const setting = yield* reftableSetting(dir)
    yield* git(
      setting.identity.path,
      "config",
      "extensions.worktreeConfig",
      "true",
    )
    writeFileSync(
      `${setting.identity.gitDir}/config.worktree`,
      "[extensions]\n\trefStorage = files\n",
    )
    const merged = yield* git(
      setting.identity.path,
      "config",
      "--get",
      "extensions.refStorage",
    )
    if (merged !== "files")
      return yield* Effect.fail(
        `merged extensions.refStorage is ${merged}, not files`,
      )
    const used = yield* git(
      setting.identity.path,
      "rev-parse",
      "--show-ref-format",
    )
    if (used !== "reftable")
      return yield* Effect.fail(`git uses ${used} ref storage, not reftable`)
    return setting
  })

/** The snapshot of the setting's worktree through `start`. */
export const snapshotWith = (start: StartGit) => (setting: Setting) =>
  snapshotProgramWith(start)(emptyHome)(setting.identity)(
    { worktree: setting.identity.path, stateDirectory: setting.state },
    setting.base,
  )

/** The snapshot over the real process call. */
export const snapshot = snapshotWith(startGit)

/** The real process call, which first records each invocation in `calls`. */
export const recordingStart =
  (calls: Array<GitInvocation>): StartGit =>
  (invocation) =>
    Effect.andThen(
      Effect.sync(() => {
        calls.push(invocation)
      }),
      startGit(invocation),
    )

/**
 * The git command of a recorded invocation, after the six override args: its
 * first two words.
 */
export const commandOf = (call: GitInvocation) => call.args.slice(6, 8)

/** A test over a fresh supervisor worktree. */
export const inSupervisor =
  <A, E>(use: (setting: Setting, dir: string) => Effect.Effect<A, E>) =>
  () =>
    withRepo((dir, owner) =>
      Effect.flatMap(supervisor(dir, owner), (setting) => use(setting, dir)),
    )
