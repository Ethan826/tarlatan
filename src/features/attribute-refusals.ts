// The constructors of attribute refusals: one record per refused read, with
// its source, reason, path and detail. Apart so every reader of a source
// builds them the same way.
import { Option } from "effect"
import {
  type AttributeRefusal,
  type AttributeRefusalReason,
  type AttributeSource,
  type TreeEntry,
  AttributeRefusalReasons,
  AttributeSources,
} from "../domain/attributes.ts"

/** One refusal. */
export const refusal = (
  source: AttributeRefusal["source"],
  reason: AttributeRefusalReason,
  path: Option.Option<string>,
  line: Option.Option<number>,
  detail: string,
): AttributeRefusal => ({ source, reason, path, line, detail })

/** A refusal of a config read, which has no path or line. */
export const configRefusal = (
  source: AttributeSource,
  reason: AttributeRefusalReason,
  detail: string,
) => refusal(source, reason, Option.none(), Option.none(), detail)

/** A read failure of the whole tree. */
export const treeFailure = (detail: string) =>
  refusal(
    AttributeSources.Tree,
    AttributeRefusalReasons.ReadFailed,
    Option.none(),
    Option.none(),
    detail,
  )

/** A refusal of one tree entry, which has no line. */
export const entryFailure = (
  entry: TreeEntry,
  reason: AttributeRefusalReason,
  detail: string,
) =>
  refusal(
    AttributeSources.Tree,
    reason,
    Option.some(entry.path),
    Option.none(),
    detail,
  )

/** A failed command's exit code and stderr, for a refusal's detail. */
export const exitDetail = (run: {
  readonly exitCode: number
  readonly stderr: string
}) => `exit ${globalThis.String(run.exitCode)}: ${run.stderr}`
