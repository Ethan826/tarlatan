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
import type { Revision } from "../domain/ids.ts"
import {
  ExcludeUnreadable,
  LooseRefsUnreadable,
} from "../domain/kept-snapshots.ts"
import { stateFiles } from "./state-files.ts"

/**
 * The committer and author identity of every kept commit, fixed in the
 * arguments (dogfood-8 review B1): production git reads no global config,
 * and a target's own config may set none, or set `user.useConfigOnly`.
 */
const keptIdentity = [
  "-c",
  "user.name=tarlatan",
  "-c",
  "user.email=tarlatan@invalid",
] as const

/** The hexadecimal digits of a SHA-1 object id. */
const sha1HexDigits = 40

/**
 * The all-zero object id of a SHA-1 repository. As `update-ref`'s old
 * value it requires the ref to be absent, so no ref is written twice
 * (design claim C7). Snapshots refuse a repository that is not SHA-1.
 */
export const zeroOid = "0".repeat(sha1HexDigits)

/**
 * The format of `for-each-ref`'s listing: the ref's name and its object
 * id, NUL-separated, one ref per line. A ref name cannot hold a NUL or a
 * newline (`git check-ref-format`). No field needs the object: git 2.50
 * fails the whole listing, exit 128, on a field such as `%(tree)` when one
 * ref's object is missing, and lists that ref by name and id otherwise
 * (dogfood-8a3 ruling 1).
 */
const listingFormat = "--format=%(refname)%00%(objectname)"

