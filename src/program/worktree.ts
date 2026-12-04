// The supervisor worktree's creation and startup check (design "Supervisor
// worktree"; plan B11a and the owner's rulings on it): Runtime runs git
// and reads the file system, Format decodes the raw output and Features
// decides. Program performs the reads, passes them to Format and Features,
// and sequences the prechecks, the add and the reads after it (ruling 2
// and the ruling on R2 of the B11a review). Creation lives here because it
// runs Features checks and Runtime imports only Domain. The production
// entry points, `worktreeProgram`, run every git command through the clean
// runner (plan B11b), and the startup attribute check through the runner
// pinned to the recorded worktree (plan B11d), with the empty root
// `.gitattributes` allowance until configuration supplies one (decision
// M09, option a).
import { Effect, Option } from "effect"
import { WorktreeCreated } from "../domain/events.ts"
import {
  noAttributeAllowance,
  type AttributeAllowance,
} from "../domain/attributes.ts"
import type { Revision } from "../domain/ids.ts"
import { supervisorBranch } from "../domain/worktree.ts"
import { checkCreated } from "../features/worktree-created.ts"
import {
  refuseExistingBranch,
  refuseExistingPath,
  requireAbsolute,
} from "../features/worktree-precheck.ts"
import { decodeRevParseLine, decodeRevParsePath } from "../format/rev-parse.ts"
import { statOf } from "../runtime/file-paths.ts"
import {
  cleanGitWith,
  pinnedGitWith,
  startGit,
  type RunGit,
  type StartGit,
} from "../runtime/git.ts"
import {
  addWorktreeWith,
  probeBranchWith,
  readAddedWith,
  revParseArgs,
} from "../runtime/worktree.ts"
import { checkAttributeSourcesWith } from "./attribute-sources.ts"
import {
  baseOf,
  decoded,
  identityOf,
  ownerCommonDir,
} from "./worktree-reads.ts"
export { identifyWorktreeWith } from "./worktree-identify.ts"
import {
  identifyWorktreeWith,
  type WorktreeCheck,
} from "./worktree-identify.ts"
export type { WorktreeCheck } from "./worktree-identify.ts"

/** What creating the supervisor worktree needs (design "Creation"). */
export interface WorktreeRequest {
  /**
   * The owner's checkout, read once for `rev-parse HEAD` and the branch check.
   */
  readonly ownerCheckout: string
  /**
   * Where the worktree goes: an absolute path, `<stateDir>/worktree`, outside
   * the owner's checkout.
   */
  readonly path: string
  /** The configured name; the branch is `tarlatan/<name>`. */
  readonly name: string
  /** The configured start revision; none means the owner's HEAD. */
  readonly start: Option.Option<Revision>
}

/** The creation half of {@link WorktreeProgram}. */
export interface WorktreeCreation {
  /**
   * Creates the supervisor worktree (design "Creation") and returns the
   * fields of `WorktreeCreated`. Fails with `WorktreePathNotAbsolute`
   * before any git command when the path is not absolute; with
   * `AttributeSourcesRefused` when the base revision or the repository has
   * an attribute source that option A refuses, or the config holds any
   * conditional include (option R; plan B11c), and with
   * `AttributeSourcesUnread` when a source could not be read and none that
   * was read is refused, both checked in the owner's checkout before the
   * branch and path prechecks; with `WorktreeBranchExists` or
   * `WorktreePathExists` before running `worktree add`; with `PathUnreadable`
   * when `stat` cannot inspect the path; with `WorktreeNotAsCreated` when the
   * new worktree is not at the requested path on its branch; and with
   * `GitCommandFailed` (args, exit code and stderr) when a git command fails.
   * The path is refused only if it exists when the precheck runs: an empty
   * directory that appears between the precheck and the add may be accepted by
   * git, and no lock prevents that. A branch created in that window makes the
   * add fail. Nothing is cleaned up on any failure.
   */
  readonly createWorktree: ReturnType<typeof createWorktreeWith>
}

/**
 * The worktree entry points over one git runner, as
 * {@link worktreeProgramWith} builds them.
 */
