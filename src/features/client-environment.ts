// The environment every client process gets (plan "Profiles, environment
// and briefs", owner decision P2): the parent's environment with every
// `GIT_*` variable removed, so a `GIT_DIR`, `GIT_WORK_TREE`,
// `GIT_INDEX_FILE` or any other git setting in tarlatan's own environment
// cannot redirect the client's git commands. Names are compared exactly
// as given; git reads only the upper-case names. The reviewer's
// environment (dogfood-9 owner ruling 3) also drops every `CODEX_*` and
// `OPENAI_*` variable and points `HOME` and `CODEX_HOME` at the home
// tarlatan provisions.
import { Array as Arr, Record, String } from "effect"

/** The prefix of the variables git reads from the environment. */
const gitPrefix = "GIT_"

/**
 * The prefixes of the variables the reviewer may not inherit: Codex's
 * own settings and the OpenAI client's (dogfood-9 owner ruling 3).
 */
const reviewerDroppedPrefixes = ["CODEX_", "OPENAI_"] as const

/** The paths the reviewer's environment points at (dogfood-9 owner ruling 4). */
export interface ReviewerHomes {
  /** The reviewer's `HOME`: `<stateDir>/codex-home/home`. */
  readonly home: string
  /** The reviewer's `CODEX_HOME`: `<stateDir>/codex-home/codex`. */
  readonly codexHome: string
}

/**
 * The parent environment minus every variable whose name starts with
 * `GIT_` (decision P2). Every other variable, and every value, passes
 * through unchanged; nothing is added.
 */
export const clientEnvironment = (parent: Readonly<Record<string, string>>): Readonly<Record<string, string>> =>
  Record.filter(parent, isNotGitVariable)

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

/** Whether a variable, by its name, is not one of git's. */
const isNotGitVariable = (_value: string, name: string): boolean => !String.startsWith(gitPrefix)(name)

/** Whether a variable, by its name, is neither Codex's nor the OpenAI client's. */
const isNotCodexVariable = (_value: string, name: string): boolean =>
  !Arr.some(reviewerDroppedPrefixes, isPrefixOf(name))

/** Whether `name` starts with a given prefix. */
const isPrefixOf =
  (name: string) =>
  (prefix: string): boolean =>
    String.startsWith(prefix)(name)
