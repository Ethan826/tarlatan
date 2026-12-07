// The event of Codex editing (Codex editing design, "Protected names at
// any depth", Deletions; owner, D3 of 2026-12-07): the paths an editing
// attempt deleted, listed for the owner and the next reviewer and never
// refused. Needs log format 5, which no release decodes.
import { Schema } from "effect"
import { OpId } from "./ids.ts"
import { SessionId } from "./session.ts"

/**
 * Editing attempt `opId` of session `sessionId` deleted `paths`, every
 * path of any name the step's trees show deleted, in git's order (D3).
 * In the attempt's batch F, after its `StepCostRecorded`, when the
 * end-of-step check read the changed paths and at least one was deleted.
 * `status` and the next review's brief show them. Needs log format 5.
 */
export class PathsDeleted extends Schema.TaggedClass<PathsDeleted>()(
  "PathsDeleted",
  {
    sessionId: SessionId,
    opId: OpId,
    paths: Schema.NonEmptyArray(Schema.String),
  },
) {}
