// The release identity probe shared by `--version` and `status` (issue 9).
// It reads the manifest and git facts from the running checkout and keeps
// the facts already read if a later step fails.
import { Effect, Option } from "effect"
import { noAttributeAllowance } from "../domain/attribute-allowance.ts"
import type { Revision } from "../domain/ids.ts"
import {
  type TarlatanIdentity,
  unknownVersion,
  unverifiedIdentity,
  verifiedIdentity,
} from "../domain/tarlatan-identity.ts"
import { decodePackageVersion } from "../format/package-version.ts"
import { realpathOf } from "../runtime/file-paths.ts"
import { readRegularFile } from "../runtime/regular-file-read.ts"
import { strictUtf8 } from "../runtime/strict-utf8.ts"
import { runningTarlatanRoot } from "../runtime/test-launch-files.ts"
import { withVersionHome } from "../runtime/version-home.ts"
import { checkAttributeSourcesWith } from "./attribute-sources.ts"
import {
  hasVersionTag,
  versionDirt,
  versionGit,
  versionHead,
} from "./version-git.ts"

type CheckoutGit = Effect.Success<ReturnType<typeof versionGit>>

/**
 * Observes the running code once for either CLI view. A failed read returns
 * the facts available at that point, with a one-line reason.
 */
export const productionVersion = (): Effect.Effect<TarlatanIdentity> =>
  Effect.matchEffect(packageAtRunningRoot(), {
    onFailure: (reason) =>
      Effect.succeed(unverifiedIdentity(unknownVersion, reason)),
    onSuccess: ({ root, version }) => checkoutIdentity(root, version),
  })

/** The physical checkout and version are independent of cwd and config. */
const packageAtRunningRoot = () =>
  Effect.gen(function* () {
    const root = yield* Effect.mapError(
      realpathOf(runningTarlatanRoot),
      () => "the running checkout could not be resolved",
    )
    const manifest = readRegularFile(`${root}/package.json`).pipe(
      Effect.flatMap((bytes) =>
        Effect.fromOption(Option.flatMap(bytes, strictUtf8)),
      ),
      Effect.flatMap(decodePackageVersion),
    )
    const { version } = yield* Effect.mapError(
      manifest,
      () => "package.json version could not be read",
    )
    return { root, version }
  })

/** If discovery fails, the manifest is still known. */
const checkoutIdentity = (root: string, version: string) =>
  Effect.catch(
    withVersionHome((home) => observedCheckout(root, version, home)),
    (issue) => Effect.succeed(unverifiedIdentity(version, probeReason(issue))),
  )

/** A temporary HOME failure is separate from git's checkout diagnostics. */
const probeReason = (issue: string | { readonly reason: string }) =>
  typeof issue === "string" ? issue : "an empty git HOME could not be made"

/** Once HEAD is read, later failures can still report its full commit. */
const observedCheckout = (root: string, version: string, home: string) =>
  Effect.gen(function* () {
    const git = yield* versionGit(root, home)
    const commit = yield* versionHead(git.run, root)
    return yield* Effect.catch(
      verifiedCheckout(git, version, commit),
      (reason) =>
        Effect.succeed(unverifiedIdentity(version, reason, { commit })),
    )
  })

/** Attribute checks precede porcelain, and the final HEAD must agree. */
const verifiedCheckout = (
  git: CheckoutGit,
  version: string,
  commit: Revision,
) =>
  Effect.gen(function* () {
    const { path, commonDir, run } = git
    const check = checkAttributeSourcesWith(run, noAttributeAllowance)
    yield* Effect.mapError(
      check({ cwd: path, commonDir }, commit),
      () => "git attribute sources could not be verified",
    )
    const tagged = yield* hasVersionTag(run, path, commit, version)
    const dirty = yield* versionDirt(run, path)
    yield* Effect.filterOrFail(
      versionHead(run, path),
      (head) => head === commit,
      () => "git HEAD changed during the version read",
    )
    return verifiedIdentity(version, commit, tagged, dirty)
  })
