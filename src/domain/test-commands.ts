// Test commands as the configuration names them and as `implement` and
// `correct` launch them (design 2026-11-30-agent-run-tests-design.md,
// "Configuration", "The profile", "Preflight", "Removing the temporary
// directory"; dogfood-11): the glob options Format and Features share,
// the configured command, the cache roots a `writablePaths` entry may lie
// under, the oldest Node `tl-test` runs under, and the typed errors that
// stop a launch. Each error joins `AttemptStop` and is classified in
// src/program/waiver-expiry.ts (dogfood-11 ruling 9).
import { Schema } from "effect"
import type { TestCommandSpec } from "./test-runs.ts"

/**
 * One configured test command (design, "Configuration"): Domain's
 * {@link TestCommandSpec}, which the launch file carries, and the
 * `writablePaths` the launch grants and the `example` the briefs show,
 * which it does not (dogfood-32 rulings 1 and 3). An absent `env` is
 * `{}`, an absent `maxFiles` 50 and absent `writablePaths` an empty list;
 * an absent `example` leaves the key out, so a command configured without
 * one decodes as before. An `example` passed `tl-test`'s argument check
 * for its own command (test-file-check.ts) when the configuration was
 * decoded: its text would be accepted, which says nothing of whether the
 * file exists in the worktree or selects a test.
 */
export type ConfiguredTestCommand = TestCommandSpec & {
  readonly writablePaths: ReadonlyArray<string>
  readonly example?: string
}

/**
 * No usable Node for `tl-test` (dogfood-11 ruling 4): none on the client
 * environment's `PATH`, or `<node> --version` did not report version 26 or
 * later; `reason` says which. A refusal: nothing launched.
 */
export class NodeUnusable extends Schema.TaggedError<NodeUnusable>()(
  "NodeUnusable",
  {
    reason: Schema.String,
  },
) {}

const testProgramMissingClass = Schema.TaggedError<TestProgramMissing>()
/**
 * Preflight refused the launch (design "Preflight"; dogfood-11 ruling 7):
 * the program of the test command `command`, `program`, is not an
 * executable regular file, as an absolute path, a name on the client's
 * `PATH` or a path relative to the worktree. A refusal: nothing launched.
 */
export class TestProgramMissing extends testProgramMissingClass(
  "TestProgramMissing",
  {
    command: Schema.String,
    program: Schema.String,
  },
) {}

const writablePathRefusedClass = Schema.TaggedError<WritablePathRefused>()
/**
 * A configured `writablePaths` entry, `path`, is refused for `reason`
 * (A2, D4; dogfood-11 ruling 2): it lies outside the cache roots as
 * written or as its real path, is a root itself, or has no real path. A
 * refusal, raised at launch.
 */
export class WritablePathRefused extends writablePathRefusedClass(
  "WritablePathRefused",
  {
    path: Schema.String,
    reason: Schema.String,
  },
) {}

const testLaunchPathRefusedClass = Schema.TaggedError<TestLaunchPathRefused>()
/**
 * A path the launch depends on, `path` in the role `role` (such as
 * "Node" or "the scratch directory"), is refused for `reason`
 * (dogfood-11 rulings 3 and 4): it lies in the worktree, in the client's
 * default writable area, in a path the sandbox may write, it is not a
 * plain absolute path, it has no real path, or the scratch directory is a
 * link or another user's; or the worktree, the scratch directory or a
 * `writablePaths` path lies in the state directory or tarlatan's root,
 * whose denial would cover it (review finding F6). A refusal: nothing
 * launched.
 */
export class TestLaunchPathRefused extends testLaunchPathRefusedClass(
  "TestLaunchPathRefused",
  {
    role: Schema.String,
    path: Schema.String,
    reason: Schema.String,
  },
) {}

const testLaunchFilesFailedClass = Schema.TaggedError<TestLaunchFilesFailed>()
/**
 * The launch's files could not be made after admission (dogfood-11
 * ruling 3): the temporary directory, the launcher, the launch file or
 * its kept copy at `path`. A failure to write, which expires no waiver;
 * the grant is left to the next settle step, as a failed brief
 * publication leaves it.
 */
export class TestLaunchFilesFailed extends testLaunchFilesFailedClass(
  "TestLaunchFilesFailed",
  {
    path: Schema.String,
    reason: Schema.String,
  },
) {}

/**
 * picomatch's options for the file patterns (A12; dogfood-10 ruling 3,
 * moved here by dogfood-11 ruling 1 so Format and Features share them): a
 * wildcard never matches a name that begins with a dot, braces and
 * extended globs are plain text, and paths are POSIX paths whatever the
 * platform, since without `windows: false` picomatch reads
 * `process.platform`. Matching is case-sensitive.
 */
export const testPatternOptions = {
  dot: false,
  nobrace: true,
  noextglob: true,
  windows: false,
} as const

/**
 * The cache roots under the home directory that a `writablePaths` entry,
 * as written and as its real path, must lie strictly under (A2, D4;
 * dogfood-11 ruling 2): `~/.cache`, `~/Library/Caches` and Bun's
 * `~/.bun/install/cache`. Any other root needs an owner ruling.
 */
export const writableCacheRoots = [
  ".cache",
  "Library/Caches",
  ".bun/install/cache",
] as const

/**
 * The oldest Node major version `tl-test` is launched under (plan, "Tech
 * Stack"; dogfood-11 ruling 4).
 */
export const minimumNodeMajor = 26

const writablePathsNeedClaudeClass =
  Schema.TaggedError<WritablePathsNeedClaude>()
/**
 * A Codex `implement` or `correct` with test commands that name
 * `writablePaths` (Codex editing design, "Environment and `HOME`"; owner,
 * D5): the cache roots lie under the owner's `HOME`, which a Codex editor
 * does not get, so `paths` would mean nothing to it. A refusal, raised
 * before admission; such a launch needs Claude in v0.3.0.
 */
export class WritablePathsNeedClaude extends writablePathsNeedClaudeClass(
  "WritablePathsNeedClaude",
  { paths: Schema.NonEmptyArray(Schema.String) },
) {}
