// The Codex reviewer's temporary directory (dogfood-33 rulings 1 to 3),
// shared by the session review and the task review. Before the
// directory is made: the scratch directory is prepared as the editor's is
// (`preparedScratchRoot`; with `HOME` unset the launch is refused with the
// editor's `homeUnset`, and there is no system-temporary fallback), and
// the review's profile is checked against a stand-in path in it, as the
// editor's `profile-check` stand-in is, so a refusal makes no directory.
// Then the directory `<scratch>/<prefix><unique>`, mode 0700, its release
// a finalizer of the scope (launch-scratch.ts); the profile is checked
// again on the made directory itself, by identity, before any client
// starts, a refusal removing it. Then the reviewer's home `<tmp>/home` is
// made in it, mode 0700 (owner ruling R2). The launch's environment gains
// the temporary, cache and home variables (Features'
// `reviewTemporaryEnvironment`) and its argv the rendered profile
// (Format's `codexReviewPermissions`).
import { Context, Effect, type Option, type Scope } from "effect"
import type { IdentityLookup } from "../domain/path-containment.ts"
import type { RecordedGitIdentity } from "../domain/session.ts"
import type { TestLaunchFilesFailed } from "../domain/test-commands.ts"
import type { ProfilePathUnsafe } from "../format/claude-settings.ts"
import * as temporary from "../features/review-temporary-environment.ts"
import { codexReviewPermissions } from "../format/codex-review-permissions.ts"
import { diskIdentity } from "../runtime/launch-entry-identity.ts"
import { makeTemporaryDirectory } from "../runtime/test-launch-files.ts"
import { makePrivateDirectory } from "../runtime/temporary-directory.ts"
import type { AdmittedLaunch } from "./launch-prepared.ts"
import type { ClientWatch } from "./client-watch.ts"
import { codexHomePaths } from "./codex-home.ts"
import {
  type ScratchRelease,
  scopedTemporaryDirectoryWith,
} from "./launch-scratch.ts"
import type { SessionSettings } from "./session-context.ts"
import { preparedScratchRoot } from "./test-scratch.ts"

/**
 * The file system a review's temporary directory is prepared and made
 * with: the scratch directory's preparation, the directory's maker and
 * the identity lookup the profile's checks read. Production's are the
 * disk's; a test substitutes one to count the calls or to make a check
 * fail (dogfood-33 ruling 1).
 */
export interface ReviewScratchCalls {
  /** Prepares the scratch directory and gives its real path. */
  readonly prepareRoot: typeof preparedScratchRoot
  /** Makes the temporary directory `<root>/<prefix><unique>`, 0700. */
  readonly make: typeof makeTemporaryDirectory
  /** Reads an existing path's device and inode, for the identity check. */
  readonly identityOf: IdentityLookup
}

/** What a review's temporary directory reads of the context. */
export interface ReviewScratchContext extends ScratchRelease {
  readonly settings: Pick<
    SessionSettings,
    "stateDir" | "testRoots" | "reviewerCacheVariables"
  >
}

/** A prepared scratch directory for one review, its stand-in checked. */
export interface PreparedReviewScratch {
  readonly root: string
  readonly identity: RecordedGitIdentity
}

/**
 * Why a review's post-admission step stops: the directory could not be
 * made, or the made directory failed the profile's identity check.
 */
export type AdmittedFailure = TestLaunchFilesFailed | ProfilePathUnsafe

/** The disk's review scratch files. */
const diskScratchFiles: ReviewScratchCalls = {
  prepareRoot: preparedScratchRoot,
  make: makeTemporaryDirectory,
  identityOf: diskIdentity,
}

/** The review scratch files, the disk's unless a test provides others. */
export const ReviewScratchFiles = Context.Reference<ReviewScratchCalls>(
  "tarlatan/program/ReviewScratchFiles",
  { defaultValue: () => diskScratchFiles },
)

/** The stand-in's last name component, as the editor's check names it. */
const profileCheckName = "profile-check"

/**
 * Prepares the scratch directory and checks the profile against the
 * stand-in `<scratch>/<standInPrefix>profile-check`, never made, for the
 * session's full recorded `identity` (see the module comment). Fails with
 * the scratch directory's `TestLaunchPathRefused`, `homeUnset` among
 * them, or `ProfilePathUnsafe`; makes no temporary directory.
 */
export const preparedReviewScratch = (
  context: ReviewScratchContext,
  identity: RecordedGitIdentity,
  standInPrefix: string,
) =>
  Effect.gen(function* () {
    const files = yield* ReviewScratchFiles
    const root = yield* files.prepareRoot(scratchRootOf(context))
    const standIn = `${root}/${standInPrefix}${profileCheckName}`
    yield* permissionsFor(context, files, identity, standIn)
    return { root, identity } satisfies PreparedReviewScratch
  })

/**
 * Makes the review's temporary directory `<root>/<prefix><unique>`, its
 * release read by `watch`, checks the profile on it by identity, and
 * makes the reviewer's home `<tmp>/home` in it, mode 0700 (owner ruling
 * R2), and returns the launch's variables and profile arguments. A failed
 * check fails with `ProfilePathUnsafe`, a home not made with
 * `TestLaunchFilesFailed`, and the release removes the directory, since
 * no client started.
 */
export const admittedReviewScratch = (
  context: ReviewScratchContext,
  scratch: PreparedReviewScratch,
  watch: ClientWatch,
  prefix: string,
): Effect.Effect<AdmittedLaunch, AdmittedFailure, Scope.Scope> =>
  Effect.gen(function* () {
    const files = yield* ReviewScratchFiles
    const scoped = scopedTemporaryDirectoryWith(files.make)
    const made = yield* scoped(context, watch, scratch.root, prefix)
    const { identity } = scratch
    const permissions = yield* permissionsFor(
      context,
      files,
      identity,
      made.path,
    )
    yield* makePrivateDirectory(temporary.reviewHomeOf(made.path))
    const names = context.settings.reviewerCacheVariables
    const environment = temporary.reviewTemporaryEnvironment(made.path, names)
    return { environment, permissions }
  })

/** The scratch directory the settings name; none when `HOME` is unset. */
const scratchRootOf = (context: ReviewScratchContext): Option.Option<string> =>
  context.settings.testRoots.scratchRoot

/** The profile's arguments for the temporary directory `tmpDir`. */
const permissionsFor = (
  context: ReviewScratchContext,
  files: ReviewScratchCalls,
  identity: RecordedGitIdentity,
  tmpDir: string,
) =>
  Effect.fromResult(
    codexReviewPermissions({
      identity,
      codexHome: codexHomePaths(context.settings.stateDir).codexHome,
      tmpDir,
      identityOf: files.identityOf,
    }),
  )
