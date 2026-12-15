// The running checkout's package.json decoder (issue 9). It extracts a
// semantic version for the display line and the matching git tag name.
import { Result, Schema, SemVer } from "effect"

/** A package version fits on one line and can be used in a git tag. */
const PackageVersion = Schema.String.check(
  Schema.makeFilter((text: string) => Result.isSuccess(SemVer.parse(text))),
)

const PackageJson = Schema.fromJsonString(
  Schema.Struct({ version: PackageVersion }),
)

/** Decodes the running package's version from the manifest, as a value. */
export const decodePackageVersion = Schema.decodeUnknownEffect(PackageJson)
