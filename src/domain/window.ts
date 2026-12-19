// Usage windows (design "Pacing").
import { Schema } from "effect"

/**
 * The usage window names. Claude reports a five-hour and a weekly window.
 *
 * TODO(design "Pacing", live test L2): the windows Codex reports are not
 * known until L2 runs; the default Codex policy lists none.
 */
export const Window = Schema.Enum({ FiveHour: "fiveHour", Weekly: "weekly" })

/** Named members of {@link Window}. */
export const Windows = Window.enums
/** A window name, one of the values of {@link Windows}. */
export type Window = typeof Window.Type
