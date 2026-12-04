// Shared readings and checks of the attribute-sources tests: tree entries, blob
// files, the info file and the refusals the check returns.
import { Revision } from "../../src/domain/ids.ts"
import type {
  TreeEntry,
  TreeReading,
  FileReading,
  AttributeReading,
  AttributeRefusal,
} from "../../src/domain/attributes.ts"
import type { GitResult } from "../../src/domain/tree-reading.ts"
import {
  TreeEntryTypes,
  TreeListed,
  FileAbsent,
  AttributeSourcesRefused,
  AttributeSourcesUnread,
  AttributeSources,
  AttributeRefusalReasons,
} from "../../src/domain/attributes.ts"
import { noAttributeAllowance } from "../../src/domain/attribute-allowance.ts"
import { Option, Result } from "effect"
import { checkAttributeSources } from "../../src/features/attribute-sources.ts"

export const revision = Revision.make("a".repeat(40))

const object = Revision.make("b".repeat(40))

export const infoPath = "/repo/.git/info/attributes"

export const entry = (
  path: string,
  mode = "100644",
  type: TreeEntry["type"] = TreeEntryTypes.Blob,
): TreeEntry => ({ mode, type, object, path })

export const exited = (
  exitCode: number,
  stdout = "",
  stderr = "",
): GitResult => ({
  exitCode,
  stdout,
  stderr,
})

/** A `.gitattributes` blob at `path` whose `cat-file` printed `content`. */
export const blobFile = (path: string, content: string) => ({
  entry: entry(path),
  blob: Option.some(exited(0, content)),
})

const unset = exited(1)

export const reading = (parts: {
  readonly tree?: TreeReading
  readonly info?: FileReading
  readonly attributesFile?: GitResult
  readonly conditionalIncludes?: GitResult
}): AttributeReading => ({
  revision,
  tree: parts.tree ?? new TreeListed({ files: [] }),
  infoAttributes: { path: infoPath, reading: parts.info ?? new FileAbsent() },
  attributesFile: parts.attributesFile ?? unset,
  conditionalIncludes: parts.conditionalIncludes ?? unset,
})

/** The check with the empty allowance: option A as B11c landed it. */
export const checkWithNoAllowance = (each: AttributeReading) =>
  checkAttributeSources(each, noAttributeAllowance)

export const refusal = (
  source: AttributeRefusal["source"],
  reason: AttributeRefusal["reason"],
  path: Option.Option<string>,
  line: Option.Option<number>,
  detail: string,
): AttributeRefusal => ({ source, reason, path, line, detail })

export const refused = (
  ...refusals: [AttributeRefusal, ...Array<AttributeRefusal>]
) => Result.fail(new AttributeSourcesRefused({ revision, refusals }))

/**
 * The check stopped only because reading failed (owner ruling on B11c and R01).
 */
export const unread = (
  ...failures: [AttributeRefusal, ...Array<AttributeRefusal>]
) => Result.fail(new AttributeSourcesUnread({ revision, failures }))

export const treeContent = (path: string, line: number, detail: string) =>
  refusal(
    AttributeSources.Tree,
    AttributeRefusalReasons.Content,
    Option.some(path),
    Option.some(line),
    detail,
  )
