// The git commands that read kept refs: which ref storage the repository
// uses, one exact ref looked up, whether an object or a stored ref exists
// and the tree a commit records. kept-ref-args.ts joins them with the
// writes into `keptRefArgs`.
import type { Revision } from "../domain/ids.ts"

/** The commands that tell which ref storage the repository uses. */
export const refStorageArgs = {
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
   * {@link runtime/kept-ref-args!keptRefArgs.refFormat}, as git 2.43 does not,
   * echoing the argument instead (review F3C). The repository's own config is
   * where git picks the backend; a worktree's `config.worktree` cannot change
   * it.
   */
  configuredRefStorage: (commonDir: string): ReadonlyArray<string> => [
    "config",
    "--file",
    `${commonDir}/config`,
    "--get",
    "extensions.refStorage",
  ],
} as const

/** The commands that look one exact ref up. */
export const refLookupArgs = {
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
   * {@link runtime/kept-ref-args!keptRefArgs.refExists} says it resolves
   * (review F4B).
   */
  refObject: (ref: string): ReadonlyArray<string> => [
    "show-ref",
    "--verify",
    "--hash",
    ref,
  ],
} as const

/** The commands that ask whether an object or a stored ref exists. */
export const existenceArgs = {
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
   * Whether the exact ref `ref` exists as stored, whatever it points at
   * (git-show-ref(1), `--exists`, git 2.43 and later): exit 0 when it
   * does, 2 when it is missing, 1 on any other error. Asked only when
   * {@link runtime/kept-ref-args!keptRefArgs.refExists} fails otherwise than
   * "does not resolve", as it does with exit 128 for a ref whose object is
   * missing: a ref that exists then is unresolved, and the listing goes on
   * (review F5B).
   */
  refStored: (ref: string): ReadonlyArray<string> => [
    "show-ref",
    "--exists",
    ref,
  ],
} as const

/** The command that reads the tree a commit records. */
export const treeArgs = {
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
} as const
