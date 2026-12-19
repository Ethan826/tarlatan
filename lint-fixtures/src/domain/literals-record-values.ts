import { Record, Schema } from "effect"

const Suits = { Hearts: "hearts", Spades: "spades" } as const
export const Suit = Schema.Literals(Record.values(Suits))
