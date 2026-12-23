// The Runtime pieces of snapshots kept by ref and of the restore (v0.2.0
// design, "What is kept", "The restore"; dogfood-8 owner rulings 5 and
// 7): the git commands Program runs through the pinned runner of
// `git.ts`, the digest of `.git/info/exclude`, and the names of the loose
// refs under `refs/tarlatan/`, which find a ref git cannot resolve and
// `for-each-ref` skips (review 2 F2), with the reads of the ref format git
// uses and of a ref name's validity (review 3 F3 and F4). Runtime builds the
// arguments; Format decodes what they print; Program decides. The digest
// lives in snapshot-exclude.ts (dogfood-49b1) and is re-exported here.
import {
  Array as Arr,
  Boolean,
  Effect,
  Option,
  Predicate,
  String,
} from "effect"
import { lstatSync, readdirSync, readFileSync } from "node:fs"
import { LooseRefsUnreadable } from "../domain/kept-ref-errors.ts"
import { reasonOf } from "./thrown-reason.ts"
export { excludePath, readExcludeDigest } from "./snapshot-exclude.ts"

/**
 * The suffix of a lock file git writes beside a ref; never a ref itself (`git
 * check-ref-format`).
 */
const lockSuffix = ".lock"

/** The error code of a path that does not exist. */
const missingCode = "ENOENT"

/**
 * The file in a linked worktree's git directory that names the common git
 * directory (gitrepository-layout(5)).
 */
const commonDirFile = "commondir"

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
            try: () =>
              looseNamesUnder(readdirSync, lstatSync)(commonDir, prefix),
            catch: unreadable,
          })
        : Effect.succeed(Arr.empty()),
  )
}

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

/**
 * Every loose ref name below `<commonDir>/<prefix>`, depth first; a failed
 * `readdir` or `lstat` throws. A regular file is a loose ref, and so is a
 * symbolic link, which is how the files backend stores a symbolic ref
 * under `core.preferSymlinkRefs` (git-config(1)); it is named, never
 * followed, so a dangling one is found as a dangling textual one is
 * (review 3 F3 re-review).
 */
export const looseNamesUnder =
  (read: ReadNames, stat: ReadKind) =>
  (commonDir: string, prefix: string): ReadonlyArray<string> =>
    Arr.getSomes(
      Arr.unfold(
        pendingUnder(commonDir, prefix, read, Option.none()),
        looseStep(commonDir, read, stat),
      ),
    )

/** Reads one directory's entry names in listing order. */
export type ReadNames = (path: string) => ReadonlyArray<string>
/** Reads the kind of one entry, without following a link. */
export type ReadKind = (
  path: string,
) => Pick<
  ReturnType<typeof lstatSync>,
  "isDirectory" | "isFile" | "isSymbolicLink"
>
type Pending = Option.Option<{
  readonly name: string
  readonly ref: string
  readonly rest: Pending
}>

/** Prepends a directory's children in listing order, sharing the old tail. */
const pendingUnder = (
  commonDir: string,
  prefix: string,
  read: ReadNames,
  rest: Pending,
): Pending =>
  Arr.reduceRight(read(`${commonDir}/${prefix}`), rest, pendingName(prefix))

/** Adds a child before the remaining entries. */
const pendingName =
  (prefix: string) =>
  (rest: Pending, name: string): Pending =>
    Option.some({ name, ref: `${prefix}${name}`, rest })

/** Visits one entry, prepending a directory's children before its siblings. */
const looseStep =
  (commonDir: string, read: ReadNames, stat: ReadKind) =>
  (
    current: Pending,
  ): Option.Option<readonly [Option.Option<string>, Pending]> =>
    Option.map(current, ({ name, ref, rest }) => {
      const stats = stat(`${commonDir}/${ref}`)
      return Boolean.match(stats.isDirectory(), {
        onTrue: () =>
          [
            Option.none(),
            pendingUnder(commonDir, `${ref}/`, read, rest),
          ] as const,
        onFalse: () =>
          [
            Option.liftPredicate(
              ref,
              () =>
                (stats.isFile() || stats.isSymbolicLink()) &&
                !String.endsWith(lockSuffix)(name),
            ),
            rest,
          ] as const,
      })
    })

/** Whether a thrown value is the file system's "no such file" error. */
const isMissing = (cause: unknown): boolean =>
  Predicate.hasProperty(cause, "code") && cause.code === missingCode
