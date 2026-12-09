// Dogfood-33 ruling 2, review F1: the starter reports the client's close
// to `ClientLaunch.onClose` from the child's `close` itself, whether or
// not anything awaits `exit`, so Program can count the client exited
// during the start-time listing or before a failed append. A client that
// exits at once reports its close once, with nothing awaiting its exit;
// the exit then completes as before. Counterexample: the close known only
// once `running.exit` is awaited. New behavior; at the base (fe5c0d1) a
// launch has no `onClose`.
import { describe, expect } from "@effect/vitest"
import { Deferred, Effect, Option } from "effect"
import { inDirectory, launchIn, startClient } from "./spawn-fixtures.ts"

const closeReportedUnawaited = (dir: string) =>
  Effect.gen(function* () {
    const closed = yield* Deferred.make<string>()
    const reports: Array<string> = []
    const running = yield* startClient({
      ...launchIn(dir, ["/bin/sh", "-c", "exit 3"]),
      onClose: () => {
        reports.push("closed")
        Deferred.doneUnsafe(closed, Effect.succeed("closed"))
      },
    })
    yield* Deferred.await(closed)
    expect(reports).toEqual(["closed"])
    expect(yield* running.exit).toEqual({
      code: Option.some(3),
      signal: Option.none(),
    })
    expect(reports).toEqual(["closed"])
  })

describe("startClientWith's close report (review F1)", () => {
  inDirectory(
    "reports the close once, before anything awaits the exit",
    closeReportedUnawaited,
  )
})
