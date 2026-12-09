// The variables a Codex review launch adds to the reviewer's environment
// (dogfood-33 ruling 3; owner rulings R2 and R4): every temporary file, zsh
// here-document, cache (Xcode's tools' too) and file under `$HOME` goes
// under the launch's temporary directory, the one path its profile makes
// writable. They are laid over `reviewerEnvironment`, so they win over any
// inherited value and over the Codex home's `home/`.
import { Array as Arr, Record } from "effect"
import {
  cacheDirectoryName,
  cacheHomeVariable,
  homeDirectoryName,
  homeVariable,
  reviewTemporaryVariables,
  xcrunCacheName,
  xcrunCacheVariable,
  zshPrefixName,
  zshPrefixVariable,
} from "../domain/review-temporary.ts"

/**
 * The review launch's variables for the temporary directory `tmpDir` and
 * the configured `cacheVariables` (ruling 3): `TMPDIR`, `TMP` and `TEMP`
 * set to `tmpDir`; `TMPPREFIX` to `<tmpDir>/zsh`; `XDG_CACHE_HOME` to
 * `<tmpDir>/cache`; `HOME` to {@link reviewHomeOf} (owner ruling R2);
 * `xcrun_db` to `<tmpDir>/xcrun_db` (owner ruling R4); and each configured
 * name to `<tmpDir>/cache/<NAME>`, so no two share a path. The
 * configuration refuses a configured name that is one of the fixed ones
 * (ruling 4).
 */
export const reviewTemporaryEnvironment = (
  tmpDir: string,
  cacheVariables: ReadonlyArray<string>,
): Readonly<Record<string, string>> => {
  const cacheHome = `${tmpDir}/${cacheDirectoryName}`
  return Record.fromEntries([
    ...Arr.map(cacheVariables, cacheEntryUnder(cacheHome)),
    ...Arr.map(reviewTemporaryVariables, entryOf(tmpDir)),
    [zshPrefixVariable, `${tmpDir}/${zshPrefixName}`],
    [cacheHomeVariable, cacheHome],
    [homeVariable, reviewHomeOf(tmpDir)],
    [xcrunCacheVariable, `${tmpDir}/${xcrunCacheName}`],
  ])
}

/**
 * The Codex reviewer's `HOME` in the temporary directory `tmpDir`:
 * `<tmpDir>/home` (owner ruling R2). Program makes it, mode 0700, before
 * the client starts; it goes when `tmpDir` does.
 */
export const reviewHomeOf = (tmpDir: string): string =>
  `${tmpDir}/${homeDirectoryName}`

/** A configured cache variable's entry: its own directory under the cache. */
const cacheEntryUnder =
  (cacheHome: string) =>
  (name: string): readonly [string, string] => [name, `${cacheHome}/${name}`]

/** A variable's entry with the value `value`. */
const entryOf =
  (value: string) =>
  (name: string): readonly [string, string] => [name, value]
