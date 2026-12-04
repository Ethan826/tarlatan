// Claude's editing profile for a launch with test commands (design
// 2026-11-30-agent-run-tests-design.md, "The profile"; dogfood-11 ruling
// 5). It is the v0.2.1 template (claude-settings.ts) with three
// additions and nothing removed: the launcher with arguments as one
// `Bash(...)` rule after the check commands; the sandbox's `allowWrite`,
// the launch's temporary directory and the real paths of the configured
// `writablePaths`, sorted and without repeats; and `denyWrite` extended
// by the launcher, the launch file, the state directory and tarlatan's
// root, which holds `src/` and `node_modules`, both imported by `tl-test`.
// Every existing rule stays, in place. The same inputs give the same
// bytes. `claudeEditingSettings` is unchanged, so a launch without test
// commands renders v0.2.1's bytes.
//
// A second guard re-checks what the decoder and the launch checked: the
// test commands (test-commands.ts), every path the additions bind (one
// that is not a plain absolute path, or holds a `.` or `..` component, is
// `ProfilePathUnsafe`; correction 3, finding F4), and a worktree, the
// temporary directory or a `writablePaths` path inside the state
// directory or tarlatan's root, ignoring letter case (owner's ruling R1)
// or by file system identity (owner's ruling R2; correction 5, finding
// F2), whose denial would then cover the worktree or win over the grant
// (review finding F6). The identity lookup is injected, so this module
// still reads no file itself. `testProfileRefusal` runs the same guard
// on what is known before admission (review finding F3).
import { Array as Arr, Option, Order, Result, Schema } from "effect"
import {
  type IdentityLookup,
  isPlainAbsolutePath,
  liesInByTextOrIdentity,
} from "../domain/path-containment.ts"
import type { ConfiguredTestCommand } from "../domain/test-commands.ts"
import type { RecordedGitIdentity } from "../domain/session.ts"
import {
  type CheckCommandRefused,
  claudeEditingSettings,
  ProfilePathUnsafe,
  profileFor,
  settingsText,
} from "./claude-settings.ts"
import { testCommandsRefusal } from "./test-commands.ts"

/**
 * A test command the profile will not allow: one the configuration
 * decoder would refuse, with its reason. Decoding refuses it first; this
 * is the profile's second guard (dogfood-11 ruling 5). A refusal.
 */
export class TestCommandRefused extends Schema.TaggedError<TestCommandRefused>()(
  "TestCommandRefused",
  {
    reason: Schema.String,
  },
) {}

/** What a launch with test commands adds to the profile; every path is a real path. */
export interface TestProfileInput {
  /** The configured test commands, checked again here. */
  readonly testCommands: ReadonlyArray<ConfiguredTestCommand>
  /** `<stateDir>/tl-test.sh`, the one command the rule allows with arguments. */
  readonly launcher: string
  /** `<stateDir>/tl-test.json`, which the launcher names. */
  readonly launchFile: string
  readonly stateDir: string
  /** Tarlatan's own root, holding `src/` and `node_modules`. */
  readonly tarlatanRoot: string
  /** The launch's fresh temporary directory. */
  readonly tmpDir: string
  /** The real paths of the configured `writablePaths`. */
  readonly writablePaths: ReadonlyArray<string>
  /**
   * An entry's device and inode, read with lstat, opening nothing, by
   * which the guard also decides whether a path lies in a denied directory
   * (owner's ruling R2; correction 5, finding F2). Not rendered.
   */
  readonly identityOf: IdentityLookup
}

/**
 * The settings file's text for the recorded worktree `identity`, the
 * configured `checkCommands` and the launch's test additions `tests`
 * (dogfood-11 ruling 5), with a final newline. Fails as
 * `claudeEditingSettings` fails, then with {@link TestCommandRefused} for
 * a test command the decoder would refuse, then with `ProfilePathUnsafe`
 * naming the first of the launcher, the launch file, the state directory,
 * tarlatan's root, the temporary directory and the `writablePaths` that is
 * not a plain absolute path, or the first of the worktree, the temporary
 * directory and the `writablePaths` that lies in the state directory or
 * tarlatan's root. Nothing is rendered before every check passes.
 */
export const claudeTestSettings = (
  identity: RecordedGitIdentity,
  checkCommands: ReadonlyArray<string>,
  tests: TestProfileInput,
): Result.Result<
  string,
  ProfilePathUnsafe | CheckCommandRefused | TestCommandRefused
> =>
  Result.flatMap(claudeEditingSettings(identity, checkCommands), () =>
    Option.match(
      testsRefusal(identity, tests, boundPaths(tests), [
        tests.tmpDir,
        ...tests.writablePaths,
      ]),
      {
        onSome: Result.fail,
        onNone: () =>
          Result.succeed(
            settingsText(testProfileFor(identity, checkCommands, tests)),
          ),
      },
    ),
  )

/**
 * What a launch knows of its profile before admission (dogfood-11 ruling
 * 3): everything {@link TestProfileInput} holds but the temporary
 * directory, which is made after admission.
 */
