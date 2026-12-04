// The Runtime pieces of snapshots kept by ref and of the restore (v0.2.0
// design, "What is kept", "The restore"; dogfood-8 owner rulings 5 and
// 7): the git commands Program runs through the pinned runner of
// `git.ts`, the digest of `.git/info/exclude`, and the names of the loose
// refs under `refs/tarlatan/`, which find a ref git cannot resolve and
// `for-each-ref` skips (review 2 F2), with the reads of the ref format git
// uses and of a ref name's validity (review 3 F3 and F4). Runtime builds the
// arguments; Format decodes what they print; Program decides.
import { Array as Arr, Effect, Option, Predicate, String } from "effect"
import { createHash } from "node:crypto"
import { lstatSync, readdirSync, readFileSync } from "node:fs"
import {
  ExcludeUnreadable,
  LooseRefsUnreadable,
} from "../domain/kept-snapshots.ts"
import { stateFiles } from "./state-files.ts"

export { keptRefArgs, restoreArgs } from "./kept-ref-args.ts"
export { zeroOid } from "./kept-ref-write-args.ts"

/**
 * The suffix of a lock file git writes beside a ref; never a ref itself (`git
 * check-ref-format`).
 */
const lockSuffix = ".lock"

/** The error code of a path that does not exist. */
const missingCode = "ENOENT"

/** The reason recorded when a thrown value carries no message. */
const unknownReason = "unknown error"

/**
 * The names of the loose refs under `prefix` (`refs/tarlatan/`, or a session's
 * prefix, each with its trailing slash): every regular file below
 * `<commonDir>/<prefix>`, a lock file left out, named as a ref. `for-each-ref`
 * can silently omit a dangling symbolic ref, which resolves to no id (review 2
 * F2); its file is still here, since git packs no symbolic ref. A direct ref
 * whose object is missing has an id, and git can still list it by name and that
 * id (dogfood-8a3 ruling 1). None when the directory is absent, as in a
 * repository that never kept a tree. The listing reads loose files only on the
 * files backend; a repository that keeps its refs in another storage, such as a
 * reftable, has none (review 3 F3). Every regular file's name is returned,
 * whatever it is; the caller leaves out a name that is not a valid ref name
 * (review 3 F4). Fails with `LooseRefsUnreadable` when a directory or entry
 * below it cannot be read. Reads names and kinds only, opening no file.
 */
export const readLooseRefNames = (
  commonDir: string,
  prefix: string,
): Effect.Effect<ReadonlyArray<string>, LooseRefsUnreadable> => {
  const path = `${commonDir}/${prefix}`
  const unreadable = (cause: unknown) =>
    new LooseRefsUnreadable({ path, reason: reasonOf(cause) })
  return Effect.flatMap(
    Effect.try({
      try: () => Option.some(lstatSync(path)),
      catch: (cause) => cause,
    }).pipe(
      Effect.catch((cause) =>
        isMissing(cause)
          ? Effect.succeed(Option.none())
          : Effect.fail(unreadable(cause)),
      ),
    ),
    (root) =>
      Option.isSome(root) && root.value.isDirectory()
        ? Effect.try({
            try: () => looseNamesUnder(commonDir, prefix),
            catch: unreadable,
          })
        : Effect.succeed([]),
  )
}

/**
 * Every loose ref name below `<commonDir>/<prefix>`, depth first; a failed
 * `readdir` or `lstat` throws. A regular file is a loose ref, and so is a
 * symbolic link, which is how the files backend stores a symbolic ref
 * under `core.preferSymlinkRefs` (git-config(1)); it is named, never
 * followed, so a dangling one is found as a dangling textual one is
 * (review 3 F3 re-review).
 */
const looseNamesUnder = (
  commonDir: string,
  prefix: string,
): ReadonlyArray<string> =>
  Arr.flatMap(readdirSync(`${commonDir}/${prefix}`), (name) => {
    const ref = `${prefix}${name}`
    const stats = lstatSync(`${commonDir}/${ref}`)
    if (stats.isDirectory()) return looseNamesUnder(commonDir, `${ref}/`)
    return (stats.isFile() || stats.isSymbolicLink()) &&
      !String.endsWith(lockSuffix)(name)
      ? [ref]
      : []
  })

/**
 * Whether any of `paths`, each relative to `commonDir`, is a symbolic
 * link, by `lstat`, which never follows one (review F3A): the keeper
 * deletes no ref whose loose location lies below a directory reached
 * through a link, since git follows it both when it lists and when
 * `update-ref --no-deref` deletes. A path that does not exist is no link;
 * the keeper has already checked that `commonDir` is the ref root git uses
 * (review F4A).
 * Fails with `LooseRefsUnreadable` when a path exists and cannot be read,
 * so the caller can refuse rather than guess.
 */
