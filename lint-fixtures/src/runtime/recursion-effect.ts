// Must fail: an Effect loop that calls itself from its Effect.flatMap
// continuation (rigor/no-unbounded-recursion, dogfood-49b2).
import { Effect } from "effect"

export const countDown = (n: number): Effect.Effect<number> =>
  Effect.flatMap(Effect.succeed(n), (m) =>
    m <= 0 ? Effect.succeed(0) : countDown(m - 1),
  )
