// The reviewer's own home (dogfood-9 owner rulings 4 and 5):
// `<stateDir>/codex-home`, holding `home/`, the reviewer's `HOME`, and
// `codex/`, its `CODEX_HOME`, with the reviewer's own login in
// `codex/auth.json`. Runtime reads what is there without following a
// link, at the path or above it; Features judges the reading. The layout
// and the entries that may not be there are defined here once.
import { Array as Arr, Schema } from "effect"
import { Clients } from "./clients.ts"
import { HomeAbsent, HomeUnreadable } from "./git-home.ts"

/**
 * What `lstat` found at one path of the Codex home, read without
 * following a link at the path or above it: its kind (a symbolic link, a
 * directory or a regular file; a FIFO, socket or device is none of
 * these), its mode bits with the set-user-id, set-group-id and sticky
 * bits kept, so a directory at 01700 is not taken for 0700 (dogfood-9
 * finding F4), its count of hard links, so a login file that another
 * path also names is seen, its owner and tarlatan's own user id.
 */
export class CodexEntryFound extends Schema.TaggedClass<CodexEntryFound>()(
  "CodexEntryFound",
  {
    link: Schema.Boolean,
    directory: Schema.Boolean,
    regular: Schema.Boolean,
    mode: Schema.Int,
    links: Schema.Int,
    ownerUid: Schema.Int,
    userUid: Schema.Int,
  },
) {}
/** One reading of a path in the Codex home; see {@link CodexEntryReading}. */
export type CodexEntryReading = typeof CodexEntryReading.Type

/**
 * The Codex home at `path` may not be used: `codex-home`, `home/` or
 * `codex/` is missing after tarlatan tried to create it, is a symbolic
 * link or not a directory, is not owned by tarlatan's user, has a mode
 * other than exactly 0700, could not be read or was not inspected, or
 * the home holds an entry of {@link codexHomeForbidden} or one that
 * could not be ruled out. `reasons` names
 * each. Nothing at the path was cleared, moved or changed.
 */
export class CodexHomeRefused extends Schema.TaggedError<CodexHomeRefused>()(
  "CodexHomeRefused",
  {
    path: Schema.String,
    reasons: Schema.NonEmptyArray(Schema.String),
  },
) {}

/**
 * The reviewer has no login of its own: `path`, the Codex home's
 * `codex/auth.json`, is missing, is a symbolic link or is not a regular
 * file (dogfood-9 owner ruling 5; finding F3). `command` is the exact
 * line the owner runs once to log the reviewer in, each path in it one
 * shell word; tarlatan never runs it.
 */
export class CodexLoginMissing extends Schema.TaggedError<CodexLoginMissing>()(
  "CodexLoginMissing",
  {
    path: Schema.String,
    command: Schema.String,
  },
) {}

const codexEntryUncheckedClass = Schema.TaggedClass<CodexEntryUnchecked>()
/**
 * The path was not inspected, since a directory above it inside the
 * Codex home is a link, not a directory, or unreadable: `lstat` follows
 * a link above the path, so what it found would belong to the link's
 * target, not to the home (dogfood-9 finding F2).
 */
export class CodexEntryUnchecked extends codexEntryUncheckedClass(
  "CodexEntryUnchecked",
  {},
) {}

/**
 * One reading of a path in the Codex home: nothing there (`HomeAbsent`,
 * also when the directory above it is absent), what `lstat` found, a
 * failure to inspect it (`HomeUnreadable`), or not inspected because a
 * directory above it is not a real one.
 */
export const CodexEntryReading = Schema.Union([
  HomeAbsent,
  CodexEntryFound,
  HomeUnreadable,
  CodexEntryUnchecked,
])

const codexEntryUninspectedClass = Schema.TaggedClass<CodexEntryUninspected>()
/**
 * A forbidden entry whose presence could not be ruled out: `lstat` of
 * `entry`, relative to the Codex home, failed with something other than
 * "no such file", for example because its directory may not be searched
 * (dogfood-9 finding D9-REVIEW-8). `reason` is the failure's message.
 */
export class CodexEntryUninspected extends codexEntryUninspectedClass(
  "CodexEntryUninspected",
  {
    entry: Schema.String,
    reason: Schema.String,
  },
) {}

/**
 * What Runtime read of the Codex home: each of its three directories
 * (`root` is `codex-home` itself), the login file, every entry of
 * {@link codexHomeForbidden} that is there (`planted`), and every one
 * that could not be inspected (`uninspected`), each in that list's
 * order. Nothing under a directory that is not a real one is inspected:
 * its paths read as {@link CodexEntryUnchecked} and none of its
 * forbidden entries is listed in either.
 */
export class CodexHomeReading extends Schema.TaggedClass<CodexHomeReading>()(
  "CodexHomeReading",
  {
    root: CodexEntryReading,
    home: CodexEntryReading,
    codex: CodexEntryReading,
    login: CodexEntryReading,
    planted: Schema.Array(Schema.String),
    uninspected: Schema.Array(CodexEntryUninspected),
  },
) {}

/** The name of the reviewer's `HOME` inside the Codex home. */
export const codexUserHomeName = "home"

/**
 * The name of the reviewer's `CODEX_HOME` inside the Codex home: `codex`, the
 * client's own name.
 */
export const codexConfigHomeName = Clients.Codex

/** The login file's name inside `codex/`, where file storage keeps it. */
export const codexLoginName = "auth.json"

/**
 * The entries directly under `codex/` that may not exist: the global
 * instructions and user skills (dogfood-9 owner ruling 4). `config.toml`
 * left the list with Codex editing (owner, D1 of 2026-12-07): a Codex
 * editing launch writes its named permission profile there, and a review
 * never loads it, since its argv passes `--ignore-user-config`.
 */
export const codexConfigForbidden = [
  "AGENTS.md",
  "AGENTS.override.md",
  "skills",
] as const

/**
 * The entries directly under `home/` that may not exist: anything Codex
 * or the skills catalog would read under `home/.agents` or `home/.codex`
 * (dogfood-9 owner ruling 4).
 */
export const codexUserForbidden = [".agents", ".codex"] as const

// `under` stays above `codexHomeForbidden`, which calls it as the module
// loads.
/**
 * `name` under the directory `directory` of the Codex home, as a reason names
 * it.
 */
const under =
  (directory: string) =>
  (name: string): string =>
    `${directory}/${name}`

/**
 * The forbidden entries, relative to the Codex home, in the order a
 * reading lists them: {@link codexConfigForbidden} under `codex/`, then
 * {@link codexUserForbidden} under `home/`. Any entry at one of these
 * paths, of whatever kind, refuses the home. Codex's own files (its
 * installation id, SQLite stores, `sessions/` and the rest the research
 * note lists) are not among them.
 */
export const codexHomeForbidden: ReadonlyArray<string> = Arr.appendAll(
  Arr.map(codexConfigForbidden, under(codexConfigHomeName)),
  Arr.map(codexUserForbidden, under(codexUserHomeName)),
)