export interface WorktreeProgram extends WorktreeCreation, WorktreeCheck {}

/**
 * {@link WorktreeProgram.createWorktree} over an injected git runner and
 * root `.gitattributes` allowance (decision M09). Requires an absolute
 * path before anything runs (Features), resolves the base (Runtime reads,
 * Format decodes), runs the attribute check on the base and the owner's
 * repository (plan B11c), runs the branch and path prechecks (Runtime reads,
 * Features decides), adds the worktree (Runtime), decodes each read after
 * it (Format), and checks that the top level is the requested path with
 * symlinks resolved and that HEAD is `refs/heads/tarlatan/<name>`
 * (Features). The recorded `path` is git's top level, the form `git
 * worktree list` prints.
 */
export const createWorktreeWith = (
  run: RunGit,
  allowance: AttributeAllowance,
) =>
  Effect.fn("createWorktree")(function* (request: WorktreeRequest) {
    const path = yield* Effect.fromResult(requireAbsolute(request.path))
    const branch = supervisorBranch(request.name)
    const base = yield* baseOf(run, request.ownerCheckout, request.start)
    const commonDir = yield* ownerCommonDir(run, request.ownerCheckout)
    yield* checkAttributeSourcesWith(run, allowance)(
      { cwd: request.ownerCheckout, commonDir },
      base,
    )
    const probe = yield* probeBranchWith(run)(request.ownerCheckout, branch)
    yield* Effect.fromResult(refuseExistingBranch(branch, probe))
    yield* Effect.fromResult(refuseExistingPath(path, yield* statOf(path)))
    yield* addWorktreeWith(run)(request.ownerCheckout, { branch, path, base })
    return yield* addedWorktree(run, { path, branch, base })
  })

/**
 * The worktree added at `path` on `branch` from `base`, read back and checked:
 * its top level and HEAD ref decoded, the top level compared with the
 * requested path with symlinks resolved and HEAD with the branch
 * (Features), and its git directories decoded.
 */
const addedWorktree = (
  run: RunGit,
  added: {
    readonly path: string
    readonly branch: string
    readonly base: Revision
  },
) =>
  Effect.gen(function* () {
    const { path, branch, base } = added
    const read = yield* readAddedWith(run)(path)
    const found = yield* Effect.all({
      toplevel: decoded(
        decodeRevParsePath,
        read.toplevel,
        revParseArgs.toplevel,
      ),
      headRef: decoded(decodeRevParseLine, read.headRef, revParseArgs.headRef),
    })
    yield* Effect.fromResult(
      checkCreated({ resolvedPath: read.resolvedPath, branch }, found),
    )
    const identity = yield* identityOf(read)
    return new WorktreeCreated({
      path: found.toplevel,
      branch,
      base,
      ...identity,
    })
  })

/**
 * The worktree entry points over one process call, one root
 * `.gitattributes` allowance and one `home`. Creation and the startup
 * check's listing, `stat` and identity reads run through
 * `cleanGitWith(start)(home)`; the startup attribute check runs through
 * `pinnedGitWith(start)(home)` for the recorded worktree (plan B11d). Both
 * attribute checks judge the root `.gitattributes` under `allowance`
 * (decision M09, option a). `home` is an empty directory the caller
 * creates and owns; nothing here checks it.
 */
export const worktreeProgramWith =
  (start: StartGit, allowance: AttributeAllowance) =>
  (home: string): WorktreeProgram => {
    const run = cleanGitWith(start)(home)
    const pinTo = pinnedGitWith(start)(home)
    return {
      createWorktree: createWorktreeWith(run, allowance),
      identifyWorktree: identifyWorktreeWith(run, pinTo, allowance),
    }
  }

/**
 * The production entry points: {@link worktreeProgramWith} over the real
 * process call, `startGit` (plan B11b), and the empty allowance, so
 * option A holds unchanged until configuration supplies a target's lines
 * (decision M09, option a).
 */
export const worktreeProgram = worktreeProgramWith(
  startGit,
  noAttributeAllowance,
)
