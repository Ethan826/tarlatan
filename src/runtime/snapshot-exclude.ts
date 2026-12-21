// The exclusion file digest captured with a kept snapshot.
import { Effect, Option } from "effect"
import { createHash } from "node:crypto"
import { ExcludeUnreadable } from "../domain/kept-ref-errors.ts"
import { stateFiles } from "./state-files.ts"

/** The path of `.git/info/exclude` in the common git directory `commonDir`. */
export const excludePath = (commonDir: string): string =>
  `${commonDir}/info/exclude`

/**
 * The SHA-256, lowercase hexadecimal, of `.git/info/exclude` in
 * `commonDir`, or of the empty input when the file is absent (dogfood-8
 * owner ruling 2). Fails with `ExcludeUnreadable` when the file exists
 * and cannot be read.
 */
export const readExcludeDigest = (
  commonDir: string,
): Effect.Effect<string, ExcludeUnreadable> => {
  const path = excludePath(commonDir)
  return Effect.map(
    Effect.mapError(
      stateFiles.readIfPresent(path),
      (failed) => new ExcludeUnreadable({ path, reason: failed.reason }),
    ),
    (bytes) => sha256Hex(Option.getOrElse(bytes, () => new Uint8Array())),
  )
}

/**
 * The platform SHA-256 of `bytes`, as 64 lowercase hexadecimal digits (FIPS
 * 180-4, through `node:crypto`).
 */
const sha256Hex = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex")
