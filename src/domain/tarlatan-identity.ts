// The running code's release identity (issue 9). Both CLI views use the
// same classification and display line, derived from the checkout facts.
import { Boolean, Schema, String } from "effect"
import { Revision } from "./ids.ts"

/** Issue 9's closed vocabulary for the running code's identity. */
export const TarlatanKinds = {
  Release: "Release",
  Development: "Development",
  Unverified: "Unverified",
} as const

/** The display version when package.json supplies none. */
export const unknownVersion = "unknown"

const displayed = { version: Schema.String, identity: Schema.String }
const verified = { ...displayed, commit: Revision }
const shortCommitLength = 12
const clean = false

/** The running code's identity, with the same line for both CLI commands. */
export const TarlatanIdentity = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal(TarlatanKinds.Release),
    ...verified,
    dirty: Schema.Literal(clean),
  }),
  Schema.Struct({
    kind: Schema.Literal(TarlatanKinds.Development),
    ...verified,
    dirty: Schema.Boolean,
  }),
  Schema.Struct({
    kind: Schema.Literal(TarlatanKinds.Unverified),
    ...displayed,
    commit: Schema.optionalKey(Revision),
    reason: Schema.String,
  }),
])

/** The display value and the facts the running checkout disclosed. */
export type TarlatanIdentity = typeof TarlatanIdentity.Type

/** A matching tag and a clean tree are both required for a release. */
export const verifiedIdentity = (
  version: string,
  commit: Revision,
  tagged: boolean,
  dirty: boolean,
): TarlatanIdentity =>
  tagged && !dirty
    ? { kind: TarlatanKinds.Release, version, commit, dirty, identity: version }
    : {
        kind: TarlatanKinds.Development,
        version,
        commit,
        dirty,
        identity: developmentLine(version, commit, dirty),
      }

/** A failed read keeps its reason and the commit if it was already read. */
export const unverifiedIdentity = (
  version: string,
  reason: string,
  known: { readonly commit?: Revision } = {},
): TarlatanIdentity => ({
  kind: TarlatanKinds.Unverified,
  version,
  ...known,
  reason,
  identity: `${version} (unverified: ${reason})`,
})

/** The development line uses the first twelve hex digits of the full id. */
const developmentLine = (version: string, commit: Revision, dirty: boolean) =>
  `${version}+dev.${shortCommit(commit)}${Boolean.match(dirty, {
    onTrue: () => ".dirty",
    onFalse: () => String.empty,
  })}`

const shortCommit = String.slice(0, shortCommitLength)
