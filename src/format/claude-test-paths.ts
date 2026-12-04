// The paths a test profile binds and the rules they must meet, apart from
// claude-test-settings.ts because they are the path checks, not the profile.
import { Array as Arr, Option, Order } from "effect"
import {
  isPlainAbsolutePath,
  liesInByTextOrIdentity,
} from "../domain/path-containment.ts"
import type { RecordedGitIdentity } from "../domain/session.ts"
import { ProfilePathUnsafe } from "./claude-settings.ts"
import type {
  TestProfileInput,
  TestProfilePlan,
} from "./claude-test-settings.ts"

/**
 * The first unplain bound path, or the worktree or a granted path inside a
 * denied directory.
 */
export const pathRefusal = (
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
export const boundPaths = (tests: TestProfileInput): ReadonlyArray<string> => [
  tests.launcher,
  tests.launchFile,
  tests.stateDir,
  tests.tarlatanRoot,
  tests.tmpDir,
  ...tests.writablePaths,
]

/**
 * Every path the plan binds, in the guard's order, without the temporary
 * directory.
 */
export const planPaths = (plan: TestProfilePlan): ReadonlyArray<string> => [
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

/**
 * Paths sorted by code unit and without repeats, so the same grants give the
 * same bytes.
 */
export const sortedUnique = (
  paths: ReadonlyArray<string>,
): ReadonlyArray<string> => Arr.dedupe(Arr.sort(paths, Order.String))
