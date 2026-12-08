// The environment every client process gets (plan "Profiles, environment
// and briefs", owner decision P2): the parent's environment with every
// `GIT_*` variable removed, so a `GIT_DIR`, `GIT_WORK_TREE`,
// `GIT_INDEX_FILE` or any other git setting in tarlatan's own environment
// cannot redirect the client's git commands. Names are compared exactly
// as given; git reads only the upper-case names. The reviewer's
// environment (dogfood-9 owner ruling 3) also drops every `CODEX_*` and
// `OPENAI_*` variable and points `HOME` and `CODEX_HOME` at the home
// tarlatan provisions. With test commands, `implement` and `correct` also
// raise the client's default Bash timeout (dogfood-11 ruling 6). A check's
// commands (dogfood-26 ruling 4) get `checkEnvironment`: the same
// environment without any `GIT_*` variable, the owner's `HOME` kept, and
// `TMPDIR` pointed at the check's own `tmp` directory.
import { Array as Arr, Record, String } from "effect"

/**
 * The paths the reviewer's environment points at (dogfood-9 owner ruling 4).
 */
export interface ReviewerHomes {
  /** The reviewer's `HOME`: `<stateDir>/codex-home/home`. */
  readonly home: string
  /** The reviewer's `CODEX_HOME`: `<stateDir>/codex-home/codex`. */
  readonly codexHome: string
}

/** The prefix of the variables git reads from the environment. */
const gitPrefix = "GIT_"

/**
 * The prefixes of the variables the reviewer may not inherit: Codex's
 * own settings and the OpenAI client's (dogfood-9 owner ruling 3).
 */
const reviewerDroppedPrefixes = ["CODEX_", "OPENAI_"] as const

/**
 * The client's variable for its default Bash timeout (probe 1, the pinned
 * 2.1.331).
 */
const bashDefaultTimeoutVariable = "BASH_DEFAULT_TIMEOUT_MS"

/**
 * The client's variable for its longest Bash timeout, which a launch with test
 * commands drops.
 */
const bashMaxTimeoutVariable = "BASH_MAX_TIMEOUT_MS"

/**
 * The default Bash timeout with test commands: the client's maximum, 600
 * seconds, in milliseconds.
 */
const bashDefaultTimeoutMillis = "600000"

/** The prefixes of Node's and Bun's own switches (dogfood-11 ruling 4). */
const runtimeSwitchPrefixes = ["NODE_", "BUN_"] as const

/**
 * The parent environment minus every variable whose name starts with
 * `GIT_` (decision P2). Every other variable, and every value, passes
 * through unchanged; nothing is added.
 */
export const clientEnvironment = (
  parent: Readonly<Record<string, string>>,
): Readonly<Record<string, string>> => Record.filter(parent, isNotGitVariable)

/**
 * The reviewer's environment (dogfood-9 owner ruling 3): the
 * {@link clientEnvironment} of `parent`, minus every variable whose name
 * starts with `CODEX_` or `OPENAI_`, with `HOME` and `CODEX_HOME` set to
 * `homes`, whether or not the parent had them. Every other variable and
 * value passes through unchanged.
 */
export const reviewerEnvironment = (
  parent: Readonly<Record<string, string>>,
  homes: ReviewerHomes,
): Readonly<Record<string, string>> => ({
  ...Record.filter(clientEnvironment(parent), isNotCodexVariable),
  HOME: homes.home,
  CODEX_HOME: homes.codexHome,
})

/**
 * The environment of `implement` and `correct` when test commands are
 * configured (design "The time cap", probe 1; dogfood-11 ruling 6): the
 * {@link clientEnvironment} of `parent` without any `BASH_MAX_TIMEOUT_MS`
 * it holds, so the client's own maximum of 600 seconds applies, and with
 * `BASH_DEFAULT_TIMEOUT_MS` set to that maximum, so a Bash call without a
 * timeout stays in the foreground for a whole `tl-test` run. Without test
 * commands the launch uses {@link clientEnvironment} unchanged, and the
 * reviewer's environment and the version reads never use this.
 */
export const testingEnvironment = (
  parent: Readonly<Record<string, string>>,
): Readonly<Record<string, string>> => ({
  ...Record.remove(clientEnvironment(parent), bashMaxTimeoutVariable),
  [bashDefaultTimeoutVariable]: bashDefaultTimeoutMillis,
})

/**
 * The environment of a check's commands (shared session record design,
 * section 4; dogfood-26 ruling 4): the {@link clientEnvironment} of
 * `parent`, so no `GIT_*` variable, with `TMPDIR` set to the check's own
 * `tmpDir`. The owner's `HOME` and every other variable pass through.
 */
export const checkEnvironment = (
  parent: Readonly<Record<string, string>>,
  tmpDir: string,
): Readonly<Record<string, string>> => ({
  ...clientEnvironment(parent),
  TMPDIR: tmpDir,
})

/**
 * `environment` without any variable whose name starts with `NODE_` or
 * `BUN_`: the environment Node's version is read with (dogfood-11 ruling
 * 4), so no inherited `NODE_OPTIONS` loads code into the read.
 */
export const withoutRuntimeSwitches = (
  environment: Readonly<Record<string, string>>,
): Readonly<Record<string, string>> =>
  Record.filter(environment, isNotRuntimeSwitch)

/**
 * Whether a variable, by its name, is not one of Node's or Bun's own switches.
 */
const isNotRuntimeSwitch = (_value: string, name: string): boolean =>
  !Arr.some(runtimeSwitchPrefixes, isPrefixOf(name))

/** Whether a variable, by its name, is not one of git's. */
const isNotGitVariable = (_value: string, name: string): boolean =>
  !String.startsWith(gitPrefix)(name)

/**
 * Whether a variable, by its name, is neither Codex's nor the OpenAI client's.
 */
const isNotCodexVariable = (_value: string, name: string): boolean =>
  !Arr.some(reviewerDroppedPrefixes, isPrefixOf(name))

/** Whether `name` starts with a given prefix. */
const isPrefixOf =
  (name: string) =>
  (prefix: string): boolean =>
    String.startsWith(prefix)(name)