export const anySymbolicLink = (
  commonDir: string,
  paths: ReadonlyArray<string>,
): Effect.Effect<boolean, LooseRefsUnreadable> =>
  Effect.map(
    Effect.forEach(paths, (relative) => {
      const path = `${commonDir}/${relative}`
      return Effect.try({
        try: () => lstatSync(path).isSymbolicLink(),
        catch: (cause) => cause,
      }).pipe(
        Effect.catch((cause) =>
          isMissing(cause)
            ? Effect.succeed(false)
            : Effect.fail(
                new LooseRefsUnreadable({ path, reason: reasonOf(cause) }),
              ),
        ),
      )
    }),
    Arr.some((linked) => linked),
  )

/**
 * The file in a linked worktree's git directory that names the common git
 * directory (gitrepository-layout(5)).
 */
const commonDirFile = "commondir"

/**
 * The text of the `commondir` file in the worktree's git directory
 * `gitDir`, or none when it is absent, as in a repository's own git
 * directory (review F4A). Git 2.50.1 finds the files backend's refs
 * through this file even when `GIT_COMMON_DIR` is set. Fails with
 * `LooseRefsUnreadable` when the file exists and cannot be read.
 */
export const readCommonDirFile = (
  gitDir: string,
): Effect.Effect<Option.Option<string>, LooseRefsUnreadable> => {
  const path = `${gitDir}/${commonDirFile}`
  return Effect.try({
    try: () => Option.some(readFileSync(path, "utf8")),
    catch: (cause) => cause,
  }).pipe(
    Effect.catch((cause) =>
      isMissing(cause)
        ? Effect.succeed(Option.none())
        : Effect.fail(
            new LooseRefsUnreadable({ path, reason: reasonOf(cause) }),
          ),
    ),
  )
}

/**
 * Whether every one of `paths`, each absolute, is a directory itself, by
 * `lstat`, which never follows a symbolic link (review F5A): a linked
 * worktree's `commondir` text `../..` leads back to the recorded common
 * directory only when its `worktrees` directory and the worktree's git
 * directory are no links, since git resolves each link before the next
 * `..`. A missing path is no directory. Fails with `LooseRefsUnreadable`
 * when a path exists and cannot be read, so the caller can refuse rather
 * than guess.
 */
export const allPlainDirectories = (
  paths: ReadonlyArray<string>,
): Effect.Effect<boolean, LooseRefsUnreadable> =>
  Effect.map(
    Effect.forEach(paths, (path) =>
      Effect.try({
        try: () => lstatSync(path).isDirectory(),
        catch: (cause) => cause,
      }).pipe(
        Effect.catch((cause) =>
          isMissing(cause)
            ? Effect.succeed(false)
            : Effect.fail(
                new LooseRefsUnreadable({ path, reason: reasonOf(cause) }),
              ),
        ),
      ),
    ),
    Arr.every((plain) => plain),
  )

/** Whether a thrown value is the file system's "no such file" error. */
const isMissing = (cause: unknown): boolean =>
  Predicate.hasProperty(cause, "code") && cause.code === missingCode

/** A thrown value's message. */
const reasonOf = (cause: unknown): string =>
  Predicate.hasProperty(cause, "message") && Predicate.isString(cause.message)
    ? cause.message
    : unknownReason

/** The path of `.git/info/exclude` in the common git directory `commonDir`. */
export const excludePath = (commonDir: string): string =>
  `${commonDir}/info/exclude`

/**
 * The SHA-256, lowercase hexadecimal, of `.git/info/exclude` in
 * `commonDir`, or of the empty input when the file is absent (dogfood-8
 * owner ruling 2). Fails with `ExcludeUnreadable` when the file exists
 * and cannot be read.
 */
export const readExcludeDigest = (
  commonDir: string,
): Effect.Effect<string, ExcludeUnreadable> => {
  const path = excludePath(commonDir)
  return Effect.map(
    Effect.mapError(
      stateFiles.readIfPresent(path),
      (failed) => new ExcludeUnreadable({ path, reason: failed.reason }),
    ),
    (bytes) => sha256Hex(Option.getOrElse(bytes, () => new Uint8Array())),
  )
}

/**
 * The platform SHA-256 of `bytes`, as 64 lowercase hexadecimal digits (FIPS
 * 180-4, through `node:crypto`).
 */
const sha256Hex = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex")
