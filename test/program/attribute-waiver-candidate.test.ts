// The attribute check against the one-attempt waiver rule (owner ruling
// on B11c and R01, 2026-11-20), in the handoff's candidate check before
// `review`: a cat-file that exits non-zero stops the review as unread and
// keeps the armed waiver, and `* text` beside a blob that could not be
// read expires it.
// Split from attribute-waiver.test.ts; its full header is in
// attribute-waiver.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { mkdirSync, writeFileSync } from "node:fs"
import {
  AttributeRefusalReasons,
  AttributeSources,
} from "../../src/domain/attributes.ts"
import { Clients } from "../../src/domain/clients.ts"
import { WaiverExpired } from "../../src/domain/events.ts"
import { review } from "../../src/program/review.ts"
import { git } from "../runtime/git-repo.ts"
import { afterImplement } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import {
  waiverOf,
  catFileDiagnostic,
  armed,
  expiredOf,
  stopOf,
  handoffOver,
  catFileFailingFor,
} from "./attribute-waiver-fixtures.ts"

/**
 * Writes an inert nested `.gitattributes` into the worktree and returns its
 * blob's object id.
 */
const plantUnreadableBlob = (harness: Harness) =>
  Effect.gen(function* () {
    mkdirSync(`${harness.worktree.path}/a`)
    writeFileSync(`${harness.worktree.path}/a/.gitattributes`, "# unreadable\n")
    return yield* git(harness.worktree.path, "hash-object", "a/.gitattributes")
  })

/**
 * After `implement`, arms Codex's waiver, writes `rootAttributes` (if any)
 * as the worktree's root `.gitattributes`, and runs `review` over a
 * handoff whose `cat-file` of the planted blob fails. Requires that review
 * launched nothing.
 */
const reviewOverUnreadableBlob = (
  harness: Harness,
  rootAttributes: Option.Option<string>,
) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* armed(harness, Clients.Codex)
    yield* Effect.forEach(Option.toArray(rootAttributes), (content) =>
      Effect.sync(() => {
        writeFileSync(`${harness.worktree.path}/.gitattributes`, content)
      }),
    )
    const object = yield* plantUnreadableBlob(harness)
    const launches = harness.client.launches.length
    const stop = yield* stopOf(
      review(handoffOver(harness, catFileFailingFor(object)), {
        waive: false,
        attest: true,
      }),
    )
    expect(harness.client.launches.length).toBe(launches)
    return stop
  })

/** The failed `cat-file` of the planted blob, as the check lists it. */
const blobReadFailed = {
  source: AttributeSources.Tree,
  reason: AttributeRefusalReasons.ReadFailed,
  path: Option.some("a/.gitattributes"),
  detail: `exit 128: ${catFileDiagnostic}`,
}

const candidateUnreadKeeps = (harness: Harness) =>
  Effect.gen(function* () {
    const stop = yield* reviewOverUnreadableBlob(harness, Option.none())
    expect(stop).toMatchObject({
      _tag: "AttributeSourcesUnread",
      failures: [blobReadFailed],
    })
    expect(yield* expiredOf(harness)).toEqual([])
  })

const candidateRefusalExpires = (harness: Harness) =>
  Effect.gen(function* () {
    const stop = yield* reviewOverUnreadableBlob(
      harness,
      Option.some("* text\n"),
    )
    expect(stop).toMatchObject({
      _tag: "AttributeSourcesRefused",
      refusals: [
        {
          source: AttributeSources.Tree,
          reason: AttributeRefusalReasons.Content,
          detail: "* text",
        },
        blobReadFailed,
      ],
    })
    expect(yield* expiredOf(harness)).toEqual([
      new WaiverExpired({ waiverId: waiverOf[Clients.Codex] }),
    ])
  })

describe(
  "a failed attribute read that is the only " +
    "reason to stop keeps the waiver",
  () => {
    it.effect(
      "in the candidate check, a cat-file that exits non-zero stops review " +
        "as unread",
      () => withHarness({ repository: true }, candidateUnreadKeeps),
      repositoryHarnessMillis,
    )
  },
)

describe(
  "a refused source that was read expires " + "the waiver beside a failed read",
  () => {
    it.effect(
      "in the candidate check, `* text` beside a blob that could not be read",
      () => withHarness({ repository: true }, candidateRefusalExpires),
      repositoryHarnessMillis,
    )
  },
)
