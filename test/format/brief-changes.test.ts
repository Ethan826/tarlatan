// The briefs' logged changes (dogfood-25 owner rulings 5 and 14): the
// review brief's "Logged changes since the last review" and the correction
// brief's "Changes logged since the review", each change in log order with
// who logged it, its note, its paths with their status and its patch inline
// when the bytes are UTF-8 and it holds at most 400 lines (a final newline
// adds none), else a pointer to the patch file; an empty patch shows its
// paths only; no change, no section. A patch past 32 KiB gets the pointer
// whatever its line count (finding F1 of review mxdipt2p-ex8mkr). The
// correction's opening names the reviewed tree and the changes only when
// there are changes.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr } from "effect"
import { TextEncoder } from "node:util"
import {
  ChangeAuthors,
  ChangeRecorded,
  PathChangeStatuses,
} from "../../src/domain/change-events.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { correctBrief, reviewBrief } from "../../src/format/brief.ts"
import { reviewChangesSection } from "../../src/format/brief-changes.ts"
import {
  inlinePatchMaxBytes,
  inlinePatchMaxLines,
  patchLineCount,
} from "../../src/format/brief-patch.ts"
import { strictUtf8 } from "../../src/runtime/strict-utf8.ts"
import { hash, sessionId } from "../features/session-fixtures.ts"
import { reviewInput, tree } from "./brief-fixtures.ts"

const reviewed = Revision.make("9".repeat(40))

/** Change `k`, logged by `by` with one modified and one added path. */
const change = (k: number, by: "owner" | "coordinator") =>
  new ChangeRecorded({
    sessionId,
    opId: OpId.make(`op-c${String(k)}`),
    by: by === "owner" ? ChangeAuthors.Owner : ChangeAuthors.Coordinator,
    note: `Hand edit ${String(k)}.`,
    from: reviewed,
    to: tree,
    paths: [
      { path: "greeting.txt", status: PathChangeStatuses.Modified },
      { path: "new file.txt", status: PathChangeStatuses.Added },
    ],
    patchFile: `/state/s-1.op-c${String(k)}.change.patch`,
    patchDigest: hash,
  })

/** Line `i` of a generated patch, with its newline. */
const lineAt = (i: number) => `+line ${String(i)}\n`

/** `count` lines of text, each ended by a newline. */
const linesOf = (count: number) => Arr.join(Arr.makeBy(count, lineAt), "")

const bytes = (text: string) => new TextEncoder().encode(text)

/**
 * The section for `changes`, as the review brief gives it, the tree under
 * review holding change 1 only.
 */
const sectionOf = (
  changes: ReadonlyArray<{ change: ChangeRecorded; patch: Uint8Array }>,
) =>
  Arr.join(
    reviewChangesSection({
      changes,
      utf8: strictUtf8,
      inTree: [OpId.make("op-c1")],
      inStart: [],
    }),
    "",
  )

/** What the review brief says of change `k` (findings F1 and F2). */
const remarkOf = (k: number) =>
  k === 1
    ? "This tree holds this change."
    : "This change is on no chain of logged changes to this tree or to the\n" +
      "tree the agent's last step started from."

/** The lines every change shows before its patch. */
const header = (k: number, by: string) =>
  `Change op-c${String(k)}, logged by ${by}: "Hand edit ${String(k)}."\n\n` +
  `${remarkOf(k)}\n\n` +
  "Paths:\n" +
  '- Modified "greeting.txt"\n' +
  '- Added "new file.txt"'

