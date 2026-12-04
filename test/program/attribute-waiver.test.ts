// The attribute check against the one-attempt waiver rule (owner ruling
// on B11c and R01, 2026-11-20). An attribute source that cannot be read
// still stops the launch. When the failed read is the only reason to
// stop, the stop keeps git's or the file system's diagnostic and every
// armed waiver stays armed. A source that was read and is refused
// expires the waiver even when another source could not be read. Both
// hold at startup, where production's check runs inside the recorded
// worktree, and in the handoff's candidate check before `review`. Since
// dogfood-8 `session open` keeps a snapshot with its attribute checks, so
// the startup tests open the session before `info/attributes` turns
// unreadable, and an open over it fails with nothing appended.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import {
  AttributeRefusalReasons,
  AttributeSources,
} from "../../src/domain/attributes.ts"
import { Clients } from "../../src/domain/clients.ts"
import { WaiverExpired } from "../../src/domain/events.ts"
import { implement } from "../../src/program/implement.ts"
import { git } from "../runtime/git-repo.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { open, opened } from "./session-steps.ts"
import {
  waiverOf,
  armed,
  expiredOf,
  stopOf,
  checkedOver,
  withUnreadableInfo,
} from "./attribute-waiver-fixtures.ts"

/**
 * Opens a session and arms Claude's waiver while `info/attributes` is
 * still readable, since `session open` keeps a snapshot with its attribute
 * checks (dogfood-8 owner ruling 3); then runs `prepare`, and `implement`
 * with production's startup check while `info/attributes` is unreadable.
 */
const implementChecked = (
  harness: Harness,
  prepare: Effect.Effect<unknown, unknown> = Effect.void,
) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* armed(harness, Clients.Claude)
    yield* prepare
    return yield* withUnreadableInfo(
      harness,
      stopOf(implement(checkedOver(harness), { waive: false })),
    )
  })

const startupUnreadKeeps = (harness: Harness) =>
  Effect.gen(function* () {
    const stop = yield* implementChecked(harness)
    expect(stop).toMatchObject({
      _tag: "AttributeSourcesUnread",
      failures: [
        {
          source: AttributeSources.InfoAttributes,
          reason: AttributeRefusalReasons.ReadFailed,
        },
      ],
    })
    expect(yield* expiredOf(harness)).toEqual([])
    expect(harness.client.launches.length).toBe(0)
  })

const startupRefusalExpires = (harness: Harness) =>
  Effect.gen(function* () {
    const configured = git(
      harness.worktree.path,
      "config",
      "core.attributesFile",
      `${harness.dir}/attributes`,
    )
    const stop = yield* implementChecked(harness, configured)
    expect(stop).toMatchObject({ _tag: "CommandRefused" })
    expect(yield* expiredOf(harness)).toEqual([
      new WaiverExpired({ waiverId: waiverOf[Clients.Claude] }),
    ])
    expect(harness.client.launches.length).toBe(0)
  })

const openOverUnreadFails = (harness: Harness) =>
  Effect.gen(function* () {
    const before = yield* eventsOf(harness)
    const stop = yield* withUnreadableInfo(harness, stopOf(open(harness)))
    expect(stop).toMatchObject({
      _tag: "AttributeSourcesUnread",
      failures: [
        {
          source: AttributeSources.InfoAttributes,
          reason: AttributeRefusalReasons.ReadFailed,
        },
      ],
    })
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(
      yield* git(harness.worktree.path, "for-each-ref", "refs/tarlatan/"),
    ).toBe("")
  })

describe(
  "a failed attribute read that is the only " +
    "reason to stop keeps the waiver",
  () => {
    it.effect(
      "at startup, an unreadable info/attributes stops implement as unread",
      () => withHarness({ repository: true }, startupUnreadKeeps),
      repositoryHarnessMillis,
    )
    it.effect(
      "at session open, an unreadable info/attributes fails the open with " +
        "nothing appended and no ref",
      () => withHarness({ repository: true }, openOverUnreadFails),
      repositoryHarnessMillis,
    )
  },
)

describe(
  "a refused source that was read expires " + "the waiver beside a failed read",
  () => {
    it.effect(
      "at startup, a configured core.attributesFile beside an unreadable " +
        "info/attributes",
      () => withHarness({ repository: true }, startupRefusalExpires),
      repositoryHarnessMillis,
    )
  },
)
