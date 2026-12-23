// The no-restricted-syntax groups for control flow, collections, failures,
// asynchrony, parsing, nullish values and native collections.
import { message } from "./eslint.rules.message.js"

export const loops = [
  message("ForStatement", "Use Array.map / filter / Effect.forEach, not for."),
  message(
    "ForInStatement",
    "Use Record.keys / Record.toEntries, not for...in.",
  ),
  message("ForOfStatement", "Use Array.map / Effect.forEach, not for...of."),
  message("WhileStatement", "Replace while with a stack-safe combinator."),
  message(
    "DoWhileStatement",
    "Replace do...while with a stack-safe combinator.",
  ),
]

export const collections = [
  message(
    "MemberExpression[computed=true][property.type='Literal']" +
      "[property.value=0]",
    "Use Array.head (returns Option) instead of array[0].",
  ),
  message(
    "CallExpression[callee.property.name='push']",
    "Use Array.append / Array.appendAll instead of .push().",
  ),
  message(
    "MemberExpression[property.name='length']:not(CallExpression > .callee)",
    "Use Array.isReadonlyArrayEmpty / Array.isReadonlyArrayNonEmpty / " +
      "Array.length.",
  ),
]

export const failures = [
  message("TryStatement", "Use Effect.try / Effect.catchTag, not try/catch."),
  message("ThrowStatement", "Use Effect.fail with a tagged error, not throw."),
  message(
    "BinaryExpression[operator='instanceof']",
    "Use Match.tag or Schema.is, not instanceof.",
  ),
  message(
    "MemberExpression[property.name='_tag']",
    "Do not read _tag; use Match.tag or a guard such as Schema.is.",
  ),
  message(
    "BinaryExpression[operator='in'][left.value='_tag']",
    "Do not test for _tag; use Match.tag or a guard such as Schema.is.",
  ),
]

/** The asynchrony bans other than the ban on `await`. */
export const asynchronyExceptAwait = [
  message("NewExpression[callee.name='Promise']", "No Promise in core code."),
  message(
    "MemberExpression[object.name='Promise']",
    "No Promise in core code.",
  ),
  message(
    "TSTypeReference[typeName.name='Promise']",
    "No Promise in core code.",
  ),
  message("FunctionDeclaration[async=true]", "No async function in core code."),
  message("FunctionExpression[async=true]", "No async function in core code."),
  message(
    "ArrowFunctionExpression[async=true]",
    "No async function in core code.",
  ),
]

export const asynchrony = [
  ...asynchronyExceptAwait,
  message("AwaitExpression", "No await in core code."),
]

export const parsing = [
  message(
    "MemberExpression[object.name='JSON']",
    "JSON.parse and JSON.stringify throw; use Schema.fromJsonString.",
  ),
]

export const nullish = [
  message(
    "BinaryExpression[operator=/^[!=]==?$/]:matches(" +
      "[left.type='Identifier'][left.name='undefined'], " +
      "[right.type='Identifier'][right.name='undefined'])",
    "Comparing with undefined: use Option.fromNullishOr where the value " +
      "enters core, then Option.match.",
  ),
  message(
    "BinaryExpression[operator=/^[!=]==?$/]:matches([left.type='Literal']" +
      "[left.raw='null'], [right.type='Literal'][right.raw='null'])",
    "Comparing with null: use Option.fromNullishOr where the value enters " +
      "core, then Option.match.",
  ),
  message(
    "BinaryExpression[operator=/^[!=]==?$/] > " +
      "UnaryExpression[operator='typeof']",
    "typeof comparisons: use Option.fromNullishOr or a Predicate guard " +
      "such as Predicate.isString.",
  ),
  message(
    "LogicalExpression[operator='??']",
    "?? on a nullable value: use Option.getOrElse, or Combiner/Reducer for " +
      "a merge.",
  ),
  message(
    "ChainExpression",
    "Optional chaining on a nullable value: use Option.map / Option.flatMap.",
  ),
]

export const nativeCollections = [
  message(
    "NewExpression[callee.name=/^(Set|Map|WeakSet|WeakMap)$/]",
    "Native Set and Map are mutable; use HashSet / HashMap, or Array.dedupe.",
  ),
]
