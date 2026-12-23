// The refusals of session selection for tl account (rulings 1 and 7).
import { Schema } from "effect"
import { SessionId } from "./session.ts"

/** `tl account --session <id>` named a session the log does not hold. */
export class SessionUnknown extends Schema.TaggedError<SessionUnknown>()(
  "SessionUnknown",
  { sessionId: SessionId },
) {}

const noSessionToAccountClass = Schema.TaggedError<NoSessionToAccount>()

/** `tl account` found no session in the log to account for. */
export class NoSessionToAccount extends noSessionToAccountClass(
  "NoSessionToAccount",
  { logPath: Schema.String },
) {}
