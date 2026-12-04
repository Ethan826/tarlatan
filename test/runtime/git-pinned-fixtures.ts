// Shared steps of the pinned-git tests: a supervisor worktree beside a decoy,
// the readings of each, and a read through the pinned runner.
// Split from git-pinned.test.ts; its full header is in git-pinned.test.ts.
import { Effect } from "effect"
import { writeFileSync } from "node:fs"
import { Revision } from "../../src/domain/ids.ts"
import { startGit } from "../../src/runtime/git.ts"
import {
  pinnedGitWith,
  type RecordedGitIdentity,
} from "../../src/runtime/git-environment.ts"
import { type RunGit } from "../../src/runtime/git-runners.ts"
import { addWorktreeWith } from "../../src/runtime/worktree.ts"
import { cleanRun, emptyHome, git, gitWith, makeRepo } from "./git-repo.ts"

/** The runner under test: the pinned runner over the real process call. */
const pinned = pinnedGitWith(startGit)(emptyHome)

/** The supervisor worktree, the decoy repository and the identity recorded
 * before any plant. */
export interface Setting {
  readonly recorded: RecordedGitIdentity
  readonly decoy: string
}

/**
 * Adds `<dir>/worktree` on `tarlatan/t`, records its identity, makes the
 * decoy at `<dir>/decoy`, and gives each a distinct config key and
 * untracked file.
 */
export const supervisorAndDecoy = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const base = Revision.make(yield* git(owner, "rev-parse", "HEAD"))
    yield* addWorktreeWith(cleanRun)(owner, {
      branch: "tarlatan/t",
      path: `${dir}/worktree`,
      base,
    })
    const recorded = {
      path: yield* git(`${dir}/worktree`, "rev-parse", "--show-toplevel"),
      gitDir: yield* git(`${dir}/worktree`, "rev-parse", "--absolute-git-dir"),
      commonDir: yield* git(
        `${dir}/worktree`,
        "rev-parse",
        "--path-format=absolute",
        "--git-common-dir",
      ),
    }
    yield* makeRepo(dir, "decoy")
    yield* git(owner, "config", "probe.where", "owner")
    yield* git(`${dir}/decoy`, "config", "probe.where", "decoy")
    writeFileSync(`${recorded.path}/only-in-supervisor`, "")
    writeFileSync(`${dir}/decoy/only-in-decoy`, "")
    return { recorded, decoy: `${dir}/decoy` }
  })

/** HEAD, the common config key and the untracked files, read through `run` in
 * the recorded path. */
export const readings = (run: RunGit, setting: Setting) =>
  Effect.all({
    head: gitWith(run)(setting.recorded.path, "symbolic-ref", "HEAD"),
    where: gitWith(run)(
      setting.recorded.path,
      "config",
      "--get",
      "probe.where",
    ),
    untracked: gitWith(run)(
      setting.recorded.path,
      "ls-files",
      "--others",
      "--exclude-standard",
    ),
  })

/** What the three reads give in the recorded supervisor worktree. */
export const supervisorReadings = {
  head: "refs/heads/tarlatan/t",
  where: "owner",
  untracked: "only-in-supervisor",
}

export const throughPinned = (setting: Setting) => pinned(setting.recorded)
