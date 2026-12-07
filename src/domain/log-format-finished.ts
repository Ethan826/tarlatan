// The format a `Finished` needs, from its outcome, apart from
// log-format.ts so that module stays within its length.
import { Schema } from "effect"
import type { Finished } from "./step-events.ts"
import {
  type LogFormat,
  sessionRecordFormat,
  v01Format,
} from "./log-formats.ts"
import { ProtectedPathChanged } from "./outcomes.ts"

/**
 * A `Finished` needs format 5 only when its outcome is
 * `ProtectedPathChanged` (Codex editing design, D2), a value no release
 * decodes, so a release that knows only formats 1 to 4 refuses the log as
 * newer rather than misreading it; with any other outcome, 1, as before.
 */
export const finishedFormat = (finished: Finished): LogFormat =>
  Schema.is(ProtectedPathChanged)(finished.outcome)
    ? sessionRecordFormat
    : v01Format
