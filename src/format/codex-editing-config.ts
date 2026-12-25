// The `config.toml` of Codex's editing profile (Codex editing design,
// "The named profile" and "Delivering the profile"; owner, D1 and D6 of
// 2026-12-07): the named permission profile `tl`, selected by
// `default_permissions`, that tarlatan writes into its Codex home before
// a Codex editing launch. Probe E2 ran these bytes' shape (`run2.sh`):
// `:root` readable, the Codex home denied, the launch's temporary
// directory writable and named as `TMPDIR`, `TMP` and `TEMP` for commands
// (E2 ran `TMPDIR` alone; the other two follow the coordinator's ruling of
// 2026-12-07), and zsh's here-document prefix `TMPPREFIX` set to
// `<tmpDir>/zsh` (dogfood-52 ruling 1), the worktree writable but for
// the nine protected names at its top level, present or not, and every
// nested protected path the start tree holds, each read-only by its exact
// path; no network. The git directories need no entry: Codex keeps the
// `.git` pointer and the gitdir read-only, and the common dir lies
// outside every writable entry (probe p2).
//
// A nested protected path that is not plain is refused rather than
// written, because Codex would read a glob character as a glob, and a glob
// takes only `deny` (pre-work section 8). Same inputs, same bytes: the
// nested paths are sorted by code unit without repeats.
import { Array as Arr, Option, Order, Result, String } from "effect"
import {
  isPlainAbsolutePath,
  liesInIgnoringCase,
} from "../domain/path-containment.ts"
import {
  endsInProtectedName,
  protectedNames,
} from "../domain/protected-names.ts"
import { zshPrefixName, zshPrefixVariable } from "../domain/review-temporary.ts"
import type { RecordedGitIdentity } from "../domain/session.ts"
import { ProfilePathUnsafe, unsafePathOf } from "./claude-settings.ts"

/** What the profile is rendered from. */
export interface CodexEditingConfigInput {
  /** The session's recorded worktree, its git directory and common dir. */
  readonly identity: RecordedGitIdentity
  /** `<stateDir>/codex-home/codex`, Codex's home, denied to commands. */
  readonly codexHome: string
  /** The launch's fresh temporary directory, the one writable path outside. */
  readonly tmpDir: string
  /**
   * Every path of the step's start tree, relative to the worktree,
   * directories included (`git ls-tree -r -t`), so a nested `.claude`
   * directory is found by its own path.
   */
  readonly startTree: ReadonlyArray<string>
}

/** A relative path of plain components, none of them `.` or `..`. */
const plainRelativePath =
  /^(?!\.\.?(?:\/|$))[A-Za-z0-9._+-]+(?:\/(?!\.\.?(?:\/|$))[A-Za-z0-9._+-]+)*$/

/**
 * The variables a command reads its temporary directory from, each set to
 * the launch's own (D6; coordinator ruling of 2026-12-07).
 */
export const temporaryVariables = ["TMPDIR", "TMP", "TEMP"] as const

/**
 * zsh's here-document prefix in the launch's temporary directory `tmpDir`:
 * `<tmpDir>/zsh`, since zsh ignores `TMPDIR` and its default, `/tmp/zsh`,
 * is denied (dogfood-52 ruling 1).
 */
export const zshPrefixOf = (tmpDir: string): string =>
  `${tmpDir}/${zshPrefixName}`

/** The profile's name, which `default_permissions` selects. */
const profileName = "tl"

/**
 * The `config.toml` text for `input`, with a final newline. Fails with
 * {@link ProfilePathUnsafe} naming the first of: the worktree, its git
 * directory or the common dir that `unsafePathOf` refuses; the Codex home
 * or the temporary directory when not a plain absolute path; the
 * temporary directory when it holds or lies in the worktree, either git
 * directory or the Codex home, ignoring letter case (a `write` grant there
 * would open a denied or git directory); a nested protected path that is
 * not a plain relative path. Nothing is rendered before every check passes.
 */
