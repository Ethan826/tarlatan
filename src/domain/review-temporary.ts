// The Codex reviewer's temporary directory (dogfood-33 rulings 3 and 4):
// the variables that point into it, and the names the configuration's
// `reviewerCacheVariables` may not take. A review launch makes the
// directory fresh after admission; every temporary file, zsh
// here-document and cache a check writes goes there, the one writable
// path the review's profile grants. A Codex editing launch takes the zsh
// prefix from here too (dogfood-52 ruling 1), as `<tmp>/zsh` in its own
// temporary directory; its other variables are codex-editing-config.ts's.

/**
 * The variables a command reads its temporary directory from, each set to
 * the launch's temporary directory itself (ruling 3).
 */
export const reviewTemporaryVariables = ["TMPDIR", "TMP", "TEMP"] as const

/**
 * zsh's prefix for here-document files, `/tmp/zsh` by default, which is
 * not `$TMPDIR` (probe P2): set to `<tmp>/zsh` (ruling 3).
 */
export const zshPrefixVariable = "TMPPREFIX"

/** The XDG cache directory, set to `<tmp>/cache` (ruling 3). */
export const cacheHomeVariable = "XDG_CACHE_HOME"

/** The subdirectory of the temporary directory zsh's prefix names. */
export const zshPrefixName = "zsh"

/** The subdirectory of the temporary directory the caches go under. */
export const cacheDirectoryName = "cache"

/**
 * The reviewer's home variable, set to `<tmp>/home` (owner ruling R2):
 * the Codex home's `home/` is read-only under the review's profile, and
 * a tool such as Vitest 5.1 writes under `$HOME`.
 */
export const homeVariable = "HOME"

/** The subdirectory of the temporary directory the reviewer's home is. */
export const homeDirectoryName = "home"

/**
 * The variable Xcode's tools (git and the `python3` shim) read the path
 * of their cache from, which they otherwise try to create under the system
 * temporary directory: set to `<tmp>/xcrun_db` (owner ruling R4).
 */
export const xcrunCacheVariable = "xcrun_db"

/** The file in the temporary directory Xcode's tools cache to. */
export const xcrunCacheName = "xcrun_db"

/**
 * The names `reviewerCacheVariables` may not take (ruling 4): the
 * variables the review sets itself, and `HOME`, `CODEX_HOME` and `PATH`.
 */
export const reservedCacheVariableNames: ReadonlyArray<string> = [
  ...reviewTemporaryVariables,
  zshPrefixVariable,
  cacheHomeVariable,
  homeVariable,
  "CODEX_HOME",
  "PATH",
]

/**
 * The prefixes a `reviewerCacheVariables` name may not start with (owner,
 * 2026-12-09, F10): the reviewer's environment strips them
 * (client-environment.ts), and the configuration may not put them back.
 */
export const reservedCacheVariablePrefixes: ReadonlyArray<string> = [
  "GIT_",
  "CODEX_",
  "OPENAI_",
]
