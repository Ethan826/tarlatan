// The decisions of a launch with test commands (design
// 2026-11-30-agent-run-tests-design.md, "Configuration", "Preflight",
// "The time cap"; dogfood-11 rulings 2, 4 and 7). Pure: the file system's
// answers, a real path or a version line, are passed in, and the real-path
// lookup is injected. Program reads; these decide.
import { Array as Arr, Option, Record, Result, String, pipe } from "effect"
import {
  minimumNodeMajor,
  NodeUnusable,
  TestLaunchPathRefused,
  WritablePathRefused,
  writableCacheRoots,
} from "../domain/test-commands.ts"
import {
  type FileIdentity,
  type IdentityLookup,
  isPlainAbsolutePath,
  liesInByIdentity,
  liesInByTextOrIdentity,
  sameIdentity,
  sameIgnoringCase,
  strictlyUnderByIdentity,
} from "../domain/path-containment.ts"
import { clientScratchPrefix, clientScratchRole } from "./test-arguments.ts"

/** A real-path lookup: the path with every link resolved, none when it cannot be resolved. */
export type RealPathLookup = (path: string) => Option.Option<string>

/**
 * The client's default writable area for the user with id `uid`,
 * `/private/tmp/claude-<uid>` (probe 1): the area whose identity the
 * launch's refusals compare against when it exists (owner's ruling R2).
 */
export const clientAreaOf = (uid: number): string =>
  `${clientScratchPrefix}${globalThis.String(uid)}`

/**
 * The real paths a launch checks (dogfood-11 rulings 3 and 4): the files
 * `tl-test` runs from and the directories it must never write, by role,
 * the scratch directory the temporary directories go in, the worktree,
 * the state directory and the `writablePaths`; with the client's own
 * area, `/private/tmp/claude-<uid>`, and the lookup of an entry's device
 * and inode by which every containment is also judged (owner's ruling R2).
 */
export interface LaunchPaths {
  /** By role: Node, `tl-test`'s script, tarlatan's root and the state directory. */
  readonly protectedPaths: Record.ReadonlyRecord<string, string>
  /** Tarlatan's root, which the profile denies writing, so nothing granted or edited may lie in it. */
  readonly tarlatanRoot: string
  readonly scratchRoot: string
  readonly worktree: string
  readonly stateDir: string
  readonly writablePaths: ReadonlyArray<string>
  /** `/private/tmp/claude-<uid>` ({@link clientAreaOf}); compared by identity when it exists. */
  readonly clientArea: string
  /** An entry's device and inode, read with lstat, opening nothing (owner's ruling R2). */
  readonly identityOf: IdentityLookup
}

/** The separator of PATH's directories. */
const pathListSeparator = ":"

/** The separator of path components. */
const separator = "/"

/** Node's `--version` output: `v<major>.<minor>.<patch>`. */
const nodeVersionLine = /^v([0-9]+)\.[0-9]+\.[0-9]+$/

/**
 * Checks the configured `writablePaths` (A2, D4; dogfood-11 ruling 2) and
 * returns their real paths, in order. Each must lie strictly under one of
 * the cache roots under `home` as written, and its real path strictly
 * under the same named roots under the home directory's real path. A
 * root's own real path is never trusted: when `~/.cache` itself is a link
 * to `~/.claude`, a child of it resolves under `~/.claude` and is refused
 * (review finding F2). A root itself, a path whose real path leaves the
 * roots (a link to `~/.claude`), a path outside the roots as written whose
 * real path is inside, and a path with no real path (or a home with none)
 * are each refused with {@link WritablePathRefused}, the first refusal
 * winning. A root itself is recognized ignoring letter case, while lying
 * under a root is judged with case kept, so `~/.CACHE/x` is refused: both
 * directions fail closed (owner's ruling R1, correction 3, finding F1).
 * Text is the first layer only: the real path is accepted only when one
 * of its parents, read with `identityOf`, has the device and inode of a
 * cache root under the home directory's real path, looked at without
 * following a link there, and the real path itself has none of theirs
 * (owner's ruling R2, correction 4, finding F1).
 */