export const codexEditingConfig = (
  input: CodexEditingConfigInput,
): Result.Result<string, ProfilePathUnsafe> =>
  Option.match(refusedPath(input), {
    onNone: () => Result.succeed(configText(input, nestedOf(input.startTree))),
    onSome: (path) => Result.fail(new ProfilePathUnsafe({ path })),
  })

/** The first path the profile will not bind; see {@link codexEditingConfig}. */
const refusedPath = (input: CodexEditingConfigInput): Option.Option<string> =>
  Option.orElse(
    Option.orElse(unsafePathOf(input.identity), () =>
      Arr.findFirst([input.codexHome, input.tmpDir], isUnplainAbsolute),
    ),
    () =>
      Option.orElse(overlappingTmpDir(input), () =>
        Arr.findFirst(nestedOf(input.startTree), isUnplainRelative),
      ),
  )

/**
 * The temporary directory when it holds or lies in the worktree, a git
 * directory or the Codex home, ignoring letter case (owner's ruling R1).
 */
const overlappingTmpDir = ({
  identity,
  codexHome,
  tmpDir,
}: CodexEditingConfigInput): Option.Option<string> =>
  Arr.some(
    [identity.path, identity.gitDir, identity.commonDir, codexHome],
    overlapsWith(tmpDir),
  )
    ? Option.some(tmpDir)
    : Option.none()

/**
 * The start tree's nested protected paths: each whose last component is a
 * protected name, ignoring letter case, other than a top-level name the
 * profile already lists, sorted by code unit without repeats.
 */
const nestedOf = (startTree: ReadonlyArray<string>): ReadonlyArray<string> =>
  Arr.dedupe(Arr.sort(Arr.filter(startTree, isNestedProtected), Order.String))

/** The profile's text, its tables in the order probe E2 ran them. */
const configText = (
  input: CodexEditingConfigInput,
  nested: ReadonlyArray<string>,
): string =>
  Arr.join(
    [
      `default_permissions = ${quoted(profileName)}`,
      String.empty,
      "[shell_environment_policy.set]",
      ...Arr.map(
        temporaryVariables,
        (name) => `${name} = ${quoted(input.tmpDir)}`,
      ),
      `${zshPrefixVariable} = ${quoted(zshPrefixOf(input.tmpDir))}`,
      String.empty,
      `[permissions.${profileName}.filesystem]`,
      entry(":root", "read"),
      entry(input.codexHome, "deny"),
      entry(input.tmpDir, "write"),
      String.empty,
      `[permissions.${profileName}.filesystem.${quoted(":workspace_roots")}]`,
      entry(".", "write"),
      ...Arr.map([...protectedNames, ...nested], readOnly),
      String.empty,
      `[permissions.${profileName}.network]`,
      "enabled = false",
      String.empty,
    ],
    "\n",
  )

/** One table entry: a quoted key and a quoted access. */
const entry = (key: string, access: string): string =>
  `${quoted(key)} = ${quoted(access)}`

/** A read-only entry for `path`. */
const readOnly = (path: string): string => entry(path, "read")

/**
 * A TOML basic string. Every key and value here is a plain path or a fixed
 * word, checked before rendering, so none holds a quote or a backslash.
 */
const quoted = (text: string): string => `"${text}"`

/** Whether `area` holds `path` or lies in it, ignoring letter case. */
const overlapsWith =
  (path: string) =>
  (area: string): boolean =>
    liesInIgnoringCase(path, area) || liesInIgnoringCase(area, path)

/**
 * Whether `path` ends in a protected name and is not exactly one of the
 * top-level names the profile always lists.
 */
const isNestedProtected = (path: string): boolean =>
  endsInProtectedName(path) && !isTopLevelName(path)

/** Whether `path` is exactly one of the top-level protected names. */
const isTopLevelName = (path: string): boolean =>
  Arr.some(protectedNames, (name) => name === path)

/** Whether `path` is not a plain absolute path. */
const isUnplainAbsolute = (path: string): boolean => !isPlainAbsolutePath(path)

/** Whether `path` is not a plain relative path. */
const isUnplainRelative = (path: string): boolean =>
  !plainRelativePath.test(path)
