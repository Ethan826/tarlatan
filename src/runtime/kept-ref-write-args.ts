// The git commands that make and move kept refs: the commit of a kept
// tree, the probes that guard a ref's creation, the creation itself and
// the deletes, under the fixed identity. kept-ref-args.ts joins them with
// the reads into `keptRefArgs`.
import type { Revision } from "../domain/ids.ts"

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

/** The command that makes a commit. */
export const commitArgs = {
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
} as const

/** The probe that guards a ref's creation. */
export const guardArgs = {
  /**
   * Whether `ref` is a symbolic ref, dangling or not: exit 0 printing its
   * target when it is, 1 when it is not (absent, or a plain ref). The
   * keeper refuses a symbolic ref before {@link
   * runtime/kept-ref-args!keptRefArgs.createRef}: with `--no-deref`, git checks
   * the zero old value against what the symbolic ref resolves to, and one that
   * resolves to nothing passes and is overwritten, though the named ref was not
   * absent (review F2).
   */
  symbolicTarget: (ref: string): ReadonlyArray<string> => [
    "symbolic-ref",
    "--quiet",
    ref,
  ],
} as const

/** The commands that peel an object and name the common directory. */
export const peelArgs = {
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
   * The common git directory git reports for the worktree, as an absolute
   * path on one line (git-rev-parse(1), `--git-common-dir`). The keeper
   * deletes no ref unless it is the recorded common directory as written,
   * with no `.` or `..` segment (review F4A, F5A).
   */
  commonDir: ["rev-parse", "--path-format=absolute", "--git-common-dir"],
} as const

/** The commands that create a ref and check a ref name. */
export const createArgs = {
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
   * Whether `name` is a valid ref name (git-check-ref-format(1)): exit 0
   * when it is, 1 when it is not. A loose file whose name git rejects is
   * no ref, and git's own listing ignores it too (review 3 F4).
   */
  checkRefName: (name: string): ReadonlyArray<string> => [
    "check-ref-format",
    name,
  ],
} as const

/** The command that deletes a ref at the id it was listed with. */
export const deleteArgs = {
  /**
   * Deletes `ref` itself when it still points at `oid`, under the fixed
   * identity as {@link runtime/kept-ref-args!keptRefArgs.createRef}.
   * `--no-deref` deletes a symbolic ref and not the ref it names:
   * `for-each-ref` lists a symbolic ref with the object it resolves to, which
   * would otherwise pass the old-value check and delete, say, the supervisor
   * branch (review F2). A ref git listed whose object is missing is deleted
   * this way too, with the id it was listed with: git compares the id the ref
   * holds and never reads the object (dogfood-8a4 F1).
   */
  deleteRef: (ref: string, oid: Revision): ReadonlyArray<string> => [
    ...keptIdentity,
    "update-ref",
    "--no-deref",
    "-d",
    ref,
    oid,
  ],
} as const

/** The commands that list refs and delete an unresolved one. */
export const unresolvedArgs = {
  /**
   * Lists every ref under `prefix`: its name and its object id,
   * NUL-separated, one per line; the object may be missing (dogfood-8a3
   * ruling 1), which {@link runtime/kept-ref-args!keptRefArgs.objectExists}
   * tells.
   */
  listRefs: (prefix: string): ReadonlyArray<string> => [
    "for-each-ref",
    listingFormat,
    prefix,
  ],
  /**
   * Deletes `ref` itself with no old value: an unresolved ref git listed no id
   * for, such as a dangling symbolic ref (review 2 F2), or a symbolic ref,
   * which may be dangling by its turn, when a ref it names was deleted first,
   * and git refuses any old value for a dangling symbolic ref (review 3 F3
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
} as const
