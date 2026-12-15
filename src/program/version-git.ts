// Git reads for the running checkout's release identity (issue 9).
// Discovery must find the checkout itself before HEAD, tag and porcelain
// reads can use its pinned metadata with optional locks disabled.
import { Array as Arr, Effect, Match, String } from "effect"
import type { Revision } from "../domain/ids.ts"
import { decodePathList } from "../format/path-list.ts"
import {
  decodeIdentityRun,
  decodeRevParsePath,
  decodeRevParseRevision,
} from "../format/rev-parse.ts"
import {
  cleanGitWith,
  emptyTree,
  pinnedGitWith,
} from "../runtime/git-environment.ts"
import { startGit } from "../runtime/git.ts"
import type { GitInvocation, RunGit } from "../runtime/git-runners.ts"
import { revParseArgs } from "../runtime/worktree.ts"
import { accountGitEnvironment } from "./account-git.ts"
import {
  headCheckArgs,
  noOptionalLocks,
  uncommittedStatusCommand,
} from "./uncommitted-args.ts"

const topLevelArgs = ["rev-parse", "--show-toplevel"]
const commonDirArgs = revParseArgs.commonDir
const rootUnreadable = "git could not read the worktree root"

/** Discovers the running checkout and pins reads to its own metadata. */
export const versionGit = (path: string, home: string) =>
  Effect.gen(function* () {
    const discover = cleanGitWith(startReadOnly)(home)
    yield* requireRoot(discover, path)
    const gitDir = yield* readGitPath(discover, path, revParseArgs.gitDir)
    const commonDir = yield* readGitPath(discover, path, commonDirArgs)
    const run = pinnedGitWith(startReadOnly)(home)({ path, gitDir, commonDir })
    return { path, commonDir, run }
  })

/** Reads one full HEAD id through the pinned runner. */
export const versionHead = (run: RunGit, path: string) =>
  Effect.flatMap(stdout(run, path, headCheckArgs), (text) =>
    Effect.mapError(
      Effect.fromResult(decodeRevParseRevision(text)),
      () => "git printed an invalid HEAD",
    ),
  )

/** Checks the exact tag name among tags pointing at the observed commit. */
export const hasVersionTag = (
  run: RunGit,
  path: string,
  commit: Revision,
  version: string,
) =>
  Effect.map(
    stdout(run, path, [
      "for-each-ref",
      "--format=%(refname)",
      "--points-at",
      commit,
      "refs/tags/",
    ]),
    (tags) => tags.split("\n").includes(`refs/tags/v${version}`),
  )

/** Uses the task-review porcelain arguments and the empty attribute tree. */
export const versionDirt = (run: RunGit, path: string) =>
  Effect.gen(function* () {
    const args = [`--attr-source=${emptyTree}`, ...uncommittedStatusCommand]
    const text = yield* stdout(run, path, args)
    const changes = yield* Effect.mapError(
      Effect.fromResult(decodePathList(text)),
      () => "git printed invalid worktree status",
    )
    return Arr.isReadonlyArrayNonEmpty(changes)
  })

/** All reads disable writes through optional locks or lazy object fetching. */
const startReadOnly = (invocation: GitInvocation) =>
  startGit({
    ...invocation,
    args: [noOptionalLocks, ...invocation.args],
    env: {
      ...invocation.env,
      ...accountGitEnvironment,
      GIT_ATTR_NOSYSTEM: "1",
    },
  })

/** A successful discovery may still have climbed into a parent repository. */
const requireRoot = (run: RunGit, path: string) =>
  Effect.flatMap(
    Effect.flatMap(
      Effect.mapError(run(path, topLevelArgs), () => rootUnreadable),
      (output) =>
        Effect.mapError(
          Effect.fromResult(decodeIdentityRun(output)),
          () => "git printed an invalid worktree root",
        ),
    ),
    (decoded) =>
      Match.valueTags(decoded, {
        IdentityPrinted: (root) =>
          Effect.filterOrFail(
            Effect.succeed(root.path),
            (top) => top === path,
            () => "git discovered a different root",
          ),
        IdentityNoRepository: () => Effect.fail("no git repository"),
        IdentityUnread: () => Effect.fail(rootUnreadable),
      }),
  )

/** A separate rev-parse per directory preserves every byte of each path. */
const readGitPath = (run: RunGit, path: string, args: ReadonlyArray<string>) =>
  Effect.flatMap(stdout(run, path, args), (text) =>
    Effect.mapError(
      Effect.fromResult(decodeRevParsePath(text)),
      () => "git printed an invalid metadata directory",
    ),
  )

/** Warnings can mean unread files even when porcelain's exit code is zero. */
const stdout = (run: RunGit, path: string, args: ReadonlyArray<string>) => {
  const reason = `git could not read ${args.join(" ")}`
  return Effect.map(
    Effect.filterOrFail(
      Effect.mapError(run(path, args), () => reason),
      (output) => output.exitCode === 0 && String.isEmpty(output.stderr),
      () => reason,
    ),
    (output) => output.stdout,
  )
}
