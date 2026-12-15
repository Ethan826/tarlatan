// Findings and findings copies for `tl account`'s justification tests
// (dogfood-40b2): a finding as a review records it; a copy as the
// contract shapes it (the draft's headings, an edited or missing `File:`
// line, the owner's notes) or free-form, with its digest; and the
// constructed session's copy, which every made-up state directory holds.
import { Option } from "effect"
import { createHash } from "node:crypto"
import { TextEncoder } from "node:util"
import type { Finding } from "../../src/domain/findings.ts"
import type { OpId } from "../../src/domain/ids.ts"
import { Sha256 } from "../../src/domain/session.ts"
import type { FakeDirectory } from "./account-state-files.ts"

const encoder = new TextEncoder()

/** `text` as UTF-8 bytes. */
export const utf8 = (text: string) => encoder.encode(text)

/** The SHA-256 of `bytes`, as the log records a digest. */
export const digestOf = (bytes: Uint8Array) =>
  Sha256.make(createHash("sha256").update(bytes).digest("hex"))

/**
 * The constructed session's correction's copy (account-trees.ts):
 * free-form, as copies were before the contract.
 */
export const constructedCopy = utf8("Fix the review's finding.\n")

/** Where the constructed correction's copy is kept, under a legacy name. */
export const constructedCopyName = "s-acct.op-2.findings.md"

/** The state directory every made-up account reads: the one copy. */
export const constructedFiles: FakeDirectory = {
  [constructedCopyName]: constructedCopy,
}

/** A finding `id` of `severity`, naming `file` when given. */
export const finding = (
  id: string,
  severity: string,
  file?: string,
): Finding => ({
  id,
  severity,
  file: Option.fromNullishOr(file),
  summary: `summary of ${id}`,
})

/**
 * A finding's section in a copy: its heading as the draft renders it,
 * then `fileLine` (the draft's own when not given, none when null), then
 * its summary.
 */
export const section = (
  reviewOpId: OpId,
  each: Finding,
  fileLine?: string | null,
): ReadonlyArray<string> => [
  `## ${reviewOpId}:${each.id} (${each.severity})`,
  ...fileLinesOf(each, fileLine),
  each.summary,
]

/** A section's `File:` line: as given, none, or the draft's own. */
const fileLinesOf = (
  each: Finding,
  fileLine: string | null | undefined,
): ReadonlyArray<string> => {
  if (fileLine === null) return []
  if (fileLine !== undefined) return [fileLine]
  return Option.match(each.file, {
    onNone: () => [],
    onSome: (file) => [`File: \`${file}\``],
  })
}

/** The paragraphs of a contract copy: its title, sections and notes. */
const paragraphsOf = (
  sections: ReadonlyArray<ReadonlyArray<string>>,
  notes: string | undefined,
): ReadonlyArray<string> => [
  "# Findings",
  ...sections.flat(),
  ...(notes === undefined ? [] : ["## Owner's notes", notes]),
]

/** The text of a copy: `sections`, then `notes` when given. */
export const contractText = (
  sections: ReadonlyArray<ReadonlyArray<string>>,
  notes?: string,
) => `${paragraphsOf(sections, notes).join("\n\n")}\n`

/** A copy that keeps the contract: `sections`, then `notes` when given. */
export const contractCopy = (
  sections: ReadonlyArray<ReadonlyArray<string>>,
  notes?: string,
) => utf8(contractText(sections, notes))
