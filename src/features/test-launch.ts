// The decisions of a launch with test commands (design
// 2026-11-30-agent-run-tests-design.md, "Configuration", "Preflight",
// "The time cap"; dogfood-11 rulings 2, 4 and 7). Pure: the file system's
// answers, a real path or a version line, are passed in, and the real-path
// lookup is injected. Program reads; these decide.
import { Array as Arr, Option, Record } from "effect"
import { TestLaunchPathRefused } from "../domain/test-commands.ts"
import {
  isPlainAbsolutePath,
  liesInByIdentity,
  liesInByTextOrIdentity,
} from "../domain/path-containment.ts"
import { type LaunchPaths } from "./test-launch-paths.ts"
import { clientScratchRole } from "./test-environment.ts"
export {
  programCandidates,
  nodeCandidates,
  nodeVersionVerdict,
} from "./test-launch-node.ts"

export { checkWritablePaths } from "./test-launch-writable.ts"

export { clientAreaOf } from "./test-launch-paths.ts"
export type { RealPathLookup, LaunchPaths } from "./test-launch-paths.ts"

/**
 * The first refused path of a launch, if any (dogfood-11 rulings 3 and
 * 4). Each protected path must be a plain absolute path and lie neither in
 * the worktree, nor in the client's default writable area
 * (`/private/tmp/claude-`), nor in the scratch directory or a
 * `writablePaths` path, which the sandbox may write. The scratch
 * directory must be a plain absolute path outside the worktree, the
 * client's area, the state directory and tarlatan's root, whose denial
 * would win over its allowance. Neither the worktree nor a `writablePaths`
 * path may lie in the state directory or tarlatan's root, which the
 * profile denies writing (review finding F6). The worktree may not lie in
 * the client's default writable area either: `tl-test`'s runner refuses
 * a worktree there, so every test command would be DID NOT START
 * (correction 2, finding F1). Every path is a real path. Every
 * containment here ignores letter case, so a path written in another case
 * cannot escape a refusal on a case-insensitive volume; on a
 * case-sensitive one it may refuse a path that was safe (owner's ruling
 * R1, correction 3, finding F1). That text is the first layer: every
 * containment is also decided by file system identity, so a path in
 * another spelling of an area, such as `/System/Volumes/Data/Users/o/wt`
 * for `/Users/o/wt`, is refused when it or a parent has the area's device
 * and inode, and the client's area is also compared by the identity of
 * `paths.clientArea` when it exists (owner's ruling R2, correction 4,
 * finding F1).
 */
export const launchPathRefusal = (
  paths: LaunchPaths,
): Option.Option<TestLaunchPathRefused> =>
  Arr.head(
    Arr.getSomes([
      ...Arr.map(
        Record.toEntries(paths.protectedPaths),
        protectedRefusal(paths),
      ),
      scratchRefusal(paths),
      worktreeScratchRefusal(paths),
      deniedAncestorRefusal(paths, worktreeRole, paths.worktree),
      ...Arr.map(paths.writablePaths, (path) =>
        deniedAncestorRefusal(paths, "a writable path", path),
      ),
    ]),
  )

/**
 * Whether `path` is `area` or lies under it, by text ignoring letter case
 * or by file system identity (owner's rulings R1 and R2): the containment
 * of every refusal here.
 */
const liesIn = (paths: LaunchPaths, path: string, area: string): boolean =>
  liesInByTextOrIdentity(paths.identityOf)(path, area)

/**
 * Whether `path` lies in the client's default writable area: under
 * `/private/tmp/claude-` by text, ignoring letter case, or in
 * `paths.clientArea` by identity (owner's rulings R1 and R2).
 */
const inClientArea = (paths: LaunchPaths, path: string): boolean =>
  Option.isSome(clientScratchRole({ path })) ||
  liesInByIdentity(paths.identityOf)(path, paths.clientArea)