export const checkWritablePaths = (
  paths: ReadonlyArray<string>,
  home: string,
  realPath: RealPathLookup,
  identityOf: IdentityLookup,
): Result.Result<ReadonlyArray<string>, WritablePathRefused> => {
  const roots = rootsUnder(home)
  const realRoots = Option.match(realPath(home), {
    onNone: (): ReadonlyArray<string> => [],
    onSome: rootsUnder,
  })
  const rootIdentities = Arr.getSomes(Arr.map(realRoots, identityOf))
  const checked = (path: string) =>
    checkedWritablePath(path, roots, {
      realRoots,
      rootIdentities,
      realPath,
      identityOf,
    })
  return Result.all(Arr.map(paths, checked))
}

/** The cache roots under the home directory's real path, by text and by identity, and the lookups. */
interface RealRoots {
  readonly realRoots: ReadonlyArray<string>
  readonly rootIdentities: ReadonlyArray<FileIdentity>
  readonly realPath: RealPathLookup
  readonly identityOf: IdentityLookup
}

/** The cache roots, by name, under the directory `home`. */
const rootsUnder = (home: string): ReadonlyArray<string> =>
  Arr.map(writableCacheRoots, (root) => `${home}/${root}`)

/**
 * Where a configured program may be found, in order (design "Preflight";
 * dogfood-11 ruling 7): an absolute path as it is; a path holding `/`
 * relative to the worktree; a bare name in each directory of the client
 * environment's `PATH`, `searchPath`, where a relative entry such as
 * `node_modules/.bin` is resolved from the worktree and an empty one names
 * the worktree, as the Bash tool, which starts there, would resolve them
 * (correction 2, finding F3). Nothing is resolved from tarlatan's own
 * working directory.
 */
export const programCandidates = (
  program: string,
  searchPath: Option.Option<string>,
  worktree: string,
): ReadonlyArray<string> =>
  isAbsolute(program)
    ? [program]
    : String.includes(separator)(program)
      ? [`${worktree}/${program}`]
      : Arr.map(
          Arr.map(pathEntries(searchPath), fromWorktree(worktree)),
          inDirectory(program),
        )

/**
 * Where tarlatan looks for Node (dogfood-11 ruling 4): `node` in each
 * directory of the client environment's `PATH`, in order, as tarlatan
 * itself would find it: an absolute entry as it is, a relative entry such
 * as `tools/bin` resolved from tarlatan's own working directory,
 * `workingDirectory`, and an empty entry naming that directory
 * (correction 3, finding F3). The Node found is refused, before its
 * version is read, wherever {@link launchPathRefusal} refuses a protected
 * path, the worktree among them.
 */
export const nodeCandidates = (
  searchPath: Option.Option<string>,
  workingDirectory: string,
): ReadonlyArray<string> =>
  Arr.map(
    Arr.map(pathEntries(searchPath), fromDirectory(workingDirectory)),
    inDirectory(nodeName),
  )

/** The program `tl-test` runs under. */
const nodeName = "node"

/** The entries of a `PATH`, empty ones kept; none when it is unset. */
const pathEntries = (
  searchPath: Option.Option<string>,
): ReadonlyArray<string> =>
  Option.match(searchPath, {
    onNone: () => [],
    onSome: String.split(pathListSeparator),
  })

/** A `PATH` entry as a directory: absolute as it is, relative from `directory`, empty as `directory`. */
const fromDirectory =
  (directory: string) =>
  (entry: string): string =>
    isAbsolute(entry)
      ? entry
      : entry === ""
        ? directory
        : `${directory}/${entry}`

/** A `PATH` entry as the Bash tool, which starts in the worktree, resolves it. */
const fromWorktree = fromDirectory

/**
 * Node's major version from `<node> --version` (dogfood-11 ruling 4):
 * accepted when it exited 0 and printed `v<major>.<minor>.<patch>` with a
 * major of 26 or later; otherwise {@link NodeUnusable}, naming `node`.
 */
export const nodeVersionVerdict = (
  node: string,
  exitCode: number,
  stdout: string,
): Result.Result<number, NodeUnusable> =>
  Option.match(Option.filter(majorOf(exitCode, stdout), atLeastMinimum), {
    onNone: () =>
      Result.fail(
        new NodeUnusable({
          reason: `${node} --version printed ${String.trim(stdout)}, not Node ${globalThis.String(minimumNodeMajor)} or later`,
        }),
      ),
    onSome: Result.succeed,
  })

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