/** The git commands that keep a tree on a ref, list kept refs and delete them. */
export const keptRefArgs = {
  /**
   * Makes a commit of `tree` whose parent is `base`, with `message`, under
   * the fixed identity, and prints its id. Writes one commit object and
   * moves no ref.
   */
  commitTree: (
    tree: Revision,
    base: Revision,
    message: string,
  ): ReadonlyArray<string> => [
    ...keptIdentity,
    "commit-tree",
    tree,
    "-p",
    base,
    "-m",
    message,
  ],
  /**
   * Whether `ref` is a symbolic ref, dangling or not: exit 0 printing its
   * target when it is, 1 when it is not (absent, or a plain ref). The
   * keeper refuses a symbolic ref before {@link keptRefArgs.createRef}:
   * with `--no-deref`, git checks the zero old value against what the
   * symbolic ref resolves to, and one that resolves to nothing passes and
   * is overwritten, though the named ref was not absent (review F2).
   */
  symbolicTarget: (ref: string): ReadonlyArray<string> => [
    "symbolic-ref",
    "--quiet",
    ref,
  ],
  /**
   * Points the new ref `ref` at `commit`; fails when `ref` already exists.
   * `--no-deref` keeps the write on `ref` itself (git-update-ref(1)):
   * without it, git would follow a symbolic ref and create or move the ref
   * it names, outside `refs/tarlatan/` (dogfood-8 review F2); with it, a
   * symbolic ref to an existing ref fails the zero check. The fixed
   * identity is there for a reflog entry, which a target's
   * `core.logAllRefUpdates=always` would ask for.
   */
  createRef: (ref: string, commit: Revision): ReadonlyArray<string> => [
    ...keptIdentity,
    "update-ref",
    "--no-deref",
    ref,
    commit,
    zeroOid,
  ],
  /**
   * Deletes `ref` itself when it still points at `oid`, under the fixed
   * identity as {@link keptRefArgs.createRef}. `--no-deref` deletes a
   * symbolic ref and not the ref it names: `for-each-ref` lists a symbolic
   * ref with the object it resolves to, which would otherwise pass the
   * old-value check and delete, say, the supervisor branch (review F2).
   * A ref git listed whose object is missing is deleted this way too, with
   * the id it was listed with: git compares the id the ref holds and never
   * reads the object (dogfood-8a4 F1).
   */
  deleteRef: (ref: string, oid: Revision): ReadonlyArray<string> => [
    ...keptIdentity,
    "update-ref",
    "--no-deref",
    "-d",
    ref,
    oid,
  ],
  /**
   * Deletes `ref` itself with no old value: an unresolved ref git listed
   * no id for, such as a dangling symbolic ref (review 2 F2), or a
   * symbolic ref, which may be dangling by its turn, when a ref it names was deleted first, and git
   * refuses any old value for a dangling symbolic ref (review 3 F3
   * re-review). `--no-deref` removes the symbolic ref and never creates or
   * touches the ref it names. Only one writer holds tarlatan's lock (owner
   * ruling R3), so no old value is needed to keep another's write.
   */
  deleteItself: (ref: string): ReadonlyArray<string> => [
    ...keptIdentity,
    "update-ref",
    "--no-deref",
    "-d",
    ref,
  ],
  /**
   * Lists every ref under `prefix`: its name and its object id,
   * NUL-separated, one per line; the object may be missing (dogfood-8a3
   * ruling 1), which {@link keptRefArgs.objectExists} tells.
   */
  listRefs: (prefix: string): ReadonlyArray<string> => [
    "for-each-ref",
    listingFormat,
    prefix,
  ],
  /**
   * Whether the object `object`, a full object id, exists in the
   * repository (git-cat-file(1), `-e`): exit 0 when it does, 1 when it is
   * missing. Asked of each ref the listing names, so a ref whose object is
   * missing is unresolved and the listing goes on (dogfood-8a3 ruling 1).
   */
  objectExists: (object: Revision): ReadonlyArray<string> => [
    "cat-file",
    "-e",
    object,
  ],
  /**
   * The ref storage format git actually uses for the repository, such as
   * `files` or `reftable`, on one line (git-rev-parse(1),
   * `--show-ref-format`; review 3 F3). Git itself answers, so a value
   * that merged config would show differently, such as
   * `extensions.refStorage` set in a worktree's `config.worktree`, which
   * git ignores when it picks the backend, cannot mislead the listing.
   */
  refFormat: ["rev-parse", "--show-ref-format"],
  /**
   * `extensions.refStorage` from the repository's own config file in
   * `commonDir`, never merged config (git-config(1), `--file`): exit 0 with
   * the value when it is set, 1 when it is not, which means the files
   * backend. Read only when git does not answer
   * {@link keptRefArgs.refFormat}, as git 2.43 does not, echoing the
   * argument instead (review F3C). The repository's own config is where
   * git picks the backend; a worktree's `config.worktree` cannot change it.
   */
  configuredRefStorage: (commonDir: string): ReadonlyArray<string> => [
    "config",
    "--file",
    `${commonDir}/config`,
    "--get",
    "extensions.refStorage",
  ],
  /**
   * Whether the exact ref `ref` resolves to an object (git-show-ref(1),
   * `--verify --quiet`): exit 0 when it does, 1 when it does not. `--verify`
   * requires the exact ref path and never expands it the way `rev-parse`
   * does, which can fall through from a dangling symbolic ref to a branch
   * whose name is the whole ref path (review F4B). A symbolic ref stored as
   * a symbolic link whose target is relative to the git directory is
   * skipped by `for-each-ref` and still resolves here (review F3B).
   */
  refExists: (ref: string): ReadonlyArray<string> => [
    "show-ref",
    "--verify",
    "--quiet",
    ref,
  ],
  /**
   * The object the exact ref `ref` resolves to, its full id on one line
   * (git-show-ref(1), `--verify --hash`), read after
   * {@link keptRefArgs.refExists} says it resolves (review F4B).
   */
  refObject: (ref: string): ReadonlyArray<string> => [
    "show-ref",
    "--verify",
    "--hash",
    ref,
  ],
  /**
   * Whether the exact ref `ref` exists as stored, whatever it points at
   * (git-show-ref(1), `--exists`, git 2.43 and later): exit 0 when it
   * does, 2 when it is missing, 1 on any other error. Asked only when
   * {@link keptRefArgs.refExists} fails otherwise than "does not
   * resolve", as it does with exit 128 for a ref whose object is missing:
   * a ref that exists then is unresolved, and the listing goes on (review
   * F5B).
   */
  refStored: (ref: string): ReadonlyArray<string> => [
    "show-ref",
    "--exists",
    ref,
  ],
  /**
   * The commit `object`, a full object id, peels to (git-rev-parse(1),
   * `--verify --quiet`): exit 0 printing it, 1 when it peels to no commit,
   * through any annotated tags (review F5C). A full id names that object,
   * never a ref (review F3B, F4B).
   */
  resolveCommit: (object: Revision): ReadonlyArray<string> => [
    "rev-parse",
    "--verify",
    "--quiet",
    `${object}^{commit}`,
  ],
  /**
   * The tree id the commit `commit`, a full object id of a commit that
   * exists, records, alone on one line (git-log(1), `--format=%T`). Git
   * reads it from the commit without the tree object, so a commit whose
   * tree object is missing still gives its tree's id (dogfood-8a4 F2), where
   * `rev-parse <commit>^{tree}` needs the tree object. Only the id is
   * printed, never the commit's header or message, so a commit stored in a
   * legacy encoding such as ISO-8859-1 gives plain ASCII (dogfood-8a4
   * re-review 2 F1). `--no-walk` reads that one commit and never its
   * parents, so a readable commit whose parent object is missing still
   * gives its tree's id (dogfood-8a5 F1). `--encoding=UTF-8` overrides the
   * repository's `i18n.logOutputEncoding`, under which a setting such as
   * UTF-16LE would print the hex digits with NUL bytes (dogfood-8a5 F2).
   * `--no-show-signature` keeps a signature check out of the output, and
   * `--` keeps the id from being read as a path.
   */
  recordedTree: (commit: Revision): ReadonlyArray<string> => [
    "log",
    "-1",
    "--no-walk",
    "--no-show-signature",
    "--encoding=UTF-8",
    "--format=%T",
    commit,
    "--",
  ],
  /**
   * The common git directory git reports for the worktree, as an absolute
   * path on one line (git-rev-parse(1), `--git-common-dir`). The keeper
   * deletes no ref unless it is the recorded common directory as written,
   * with no `.` or `..` segment (review F4A, F5A).
   */
  commonDir: ["rev-parse", "--path-format=absolute", "--git-common-dir"],
  /**
   * Whether `name` is a valid ref name (git-check-ref-format(1)): exit 0
   * when it is, 1 when it is not. A loose file whose name git rejects is
   * no ref, and git's own listing ignores it too (review 3 F4).
   */
  checkRefName: (name: string): ReadonlyArray<string> => [
    "check-ref-format",
    name,
  ],
} as const

