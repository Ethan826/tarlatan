// The refusals of the back-up command and of every command while a restore
// holds the session: one tagged reason each, apart from the Refusal union.
import { Schema } from "effect"
import { OpId } from "../domain/ids.ts"
import { BackUpTarget } from "../domain/session-commands.ts"
import { RestoreRequest } from "../domain/session-state.ts"

/**
 * The session is held by `request`, a retry or a back-up with no result
 * or whose last result is incomplete or unverified (v0.2.0 design,
 * "Back-up"; dogfood-8b owner ruling 5). Only `status`, the same command
 * again and one close run: `--interrupted` while a retry is held,
 * `--abandoned` while a back-up is.
 */
export class RestoreHeld extends Schema.TaggedClass<RestoreHeld>()(
  "RestoreHeld",
  {
    request: RestoreRequest,
  },
) {}

/**
 * `retry` of attempt `opId`, whose start tree the log does not record as
 * kept (`SnapshotKept(KeptAtStart)`): a session opened under v0.1.x, or an
 * attempt launched before dogfood-8 (dogfood-8b owner ruling 7).
 */
export class NoKeptStart extends Schema.TaggedClass<NoKeptStart>()(
  "NoKeptStart",
  { opId: OpId },
) {}

/**
 * `back-up` to `target`, which is not one of the open session's back-up
 * targets (dogfood-8c owner ruling 6; second review, finding 2): a
 * superseded, withdrawn, unusable or unfinished attempt, or an opId the
 * session did not launch. Only the open and the usable finished attempts
 * on the current line are targets.
 */
export class NotABackUpTarget extends Schema.TaggedClass<NotABackUpTarget>()(
  "NotABackUpTarget",
  {
    target: BackUpTarget,
  },
) {}

/**
 * `back-up` to `target`, whose tree the log does not record as kept
 * (dogfood-8c owner ruling 6): a session opened under v0.1.x, with no
 * `SnapshotKept(KeptAtOpen)`; an attempt launched before dogfood-8; or an
 * end snapshot that was not kept.
 */
export class NoKeptTree extends Schema.TaggedClass<NoKeptTree>()("NoKeptTree", {
  target: BackUpTarget,
}) {}
