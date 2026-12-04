// A fake child for the readers of child-output.ts (dogfood-15): it plays
// chosen events, chunks included, once its last handler, `close`'s, is
// attached, so a test decides exactly how output is split into chunks.
import type { DrainableChild } from "../../src/runtime/child-output.ts"

type Listener = (...values: ReadonlyArray<never>) => void

/** One event the fake child plays: its name (a pipe's name for `data`) and the
 * values passed. */
export type Played = readonly [string, ...ReadonlyArray<unknown>]

/** A fake child that records each handler and plays `events`, in order, once
 * `close` has a handler. */
export const scriptedChild = (
  events: ReadonlyArray<Played>,
): DrainableChild => {
  const handlers = new Map<string, Array<Listener>>()
  const play = () => {
    for (const [event, ...values] of events)
      for (const listener of handlers.get(event) ?? [])
        Reflect.apply(listener, undefined, values)
  }
  const on = (event: string, listener: Listener) => {
    handlers.set(event, [...(handlers.get(event) ?? []), listener])
    if (event === "close") play()
  }
  return {
    stdout: {
      on: (_event, listener) => {
        on("stdout", listener)
      },
    },
    stderr: {
      on: (_event, listener) => {
        on("stderr", listener)
      },
    },
    on: (event: "error" | "close", listener: Listener) => {
      on(event, listener)
    },
  }
}
