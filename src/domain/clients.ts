// The agent clients tarlatan drives.
import { Schema } from "effect"

/**
 * The names of the agent clients tarlatan drives. This is the one place they
 * are spelled; every schema, key and default elsewhere refers to `Clients`.
 */
export const Client = Schema.Enum({ Claude: "claude", Codex: "codex" })

/** Named members of {@link Client}. */
export const Clients = Client.enums
/** A client name, one of the values of {@link Clients}. */
export type Client = typeof Client.Type
