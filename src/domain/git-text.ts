// Text git printed, as Domain keeps it, apart from worktree.ts so the
// errors and the readings can import it without a cycle.
import { Schema } from "effect"

/** A non-empty path or ref name as git prints it. */
export const GitText = Schema.String.check(Schema.isNonEmpty())
/** A non-empty path or ref name; see {@link GitText}. */
export type GitText = typeof GitText.Type
