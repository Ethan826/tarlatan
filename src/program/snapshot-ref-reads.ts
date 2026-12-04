// The single git reads behind a kept-ref listing: running a ref command and
// requiring its exit, and finding an object, its commit's tree and a tree id.
import { Effect, Option } from "effect"
import type { Revision } from "../domain/ids.ts"
import { KeptRefFailed } from "../domain/kept-ref-errors.ts"
import { decodeObjectPresence } from "../format/object-presence.ts"
import { decodeRevParseRevision } from "../format/rev-parse.ts"
import { type GitOutput, type RunGit } from "../runtime/git-runners.ts"
import { keptRefArgs } from "../runtime/kept-ref-args.ts"
import { successExit } from "./snapshot-steps.ts"

/** A ref command that did not do its work. */
export const refFailed = (
  args: ReadonlyArray<string>,
  output: GitOutput,
  detail: string,
) => new KeptRefFailed({ args, exitCode: output.exitCode, detail })

/**
 * Runs one command and requires exit 0; any other exit is `KeptRefFailed` with
 * git's stderr.
 */
export const succeeded = (
  run: RunGit,
  cwd: string,
  args: ReadonlyArray<string>,
) =>
  Effect.flatMap(run(cwd, args), (output) =>
    output.exitCode === successExit
      ? Effect.succeed(output)
      : Effect.fail(refFailed(args, output, output.stderr)),
  )

/**
 * Whether `object` exists, by `cat-file -e` ({@link decodeObjectPresence}):
 * a missing object is a value, not a failure; any other exit is
 * `KeptRefFailed` with git's stderr, so the listing fails rather than
 * guess.
 */
export const objectPresent = (run: RunGit, cwd: string, object: Revision) => {
  const args = keptRefArgs.objectExists(object)
  return Effect.flatMap(run(cwd, args), (output) =>
    Option.match(decodeObjectPresence(output.exitCode), {
      onNone: () => Effect.fail(refFailed(args, output, output.stderr)),
      onSome: (present) => Effect.succeed(present),
    }),
  )
}

/**
 * The tree of `object`, an object that exists, when it is itself a commit;
 * none for a tree, a blob or a tag, as `for-each-ref`'s `%(tree)` gave
 * (dogfood-8 owner rulings 5 and 6). The commit `object` peels to is
 * `object` itself only when it is a commit; a tag peels to another id.
 * The tree is the id the commit records ({@link recordedTree}), so a
 * commit whose tree object is missing keeps it (dogfood-8a4 F2).
 */
export const ownCommitTree = (run: RunGit, cwd: string, object: Revision) =>
  Effect.flatMap(
    verified(run, cwd, keptRefArgs.resolveCommit(object)),
    (commit) =>
      Option.exists(commit, (id) => id === object)
        ? Effect.map(recordedTree(run, cwd, object), Option.some)
        : Effect.succeed(Option.none<Revision>()),
  )

/**
 * The tree id the commit `commit`, which exists, records, asked for alone
 * by `log -1 --format=%T` without the tree object, which may be missing
 * (dogfood-8a4 F2). The raw commit is never read, so a commit stored in a
 * legacy encoding, whose bytes the process call would refuse as no UTF-8,
 * still gives its tree (dogfood-8a4 re-review 2 F1). The lookup reads the
 * one commit, never its parents, and prints UTF-8 whatever the
 * repository's log output encoding (dogfood-8a5 F1, F2). A failed run, or
 * output that is not one object id, is `KeptRefFailed`.
 */
export const recordedTree = (run: RunGit, cwd: string, commit: Revision) => {
  const args = keptRefArgs.recordedTree(commit)
  return Effect.flatMap(succeeded(run, cwd, args), (output) =>
    Effect.mapError(
      Effect.fromResult(decodeRevParseRevision(output.stdout)),
      (issue) => refFailed(args, output, issue.message),
    ),
  )
}

/**
 * The exit code of `git rev-parse --verify --quiet` for a name that resolves to
 * nothing.
 */
const unresolvedExit = 1

/**
 * Runs one `rev-parse --verify --quiet` and decodes the object it prints:
 * none on exit 1, when the name resolves to nothing; any other exit, or
 * output that is not one object id, is `KeptRefFailed`.
 */
export const verified = (
  run: RunGit,
  cwd: string,
  args: ReadonlyArray<string>,
) =>
  Effect.flatMap(run(cwd, args), (output) =>
    output.exitCode === unresolvedExit
      ? Effect.succeed(Option.none<Revision>())
      : output.exitCode === successExit
        ? Effect.mapBoth(
            Effect.fromResult(decodeRevParseRevision(output.stdout)),
            {
              onFailure: (issue) => refFailed(args, output, issue.message),
              onSuccess: (object) => Option.some(object),
            },
          )
        : Effect.fail(refFailed(args, output, output.stderr)),
  )