/** One `writablePaths` entry against the roots as written and as real paths. */
const checkedWritablePath = (
  path: string,
  roots: ReadonlyArray<string>,
  real: RealRoots,
): Result.Result<string, WritablePathRefused> =>
  Arr.some(roots, (root) => sameIgnoringCase(path, root))
    ? Result.fail(
        writableRefused(path, "is a cache root itself, not a path under one"),
      )
    : !Arr.some(roots, (root) => isStrictlyUnder(path, root))
      ? Result.fail(
          writableRefused(
            path,
            "does not lie under ~/.cache, ~/Library/Caches or ~/.bun/install/cache",
          ),
        )
      : Option.match(real.realPath(path), {
          onNone: () => Result.fail(writableRefused(path, "has no real path")),
          onSome: (resolved) => realUnderRoots(path, resolved, real),
        })

/**
 * A real path strictly under a root's real path by text, then by identity
 * (owner's ruling R2), or the refusal of the entry `path`.
 */
const realUnderRoots = (
  path: string,
  resolved: string,
  real: RealRoots,
): Result.Result<string, WritablePathRefused> =>
  !Arr.some(real.realRoots, (root) => isStrictlyUnder(resolved, root))
    ? Result.fail(
        writableRefused(
          path,
          `has the real path ${resolved}, which does not lie strictly under a cache root`,
        ),
      )
    : Option.match(identityWhy(resolved, real), {
        onNone: () => Result.succeed(resolved),
        onSome: (why) =>
          Result.fail(
            writableRefused(
              path,
              `has the real path ${resolved}, which ${why}`,
            ),
          ),
      })

/**
 * Why a real path fails the allowlist by identity, if it does: it is a
 * cache root itself, or none of its parents is one (owner's ruling R2).
 */
const identityWhy = (
  resolved: string,
  real: RealRoots,
): Option.Option<string> =>
  Option.exists(real.identityOf(resolved), (own) =>
    Arr.some(real.rootIdentities, sameIdentity(own)),
  )
    ? Option.some("is a cache root itself by device and inode")
    : Arr.some(real.rootIdentities, (root) =>
          strictlyUnderByIdentity(real.identityOf, resolved, root),
        )
      ? Option.none()
      : Option.some(
          "does not lie strictly under a cache root by device and inode",
        )

/** The refusal of the `writablePaths` entry `path` for `reason`. */
const writableRefused = (path: string, reason: string) =>
  new WritablePathRefused({ path, reason })

/** Whether `path` lies strictly under the directory `root`. */
const isStrictlyUnder = (path: string, root: string): boolean =>
  pipe(path, String.startsWith(`${root}${separator}`))

/** Whether a path is absolute. */
const isAbsolute = (path: string): boolean =>
  pipe(path, String.startsWith(separator))

/** `program` in the directory `directory`. */
const inDirectory = (program: string) => (directory: string) =>
  `${directory}/${program}`

/** The major version a successful `--version` printed, if it is Node's form. */
const majorOf = (exitCode: number, stdout: string): Option.Option<number> =>
  exitCode === 0
    ? Option.flatMap(
        Option.fromNullishOr(nodeVersionLine.exec(String.trim(stdout))),
        (match) =>
          Option.map(Option.fromNullishOr(match[1]), globalThis.Number),
      )
    : Option.none()

/** Whether a major version is at least {@link minimumNodeMajor}. */
const atLeastMinimum = (major: number): boolean => major >= minimumNodeMajor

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
  !isPlainAbsolutePath(path)
    ? Option.some("is not a plain absolute path")
    : liesIn(paths, path, paths.worktree)
      ? Option.some("lies in the worktree")
      : inClientArea(paths, path)
        ? Option.some("lies in the client's default writable area")
        : Arr.some([paths.scratchRoot, ...paths.writablePaths], (area) =>
              liesIn(paths, path, area),
            )
          ? Option.some("lies in a path the sandbox may write")
          : Option.none()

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
          reason: "lies in the client's default writable area",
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
  !isPlainAbsolutePath(paths.scratchRoot)
    ? Option.some("is not a plain absolute path")
    : liesIn(paths, paths.scratchRoot, paths.worktree) ||
        liesIn(paths, paths.worktree, paths.scratchRoot)
      ? Option.some("overlaps the worktree")
      : inClientArea(paths, paths.scratchRoot)
        ? Option.some("lies in the client's default writable area")
        : liesIn(paths, paths.scratchRoot, paths.stateDir)
          ? Option.some("lies in the state directory")
          : liesIn(paths, paths.scratchRoot, paths.tarlatanRoot)
            ? Option.some("lies in tarlatan's root")
            : Option.none()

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