/** The git commands of the restore, in the order Program runs them. */
export const restoreArgs = {
  /**
   * The ignored untracked files, each listed by itself (no `--directory`),
   * NUL-terminated, judged against the worktree's own index.
   */
  ignoredFiles: [
    "ls-files",
    "--others",
    "--ignored",
    "--exclude-standard",
    "-z",
  ],
  /** Every entry of `tree`, trees included, NUL-terminated, whatever the directory. */
  listAll: (tree: Revision): ReadonlyArray<string> => [
    "ls-tree",
    "--full-tree",
    "-r",
    "-t",
    "-z",
    tree,
  ],
  /**
   * Whether the repository's config sets `core.excludesFile`: exit 0 when
   * it does, 1 when it does not. The pinned runner reads no system or
   * global config, so only the repository's and the worktree's count.
   */
  excludesFile: ["config", "--get", "core.excludesFile"],
  /**
   * The worktree's `core.ignorecase`, canonicalized to `true` or `false`:
   * exit 0 with the value when it is set, 1 when it is not (git then
   * compares paths exactly). From the repository's and the worktree's
   * config only, as {@link restoreArgs.excludesFile}.
   */
  ignoreCase: ["config", "--type=bool", "--get", "core.ignorecase"],
  /** Writes `tree` to the worktree and the index; tracked files not in it are removed. */
  readTreeReset: (tree: Revision): ReadonlyArray<string> => [
    "read-tree",
    "--reset",
    "-u",
    tree,
  ],
  /** Removes untracked files and directories that are not ignored. */
  clean: ["clean", "-fd"],
  /** Resets the index to HEAD, leaving the worktree as it is. */
  readTreeHead: ["read-tree", "HEAD"],
} as const

/** The suffix of a lock file git writes beside a ref; never a ref itself (`git check-ref-format`). */
const lockSuffix = ".lock"

/** The error code of a path that does not exist. */
const missingCode = "ENOENT"

/** The reason recorded when a thrown value carries no message. */
const unknownReason = "unknown error"

/**
 * The names of the loose refs under `prefix` (`refs/tarlatan/`, or a
 * session's prefix, each with its trailing slash): every regular file
 * below `<commonDir>/<prefix>`, a lock file left out, named as a ref.
 * `for-each-ref` can silently omit a dangling symbolic ref, which
 * resolves to no id (review 2 F2); its file is still here, since git
 * packs no symbolic ref. A direct ref whose object is missing has an id,
 * and git can still list it by name and that id (dogfood-8a3 ruling 1). None when the directory is absent, as
 * in a repository that never kept a tree. The listing reads loose files
 * only on the files backend; a repository that keeps its refs in another
 * storage, such as a reftable, has none (review 3 F3). Every regular
 * file's name is returned, whatever it is; the caller leaves out a name
 * that is not a valid ref name (review 3 F4). Fails with `LooseRefsUnreadable` when a
 * directory or entry below it cannot be read. Reads names and kinds only,
 * opening no file.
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

/** The file in a linked worktree's git directory that names the common git directory (gitrepository-layout(5)). */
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

/** The platform SHA-256 of `bytes`, as 64 lowercase hexadecimal digits (FIPS 180-4, through `node:crypto`). */
const sha256Hex = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex")