describe("the logged changes in a brief (dogfood-25)", () => {
  it("is the exact text, in log order, inline then a pointer", () => {
    const small = "--- a/greeting.txt\n+++ b/greeting.txt\n+Hi\n"
    const section = sectionOf([
      { change: change(1, "owner"), patch: bytes(small) },
      { change: change(2, "coordinator"), patch: bytes(linesOf(401)) },
    ])
    expect(section).toBe(
      "## Logged changes since the last review\n\n" +
        "The owner or the coordinator made these edits between steps and " +
        "logged\nthem with `tl change`, in this order. They are not the " +
        "agent's work.\nEach says which tree holds it: this tree, or the " +
        "tree the agent's last\nstep started from. A tree holds a change " +
        "when it is the tree the change\nproduced, or a chain of logged " +
        "changes through the change reaches it.\n\n" +
        `${header(1, "owner")}\n\n` +
        `Patch:\n\n\`\`\`diff\n${small}\`\`\`\n\n` +
        `${header(2, "coordinator")}\n\n` +
        "Patch in the session record: `/state/s-1.op-c2.change.patch`",
    )
  })

  it("inlines 400 lines with a final newline, points at 401", () => {
    expect(inlinePatchMaxLines).toBe(400)
    const first = change(1, "owner")
    const at = sectionOf([{ change: first, patch: bytes(linesOf(400)) }])
    expect(at).toContain(`\`\`\`diff\n${linesOf(400)}\`\`\``)
    const past = sectionOf([{ change: first, patch: bytes(linesOf(401)) }])
    expect(past).not.toContain("```diff")
    expect(past).toContain("Patch in the session record: `/state/s-1.op-c1")
  })

  it("points at a one-line patch past the byte limit (F1)", () => {
    expect(inlinePatchMaxBytes).toBe(32_768)
    const first = change(1, "owner")
    const line = (length: number) => `+${"x".repeat(length - 2)}\n`
    const at = line(inlinePatchMaxBytes)
    const past = line(inlinePatchMaxBytes + 1)
    expect([bytes(at).byteLength, patchLineCount(past)]).toEqual([
      inlinePatchMaxBytes,
      1,
    ])
    const inline = sectionOf([{ change: first, patch: bytes(at) }])
    expect(inline).toContain(`\`\`\`diff\n${at}\`\`\``)
    const pointed = sectionOf([{ change: first, patch: bytes(past) }])
    expect(pointed).not.toContain("```diff")
    const pointer = `Patch in the session record: \`${first.patchFile}\``
    expect(pointed.endsWith(pointer)).toBe(true)
    expect(pointed.length).toBeLessThan(1_000)
  })

  it("shows an empty patch as its paths only", () => {
    const section = sectionOf([
      { change: change(1, "owner"), patch: new Uint8Array() },
    ])
    expect(section.endsWith(header(1, "owner"))).toBe(true)
    expect(section).not.toContain("Patch")
  })

  it("points at a patch whose bytes are not UTF-8", () => {
    const section = sectionOf([
      { change: change(1, "owner"), patch: Uint8Array.of(0x2b, 0xff, 0x0a) },
    ])
    expect(section).not.toContain("```diff")
    expect(section).toContain("Patch in the session record:")
  })

  it("fences a patch that holds a fence with a longer one", () => {
    const fenced = "+```\n+code\n+```\n"
    const section = sectionOf([
      { change: change(1, "owner"), patch: bytes(fenced) },
    ])
    expect(section).toContain(`\`\`\`\`diff\n${fenced}\`\`\`\``)
  })

  it("has no section with no change", () => {
    expect(sectionOf([])).toBe("")
    const brief = reviewBrief({
      ...reviewInput,
      loggedChanges: {
        changes: [],
        utf8: strictUtf8,
        inTree: [],
        inStart: [],
      },
    })
    expect(brief).toBe(reviewBrief(reviewInput))
    expect(brief).not.toContain("Logged changes")
  })

  it("comes after the paths and before the handoff in the review brief", () => {
    const brief = reviewBrief({
      ...reviewInput,
      loggedChanges: {
        changes: [{ change: change(1, "owner"), patch: new Uint8Array() }],
        utf8: strictUtf8,
        inTree: [],
        inStart: [],
      },
    })
    const paths = brief.indexOf("## Changed paths")
    const logged = brief.indexOf("## Logged changes since the last review")
    const handoff = brief.indexOf("## Handoff from the previous step")
    expect([paths < logged, logged < handoff]).toEqual([true, true])
  })
})

describe("the correction brief's changes (dogfood-25)", () => {
  const input = {
    task: "Add a greeting.\n",
    rulings: [],
    findingsFile: "Wrong name.\n",
    priorHandoff: "Done.\n",
    tree,
    reviewedTree: reviewed,
    checkCommands: [],
  }
  const withChange = {
    changes: [{ change: change(1, "owner"), patch: new Uint8Array() }],
    utf8: strictUtf8,
    inTree: [OpId.make("op-c1")],
  }

  it("names the reviewed tree and the changes in its opening", () => {
    const brief = correctBrief({ ...input, loggedChanges: withChange })
    expect(brief).toContain(
      `You correct tree ${tree}. The working directory holds that tree.\n` +
        "The owner's findings below were made against the reviewed tree\n" +
        `${reviewed}; tree ${tree} also holds the changes logged since the\n` +
        'review, listed below under "Changes logged since the review".',
    )
    const findings = brief.indexOf("## Findings to address")
    const logged = brief.indexOf("## Changes logged since the review")
    const handoff = brief.indexOf("## Handoff from the previous step")
    expect([findings < logged, logged < handoff]).toEqual([true, true])
    expect(brief).toContain("logged them with `tl change`, in this order.")
  })

  it("keeps today's opening and no section with no change", () => {
    const brief = correctBrief({
      ...input,
      loggedChanges: { changes: [], utf8: strictUtf8, inTree: [] },
    })
    expect(brief).toContain("the owner's findings below were made against it.")
    expect(brief).not.toContain("reviewed tree")
    expect(brief).not.toContain("Changes logged since the review")
  })
})