/** Why one protected path is refused, if it is. */
const protectedRefusal =
  (paths: LaunchPaths) =>
  ([role, path]: readonly [
    string,
    string,
  ]): Option.Option<TestLaunchPathRefused> =>
    Option.map(
      protectedWhy(paths, path),
      (reason) => new TestLaunchPathRefused({ role, path, reason }),
    )

/** The first rule a protected path breaks. */
const protectedWhy = (
  paths: LaunchPaths,
  path: string,
): Option.Option<string> =>
  firstReason([
    [() => !isPlainAbsolutePath(path), "is not a plain absolute path"],
    [() => liesIn(paths, path, paths.worktree), "lies in the worktree"],
    [() => inClientArea(paths, path), clientAreaReason],
    [
      () =>
        Arr.some([paths.scratchRoot, ...paths.writablePaths], (area) =>
          liesIn(paths, path, area),
        ),
      "lies in a path the sandbox may write",
    ],
  ])

/** The reason of the first rule in `rules` whose test holds, if any. */
const firstReason = (
  rules: ReadonlyArray<readonly [() => boolean, string]>,
): Option.Option<string> =>
  Option.map(
    Arr.findFirst(rules, ([holds]) => holds()),
    ([, reason]) => reason,
  )

/** Why a path in the client's default writable area is refused. */
const clientAreaReason = "lies in the client's default writable area"

/** The role the worktree's refusals name. */
const worktreeRole = "the worktree"

/**
 * The worktree's refusal when its real path lies in the client's default
 * writable area, by the rule `tl-test`'s runner applies to it
 * (`clientScratchRole`, dogfood-10 ruling 10), so a launch whose test
 * commands could only be DID NOT START is refused before admission
 * (correction 2, finding F1); or by identity in the client's own area
 * (owner's ruling R2).
 */
const worktreeScratchRefusal = (
  paths: LaunchPaths,
): Option.Option<TestLaunchPathRefused> =>
  inClientArea(paths, paths.worktree)
    ? Option.some(
        new TestLaunchPathRefused({
          role: worktreeRole,
          path: paths.worktree,
          reason: clientAreaReason,
        }),
      )
    : Option.none()

/** The scratch directory's refusal, if any. */
const scratchRefusal = (
  paths: LaunchPaths,
): Option.Option<TestLaunchPathRefused> =>
  Option.map(
    scratchWhy(paths),
    (reason) =>
      new TestLaunchPathRefused({
        role: "the scratch directory",
        path: paths.scratchRoot,
        reason,
      }),
  )

/** The first rule the scratch directory breaks. */
const scratchWhy = (paths: LaunchPaths): Option.Option<string> =>
  firstReason([
    [
      () => !isPlainAbsolutePath(paths.scratchRoot),
      "is not a plain absolute path",
    ],
    [
      () =>
        liesIn(paths, paths.scratchRoot, paths.worktree) ||
        liesIn(paths, paths.worktree, paths.scratchRoot),
      "overlaps the worktree",
    ],
    [() => inClientArea(paths, paths.scratchRoot), clientAreaReason],
    [
      () => liesIn(paths, paths.scratchRoot, paths.stateDir),
      "lies in the state directory",
    ],
    [
      () => liesIn(paths, paths.scratchRoot, paths.tarlatanRoot),
      "lies in tarlatan's root",
    ],
  ])

/**
 * The refusal of `path`, in the role `role`, when it lies in the state
 * directory or tarlatan's root: the profile denies writing both, and a
 * denial of an ancestor wins over an edit or a write grant below it.
 */
const deniedAncestorRefusal = (
  paths: LaunchPaths,
  role: string,
  path: string,
): Option.Option<TestLaunchPathRefused> =>
  Option.map(
    Arr.findFirst(
      [
        [paths.stateDir, "lies in the state directory"],
        [paths.tarlatanRoot, "lies in tarlatan's root"],
      ] as const,
      ([area]) => liesIn(paths, path, area),
    ),
    ([, reason]) => new TestLaunchPathRefused({ role, path, reason }),
  )
