// The Codex reviewer's permission profile (dogfood-33 ruling 1; probe P2,
// research/live/reviewer-tmpdir-probe-2026-12-09.md): an inline profile
// passed with `-c` beside `--ignore-user-config`, so the shared
// `config.toml` a Codex editing launch writes is never read or written by
// a review. It selects the profile `tl-review` with `default_permissions`,
// makes `:root` readable, denies the Codex home, which holds the login,
// grants `write` on the launch's temporary directory only, and turns the
// network off. Domain's `codexReviewArgv` takes the rendered arguments;
// Domain imports nothing from here.
//
// The paths are checked as the editing profile checks its own: plain
// absolute paths, and the temporary directory neither inside nor holding
// the worktree, either git directory or the Codex home, ignoring letter
// case and, for existing paths and their parents, by device and inode
// (`liesInByTextOrIdentity`), so a link alias or a firmlink cannot slip
// past. A sibling that only shares a prefix is allowed.
import { Array as Arr, Option, Result } from "effect"
import {
  type IdentityLookup,
  isPlainAbsolutePath,
  liesInByTextOrIdentity,
} from "../domain/path-containment.ts"
import type { RecordedGitIdentity } from "../domain/session.ts"
import { ProfilePathUnsafe, unsafePathOf } from "./claude-settings.ts"

/** What the review's profile is rendered and checked from. */
export interface ReviewPermissionsInput {
  /** The session's recorded worktree, its git directory and common dir. */
  readonly identity: RecordedGitIdentity
  /** `<stateDir>/codex-home/codex`, Codex's home, denied to commands. */
  readonly codexHome: string
  /** The launch's temporary directory, or the stand-in checked for it. */
  readonly tmpDir: string
  /** The identity of an existing path, read with lstat (owner's ruling R2). */
  readonly identityOf: IdentityLookup
}

/** The profile's name, which `default_permissions` selects. */
export const reviewProfileName = "tl-review"

/**
 * The review profile's `-c` arguments for `input`, in the order probe P2
 * ran them: `-c default_permissions="tl-review"`, `-c
 * permissions.tl-review.filesystem={":root"="read","<codex
 * home>"="deny","<tmp>"="write"}` and `-c
 * permissions.tl-review.network.enabled=false`, each value one argument
 * with its TOML quotes. Fails with {@link ProfilePathUnsafe} naming the
 * first of: the worktree, its git directory or the common dir that
 * `unsafePathOf` refuses; the Codex home or the temporary directory when
 * not a plain absolute path; the temporary directory when it lies in or
 * holds any of the four protected paths, by text ignoring letter case or
 * by identity. Nothing is rendered before every check passes.
 */
export const codexReviewPermissions = (
  input: ReviewPermissionsInput,
): Result.Result<ReadonlyArray<string>, ProfilePathUnsafe> =>
  Option.match(refusedPath(input), {
    onNone: () => Result.succeed(permissionArguments(input)),
    onSome: (path) => Result.fail(new ProfilePathUnsafe({ path })),
  })

/** The first path the profile will not bind; see above. */
const refusedPath = (input: ReviewPermissionsInput): Option.Option<string> =>
  Option.orElse(
    Option.orElse(unsafePathOf(input.identity), () =>
      Arr.findFirst([input.codexHome, input.tmpDir], isUnplainAbsolute),
    ),
    () => overlappingTmpDir(input),
  )

/**
 * The temporary directory when it lies in or holds the worktree, a git
 * directory or the Codex home, in either direction, by text ignoring
 * letter case or by identity.
 */
const overlappingTmpDir = (
  input: ReviewPermissionsInput,
): Option.Option<string> =>
  Option.filter(Option.some(input.tmpDir), () =>
    Arr.some(protectedOf(input), overlapsWith(input)),
  )

/** The four paths the temporary directory must stay apart from. */
const protectedOf = ({
  identity,
  codexHome,
}: ReviewPermissionsInput): ReadonlyArray<string> => [
  identity.path,
  identity.gitDir,
  identity.commonDir,
  codexHome,
]

/** Whether `area` holds the temporary directory or lies in it. */
const overlapsWith =
  (input: ReviewPermissionsInput) =>
  (area: string): boolean => {
    const liesIn = liesInByTextOrIdentity(input.identityOf)
    return liesIn(input.tmpDir, area) || liesIn(area, input.tmpDir)
  }

/** The three `-c` pairs, the paths already checked. */
const permissionArguments = (
  input: ReviewPermissionsInput,
): ReadonlyArray<string> => [
  "-c",
  `default_permissions=${quoted(reviewProfileName)}`,
  "-c",
  `permissions.${reviewProfileName}.filesystem={${filesystemEntries(input)}}`,
  "-c",
  `permissions.${reviewProfileName}.network.enabled=false`,
]

/** The filesystem table's entries, as probe P2 wrote them. */
const filesystemEntries = (input: ReviewPermissionsInput): string =>
  Arr.join(
    [
      entry(":root", "read"),
      entry(input.codexHome, "deny"),
      entry(input.tmpDir, "write"),
    ],
    ",",
  )

/** One inline-table entry: a quoted key and a quoted access. */
const entry = (key: string, access: string): string =>
  `${quoted(key)}=${quoted(access)}`

/**
 * A TOML basic string. Every key and value here is a plain path or a fixed
 * word, checked before rendering, so none holds a quote or a backslash.
 */
const quoted = (text: string): string => `"${text}"`

/** Whether `path` is not a plain absolute path. */
const isUnplainAbsolute = (path: string): boolean => !isPlainAbsolutePath(path)
