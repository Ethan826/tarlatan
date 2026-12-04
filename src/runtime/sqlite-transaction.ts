// A write transaction on one SQLite connection that never stays open:
// the steps of a transaction as effects, and the bracket that runs a body
// between them. The stores' appends and the writer's open share it.
import { Effect, Exit } from "effect"

/** The steps of a write transaction on one connection, as effects. */
export interface TxConnection<E> {
  readonly begin: Effect.Effect<void, E>
  readonly commit: Effect.Effect<void, E>
  readonly rollback: Effect.Effect<void, E>
  /** Whether a transaction is still open on the connection. */
  readonly active: Effect.Effect<boolean, E>
}

/**
 * Runs `body` inside one write transaction and never leaves it open
 * (review finding F1). The bracket is uninterruptible except for `body`
 * itself. If `body` fails or is interrupted, the transaction is rolled
 * back and the body's failure is returned. If COMMIT fails, the
 * transaction is rolled back if still open and the COMMIT failure is
 * returned. A failed ROLLBACK is returned rather than swallowed, since the
 * connection's state is then unknown.
 */
export const transaction = <A, E, EB>(
  conn: TxConnection<E>,
  body: Effect.Effect<A, EB>,
): Effect.Effect<A, E | EB> =>
  Effect.uninterruptibleMask((restore) =>
    Effect.gen(function* () {
      yield* conn.begin
      const outcome = yield* Effect.exit(restore(body))
      if (Exit.isFailure(outcome)) {
        yield* rollbackIfActive(conn)
        return yield* Effect.failCause(outcome.cause)
      }
      const committed = yield* Effect.exit(conn.commit)
      if (Exit.isFailure(committed)) {
        yield* rollbackIfActive(conn)
        return yield* Effect.failCause(committed.cause)
      }
      return outcome.value
    }),
  )

/** Rolls back if a transaction is still open; reports a failed ROLLBACK. */
export const rollbackIfActive = <E>(conn: TxConnection<E>) =>
  Effect.flatMap(conn.active, (active) =>
    active ? conn.rollback : Effect.void,
  )