export type TestProfilePlan = Omit<TestProfileInput, "tmpDir">

/**
 * The refusal {@link claudeTestSettings} would give for every input known
 * before admission, or none (dogfood-11 ruling 3; review finding F3): the
 * check commands, the test commands, an unplain launcher, launch file,
 * state directory, tarlatan's root or `writablePaths` path, and a worktree
 * or `writablePaths` path in the state directory or tarlatan's root. A
 * launch runs it before admission, so these refuse with nothing reserved;
 * the profile's own guard still checks the temporary directory after.
 */
export const testProfileRefusal = (
  identity: RecordedGitIdentity,
  checkCommands: ReadonlyArray<string>,
  plan: TestProfilePlan,
): Option.Option<
  ProfilePathUnsafe | CheckCommandRefused | TestCommandRefused
> =>
  Result.match(claudeEditingSettings(identity, checkCommands), {
    onFailure: (
      refused,
    ): Option.Option<
      ProfilePathUnsafe | CheckCommandRefused | TestCommandRefused
    > => Option.some(refused),
    onSuccess: () =>
      testsRefusal(identity, plan, planPaths(plan), plan.writablePaths),
  })

/**
 * The second guard's first refusal: a test command, an unplain path among
 * `bound`, the worktree in a denied directory, or a path among `granted`
 * in a denied directory.
 */
const testsRefusal = (
  identity: RecordedGitIdentity,
  plan: TestProfilePlan,
  bound: ReadonlyArray<string>,
  granted: ReadonlyArray<string>,
): Option.Option<ProfilePathUnsafe | TestCommandRefused> =>
  Option.orElse(
    Option.map(
      testCommandsRefusal(plan.testCommands),
      (reason) => new TestCommandRefused({ reason }),
    ),
    () => pathRefusal(identity, plan, bound, granted),
  )

/** The first unplain bound path, or the worktree or a granted path inside a denied directory. */
const pathRefusal = (
  identity: RecordedGitIdentity,
  plan: TestProfilePlan,
  bound: ReadonlyArray<string>,
  granted: ReadonlyArray<string>,
): Option.Option<ProfilePathUnsafe> =>
  Option.map(
    Option.orElse(Arr.findFirst(bound, isUnplain), () =>
      Arr.findFirst([identity.path, ...granted], inDeniedDirectory(plan)),
    ),
    (path) => new ProfilePathUnsafe({ path }),
  )

/** Every path the additions bind, in the order the guard reports them. */
const boundPaths = (tests: TestProfileInput): ReadonlyArray<string> => [
  tests.launcher,
  tests.launchFile,
  tests.stateDir,
  tests.tarlatanRoot,
  tests.tmpDir,
  ...tests.writablePaths,
]

/** Every path the plan binds, in the guard's order, without the temporary directory. */
const planPaths = (plan: TestProfilePlan): ReadonlyArray<string> => [
  plan.launcher,
  plan.launchFile,
  plan.stateDir,
  plan.tarlatanRoot,
  ...plan.writablePaths,
]

/**
 * Whether a path the test additions bind is refused: not an absolute path
 * of plain components, or holding a `.` or `..` component, which the
 * v0.2.1 template's own rule would let through (correction 3, finding
 * F4). The template keeps its rule for what it binds itself.
 */
const isUnplain = (path: string): boolean => !isPlainAbsolutePath(path)

/**
 * Whether `path` is the state directory or tarlatan's root or lies inside
 * one, ignoring letter case (owner's ruling R1) or by the device and inode
 * of it or a parent (owner's ruling R2; correction 5, finding F2), so a
 * spelling through `/System/Volumes/Data` is caught: their `denyWrite`
 * would cover a worktree there, and would win over an `allowWrite` grant
 * there (review finding F6).
 */
const inDeniedDirectory =
  (plan: TestProfilePlan) =>
  (path: string): boolean =>
    Arr.some([plan.stateDir, plan.tarlatanRoot], (denied) =>
      liesInByTextOrIdentity(plan.identityOf)(path, denied),
    )

/** The template's value with the test additions (see the module comment). */
const testProfileFor = (
  identity: RecordedGitIdentity,
  checkCommands: ReadonlyArray<string>,
  tests: TestProfileInput,
) => {
  const base = profileFor(identity, checkCommands)
  return {
    ...base,
    permissions: {
      ...base.permissions,
      allow: [...base.permissions.allow, `Bash(${tests.launcher} *)`],
    },
    sandbox: {
      ...base.sandbox,
      filesystem: {
        denyWrite: [
          ...base.sandbox.filesystem.denyWrite,
          tests.launcher,
          tests.launchFile,
          tests.stateDir,
          tests.tarlatanRoot,
        ],
        allowWrite: sortedUnique([tests.tmpDir, ...tests.writablePaths]),
      },
    },
  }
}

/** Paths sorted by code unit and without repeats, so the same grants give the same bytes. */
const sortedUnique = (paths: ReadonlyArray<string>): ReadonlyArray<string> =>
  Arr.dedupe(Arr.sort(paths, Order.String))
