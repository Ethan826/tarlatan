// Why a Codex editing launch could not list its start tree; apart from
// session-errors.ts so that module stays within its length (dogfood-37).
import { Schema } from "effect"

const startTreeUnlistedClass = Schema.TaggedError<StartTreeUnlisted>()

/**
 * `git ls-tree -r -t` of a Codex editing launch's start tree failed, exited
 * non-zero or printed what does not decode; `reason` says which (Codex
 * editing design, "The named profile"). Nothing was admitted or recorded:
 * the profile could not name the start tree's nested protected paths.
 */
export class StartTreeUnlisted extends startTreeUnlistedClass(
  "StartTreeUnlisted",
  { reason: Schema.String },
) {}
