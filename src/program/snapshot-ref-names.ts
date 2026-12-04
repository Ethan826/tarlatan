// How a kept-ref listing resolves a ref by name: the exact ref's object,
// whether a name is a valid ref name, and the repository's ref storage.
import { Effect, Option } from "effect"
import type { Revision } from "../domain/ids.ts"
import { KeptRefFailed } from "../domain/kept-ref-errors.ts"
import { type ListedRef } from "../domain/kept-ref-reading.ts"
import { type RecordedGitIdentity } from "../domain/session.ts"
import type { GitCommandFailed } from "../domain/worktree-errors.ts"
import { resolvedLooseRef } from "../features/kept-refs.ts"
import { decodeConfigValue } from "../format/config-value.ts"
import { decodeRefFormat } from "../format/ref-format.ts"
import { decodeRevParseRevision } from "../format/rev-parse.ts"
import { type RunGit } from "../runtime/git-runners.ts"
import { keptRefArgs } from "../runtime/kept-ref-args.ts"
import { successExit } from "./snapshot-steps.ts"
import {
  recordedTree,
  refFailed,
  succeeded,
  verified,
} from "./snapshot-ref-reads.ts"

/**
 * The exit code of `git show-ref --verify --quiet` for a ref that does not
 * resolve.
 */
const missingRefExit = 1

/** The exit code of `git show-ref --exists` for a ref that exists as stored. */
const storedExit = 0

/**
 * The exit code of `git check-ref-format` for a name that is not a valid ref
 * name.
 */
const invalidNameExit = 1

/** The exit code of `git config --get` for a key that is not set. */
const unsetExit = 1

/**
 * The loose ref `name`, which `for-each-ref` omitted, as git resolves that
 * exact ref (review F3B, F4B): its own object, which a deletion checks
 * against, and the tree of the commit that object peels to, through an
 * annotated tag too (review F5C). None when it resolves to nothing, or to
 * an object that is missing (review F5B), so it is classified as
 * unresolved.
 */
export const resolvedByName = (run: RunGit, cwd: string, name: string) =>
  Effect.gen(function* () {
    const object = yield* exactObject(run, cwd, name)
    if (Option.isNone(object)) return Option.none<ListedRef>()
    const commit = yield* verified(
      run,
      cwd,
      keptRefArgs.resolveCommit(object.value),
    )
    const tree = Option.isSome(commit)
      ? Option.some(yield* recordedTree(run, cwd, commit.value))
      : Option.none<Revision>()
    return resolvedLooseRef(name, object.value, tree)
  })

/**
 * Whether the loose name `name` is a valid ref name, by `git
 * check-ref-format` (review 3 F4): a file whose name git rejects is no ref
 * and is skipped, as git's own listing ignores it. Any exit but valid or
 * invalid is `KeptRefFailed`, so the listing fails with its reason rather
 * than dropping a ref.
 */
export const isRefName = (run: RunGit, cwd: string, name: string) => {
  const args = keptRefArgs.checkRefName(name)
  return Effect.flatMap(run(cwd, args), (output) =>
    output.exitCode === successExit
      ? Effect.succeed(true)
      : output.exitCode === invalidNameExit
        ? Effect.succeed(false)
        : Effect.fail(refFailed(args, output, output.stderr)),
  )
}

/**
 * The ref storage format git uses for the repository, none for the files
 * backend (review 3 F3, its re-review, and review F3C). Git is asked
 * first, by `git rev-parse --show-ref-format`, not merged config, which
 * can show `extensions.refStorage` from a worktree's `config.worktree`
 * that git ignores when it picks the backend. Only one known format on
 * one line counts as git's answer ({@link decodeRefFormat}): git 2.43
 * echoes the unknown option and exits 0, and then the format is read from
 * the repository's own config (`configuredStorage`). A failed run is
 * `KeptRefFailed`, so the listing fails rather than pass as complete.
 */
export const refFormatOf = (
  run: RunGit,
  identity: RecordedGitIdentity,
): Effect.Effect<Option.Option<string>, KeptRefFailed | GitCommandFailed> => {
  const args = keptRefArgs.refFormat
  return Effect.flatMap(succeeded(run, identity.path, args), (output) =>
    Option.match(decodeRefFormat(output.stdout), {
      onNone: () => configuredStorage(run, identity),
      onSome: (format) => Effect.succeed(Option.some(format)),
    }),
  )
}

/**
 * The object the exact ref `name` resolves to (review F4B): `show-ref
 * --verify` reads that ref path alone, never expanding it as `rev-parse`
 * does, which falls through from a dangling symbolic ref to a branch named
 * with the whole ref path. None when it does not resolve, or when it
 * exists but its object is missing ({@link storedButUnresolved}); any
 * other exit, or output that is not one object id, is `KeptRefFailed`.
 */
const exactObject = (run: RunGit, cwd: string, name: string) => {
  const args = keptRefArgs.refExists(name)
  return Effect.flatMap(run(cwd, args), (output) =>
    output.exitCode === missingRefExit
      ? Effect.succeed(Option.none<Revision>())
      : output.exitCode === successExit
        ? Effect.map(objectOf(run, cwd, name), Option.some)
        : storedButUnresolved(
            run,
            cwd,
            name,
            refFailed(args, output, output.stderr),
          ),
  )
}

/**
 * The object id `show-ref --verify --hash` prints for the exact ref `name`,
 * which resolves.
 */
const objectOf = (run: RunGit, cwd: string, name: string) => {
  const args = keptRefArgs.refObject(name)
  return Effect.flatMap(succeeded(run, cwd, args), (output) =>
    Effect.mapError(
      Effect.fromResult(decodeRevParseRevision(output.stdout)),
      (issue) => refFailed(args, output, issue.message),
    ),
  )
}

/**
 * After `show-ref --verify` failed on `name`, a loose ref `for-each-ref`
 * did not name, otherwise than "does not resolve" (`failed`), whether the
 * ref is still there as stored (review F5B): `show-ref --verify` exits 128
 * on a ref whose object is missing. Git 2.50's name listing names such a
 * ref with its id, and {@link program/snapshot-listing!lookedUpEntry} finds
 * its object missing, so this guards only a loose ref git did not name, such
 * as a symbolic link whose target holds a missing id. A ref that
 * `show-ref --exists` finds is unresolved (none) and the listing goes on. Any
 * other answer keeps the failure `failed`, so the listing fails rather than
 * guess.
 */
const storedButUnresolved = (
  run: RunGit,
  cwd: string,
  name: string,
  failed: KeptRefFailed,
) =>
  Effect.flatMap(run(cwd, keptRefArgs.refStored(name)), (output) =>
    output.exitCode === storedExit
      ? Effect.succeed(Option.none<Revision>())
      : Effect.fail(failed),
  )

/**
 * `extensions.refStorage` from the repository's own config file, where
 * git picks the backend (review F3C): none when it is not set, which is
 * the files backend. Any other exit, or a value that is not one non-empty
 * line, is `KeptRefFailed`.
 */
const configuredStorage = (run: RunGit, identity: RecordedGitIdentity) => {
  const args = keptRefArgs.configuredRefStorage(identity.commonDir)
  return Effect.flatMap(run(identity.path, args), (output) =>
    output.exitCode === unsetExit
      ? Effect.succeed(Option.none<string>())
      : output.exitCode === successExit
        ? Effect.mapBoth(Effect.fromResult(decodeConfigValue(output.stdout)), {
            onFailure: (issue) => refFailed(args, output, issue.reason),
            onSuccess: (storage) => Option.some(storage),
          })
        : Effect.fail(refFailed(args, output, output.stderr)),
  )
}
