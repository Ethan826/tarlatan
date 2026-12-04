// Test helper: the reviewer's Codex home as the owner leaves it after the
// one-time login (dogfood-9 owner rulings 4 and 5): `codex-home`, `home/`
// and `codex/`, each mode 0700, and a stand-in `codex/auth.json`. The
// stand-in holds no credential; tarlatan only checks that the file is
// there, by `lstat`, and never reads it. Beside it, what the on-disk
// tests of the home share: a fresh state directory per test, the modes
// and names they read back, and the reasons a refusal or status gives.
import { Array as Arr, Effect, Order, Result, Schema, String } from "effect"
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { CodexHomeRefused } from "../../src/domain/codex-home.ts"
import { shellWord } from "../../src/format/shell-word.ts"
import {
  type CodexHomePaths,
  codexHomePaths,
  judgedCodexHome,
  preparedCodexHome,
} from "../../src/program/codex-home.ts"

/** Owner read, write and search only. */
export const privateMode = 0o700

/** The stand-in login file's text: an empty JSON object, no credential. */
export const standInLogin = "{}\n"

/** The permission bits of st_mode. */
const permissionBits = 0o777

/**
 * The mode bits of st_mode, the set-user-id, set-group-id and sticky bits
 * included.
 */
const modeBits = 0o7777

/** The radix a reason gives a mode in. */
export const octal = 8

/**
 * The owner's login line for `paths`, its `-c` argument spelled out so
 * that any other spelling fails (dogfood-9b). Each path goes through
 * `shellWord`, so the expectation holds under a `TMPDIR` that needs
 * quoting (dogfood-9b finding F1).
 */
export const expectedLoginLine = (paths: CodexHomePaths): string =>
  `HOME=${shellWord(paths.home)} ` +
  `CODEX_HOME=${shellWord(paths.codexHome)} codex -c ` +
  `cli_auth_credentials_store=file login`

/**
 * Makes the Codex home under `stateDir`, without a login file, and returns its
 * paths.
 */
export const plantedCodexHome = (stateDir: string): CodexHomePaths => {
  const paths = codexHomePaths(stateDir)
  for (const directory of [paths.root, paths.home, paths.codexHome]) {
    mkdirSync(directory)
    chmodSync(directory, privateMode)
  }
  return paths
}

/**
 * Makes the Codex home under `stateDir` with a stand-in login file, and returns
 * its paths.
 */
export const plantedCodexLogin = (stateDir: string): CodexHomePaths => {
  const paths = plantedCodexHome(stateDir)
  writeFileSync(paths.login, standInLogin)
  return paths
}

/** Runs `use` with a fresh state directory, removed afterwards. */
export const inStateDir = <A, E>(
  use: (stateDir: string) => Effect.Effect<A, E>,
) =>
  Effect.acquireUseRelease(
    Effect.sync(() => mkdtempSync(`${tmpdir()}/tarlatan-codex-home-`)),
    use,
    (stateDir) =>
      Effect.sync(() => {
        rmSync(stateDir, { recursive: true, force: true })
      }),
  )

/** Removes the directory or file at `path` and everything under it. */
export const removed = (path: string) => {
  rmSync(path, { recursive: true, force: true })
}

/**
 * The permission bits of the entry at `path`, read without following a link.
 */
export const modeOf = (path: string) => lstatSync(path).mode & permissionBits

/**
 * All mode bits of the entry at `path`, special bits included, read without
 * following a link.
 */
export const fullModeOf = (path: string) => lstatSync(path).mode & modeBits

/**
 * The reasons the directory labelled `label` at `path`, a symbolic link,
 * is refused with: the link itself and its own mode, which `lstat` reads
 * as 0755 on macOS and 0777 on Linux, never 0700 (ruling 4: every reason).
 */
export const linkReasons = (label: string, path: string) => [
  `${label} is a symbolic link`,
  `${label} has mode ${fullModeOf(path).toString(octal)}, not 700`,
]

/** The names in the directory at `path`, sorted. */
export const namesIn = (path: string) =>
  Arr.sort(readdirSync(path), Order.String)

/**
 * The reasons of a refused home, or a marker no test expects when the failure
 * is another.
 */
export const refusalOf = (paths: CodexHomePaths) =>
  Effect.map(Effect.flip(preparedCodexHome(paths)), (failure) =>
    Schema.is(CodexHomeRefused)(failure)
      ? failure.reasons
      : ["<not CodexHomeRefused>"],
  )

/** The reasons status's judgment refuses the home with; none when it passes. */
export const judgedReasons = (paths: CodexHomePaths) =>
  Effect.map(judgedCodexHome(paths), (judged) => ({
    reasons: Result.match(judged.home, {
      onSuccess: () => [],
      onFailure: (refused) => refused.reasons,
    }),
    loginPresent: judged.loginPresent,
  }))

/** A private directory at `path`, owned by the test's user. */
export const privateDirectory = (path: string) => {
  mkdirSync(path)
  chmodSync(path, privateMode)
}

/**
 * Whether no reason names a forbidden entry, which only a link's target holds
 * in these tests.
 */
export const namesNoPlanted = (reasons: ReadonlyArray<string>) =>
  !Arr.some(reasons, String.startsWith("holds "))
