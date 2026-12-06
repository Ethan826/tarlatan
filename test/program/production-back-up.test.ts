// `back-up` through the production composition (dogfood-8c owner rulings
// 3, 8 and 9): after an implementation, `status` prints the back-up
// targets in the encoded state; `back-up open` without `--attest` is a
// usage error, exit 2; with a path the restore cannot remove it prints
// `BackUpHeld` on stderr and exits 1; once the path can go, the same
// command restores the open tree through the real restorer, removing a
// file the implementation's session left, prints `BackedUp` and exits 0.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs"
import { BackedUp, BackUpToOpen } from "../../src/domain/events.ts"
import {
  cli,
  failureTag,
  openedSession,
  succeeded,
} from "./production-harness-run.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { type Layout, withLayout } from "./production-harness-layout.ts"

/**
 * The part of the printed status this test reads: the open session's back-up
 * targets.
 */
const Shown = Schema.Struct({
  report: Schema.Struct({
    state: Schema.Struct({
      session: Schema.Struct({ backUpTargets: Schema.Array(Schema.Unknown) }),
    }),
  }),
})

/** The `BackedUp` the CLI printed. */
const printedBackedUp = (out: ReadonlyArray<string>) =>
  Schema.decodeUnknownEffect(Schema.fromJsonString(BackedUp))(
    Arr.join(out, "\n"),
  )

/**
 * The directory the restore cannot empty while its mode leaves no write
 * permission.
 */
const lockedOf = (layout: Layout) => `${layout.supervisor}/ro`

/**
 * The modes of the locked directory: read and search only, and the usual one.
 */
const readOnlyMode = 0o555
const writableMode = 0o755

/** The owner's words for a back-up to the open. */
const backUpOpen = ["back-up", "open", "--note", "Start over."]

const backUpRestores = (layout: Layout) =>
  Effect.gen(function* () {
    yield* openedSession(layout)
    yield* succeeded(layout, ["implement", "--waive"])
    const shown = yield* succeeded(layout, ["status"])
    const decoded = yield* Schema.decodeUnknownEffect(
      Schema.fromJsonString(Shown),
    )(Arr.join(shown.out, "\n"))
    expect(decoded.report.state.session.backUpTargets).toMatchObject([
      { _tag: "BackUpToOpen" },
      { _tag: "BackUpToAttempt" },
    ])
    writeFileSync(`${layout.supervisor}/stray.txt`, "left after the open\n")
    const usage = yield* cli(layout, backUpOpen)
    expect(usage.status).toBe(2)
    mkdirSync(lockedOf(layout))
    writeFileSync(`${lockedOf(layout)}/new.txt`, "cannot go yet\n")
    // Both files logged with `tl change`, so back-up's drift check passes
    // and the restore meets the locked path (dogfood-22 owner ruling 8).
    yield* succeeded(layout, ["change", "--by", "owner", "--note", "Strays."])
    chmodSync(lockedOf(layout), readOnlyMode)
    const held = yield* cli(layout, [...backUpOpen, "--attest"])
    expect([held.status, held.out]).toEqual([1, []])
    expect(failureTag(held)).toBe("BackUpHeld")
    chmodSync(lockedOf(layout), writableMode)
    const run = yield* succeeded(layout, [...backUpOpen, "--attest"])
    expect(yield* printedBackedUp(run.out)).toMatchObject({
      _tag: "BackedUp",
      target: new BackUpToOpen(),
    })
    expect(existsSync(`${layout.supervisor}/stray.txt`)).toBe(false)
    expect(existsSync(`${lockedOf(layout)}/new.txt`)).toBe(false)
  })

/**
 * Runs the test, then makes the locked directory writable again so the layout
 * can be removed.
 */
const backUpThroughTheCli = () =>
  withLayout((layout) =>
    Effect.ensuring(
      backUpRestores(layout),
      Effect.sync(() => {
        if (existsSync(lockedOf(layout)))
          chmodSync(lockedOf(layout), writableMode)
      }),
    ),
  )

describe("back-up in production", () => {
  it.live(
    "prints the targets in status, holds on an unremovable path with exit " +
      "1, then restores the open tree and exits 0",
    backUpThroughTheCli,
    endToEndMillis,
  )
})
