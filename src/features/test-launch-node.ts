// Where a launch finds Node: the candidate paths from PATH and the verdict
// on the version it printed, apart from the checks of the writable paths.
import { Array as Arr, Option, Result, String, pipe } from "effect"
import { minimumNodeMajor, NodeUnusable } from "../domain/test-commands.ts"
import { separator } from "./test-launch-paths.ts"

/** The separator of PATH's directories. */
const pathListSeparator = ":"

/** Node's `--version` output: `v<major>.<minor>.<patch>`. */
const nodeVersionLine = /^v([0-9]+)\.[0-9]+\.[0-9]+$/

/** The program `tl-test` runs under. */
const nodeName = "node"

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
 * version is read, wherever {@link features/test-launch!launchPathRefusal}
 * refuses a protected path, the worktree among them.
 */
export const nodeCandidates = (
  searchPath: Option.Option<string>,
  workingDirectory: string,
): ReadonlyArray<string> =>
  Arr.map(
    Arr.map(pathEntries(searchPath), fromDirectory(workingDirectory)),
    inDirectory(nodeName),
  )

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
          reason: String.ReducerConcat.combineAll([
            `${node} --version printed ${String.trim(stdout)}, `,
            `not Node ${globalThis.String(minimumNodeMajor)} or later`,
          ]),
        }),
      ),
    onSome: Result.succeed,
  })

/** The entries of a `PATH`, empty ones kept; none when it is unset. */
const pathEntries = (
  searchPath: Option.Option<string>,
): ReadonlyArray<string> =>
  Option.match(searchPath, {
    onNone: () => Arr.empty(),
    onSome: String.split(pathListSeparator),
  })

/**
 * A `PATH` entry as a directory: absolute as it is, relative from `directory`,
 * empty as `directory`.
 */
const fromDirectory =
  (directory: string) =>
  (entry: string): string =>
    isAbsolute(entry)
      ? entry
      : String.isEmpty(entry)
        ? directory
        : `${directory}/${entry}`

/**
 * A `PATH` entry as the Bash tool, which starts in the worktree, resolves it.
 */
const fromWorktree = fromDirectory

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

/** `program` in the directory `directory`. */
const inDirectory = (program: string) => (directory: string) =>
  `${directory}/${program}`

/** Whether a path is absolute. */
const isAbsolute = (path: string): boolean =>
  pipe(path, String.startsWith(separator))
