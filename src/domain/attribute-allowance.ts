// The per-target allowance for the root `.gitattributes` and its approved
// forms, apart from attributes.ts because the allowance is configuration.
import { Array as Arr, Schema, Tuple } from "effect"

/**
 * One line an allowance permits: any text holding neither `\n` nor `\r`,
 * since a line is compared after its terminator is removed and a line
 * that held either could never match.
 */
export const AllowedAttributeLine = Schema.String.check(
  Schema.isPattern(/^[^\r\n]*$/),
)

/**
 * Exact lines a target may keep in the revision's root `.gitattributes`
 * (owner decision M09, option a), supplied per target by configuration.
 * A root line passes when it equals one of `rootLines` byte for byte
 * after its terminator (`\n`, or `\r\n`) is removed. The allowance never
 * applies to a nested `.gitattributes`, `info/attributes`, the setting or
 * a conditional include.
 */
export const AttributeAllowance = Schema.Struct({
  rootLines: Schema.Array(AllowedAttributeLine),
})
/**
 * Exact lines allowed in the root `.gitattributes`; see
 * {@link AttributeAllowance}.
 */
export type AttributeAllowance = typeof AttributeAllowance.Type

/** Waxwing's one root line, the only line the owner approved (decision M09). */
export const waxwingRootLine = "*.wxw linguist-language=Rust"

/**
 * The allowance a configuration may name (batch review B06): no line, or
 * Waxwing's line once. Any other line, or the line twice, fails to
 * decode; a generic allowance would need a separate owner ruling. The
 * target binding keeps it to the state directory it was bound with.
 */
export const ApprovedAttributeAllowance = Schema.Struct({
  rootLines: Schema.Union([
    Schema.Tuple(Tuple.make()),
    Schema.Tuple([Schema.Literal(waxwingRootLine)]),
  ]),
})
/**
 * An allowance a configuration may name; see
 * {@link ApprovedAttributeAllowance}.
 */
export type ApprovedAttributeAllowance = typeof ApprovedAttributeAllowance.Type

/** The allowance that permits no line: option A unchanged. */
export const noAttributeAllowance: AttributeAllowance = {
  rootLines: Arr.empty(),
}
