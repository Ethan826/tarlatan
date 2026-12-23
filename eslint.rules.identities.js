// Copied from .claude/skills/effect-v4/lint/eslint.rules.js, buildConfig.
// The Array module is also imported as Arr in tarlatan.
import { message } from "./eslint.rules.message.js"

const foldModules = "/^(Array|Iterable|Arr)$/"
const arrayModules = "/^(Array|Arr)$/"
const foldCall =
  "CallExpression[callee.type='MemberExpression']" +
  "[callee.property.name=/^(reduce|reduceRight)$/]"
const moduleFold = `${foldCall}[callee.object.name=${foldModules}]`
const foldSeed = [
  `${foldCall}:not([callee.object.name=${foldModules}])` +
    "[arguments.length=2] > .arguments:nth-child(2)",
  `${moduleFold}[arguments.length=3] > .arguments:nth-child(2)`,
  `${moduleFold}[arguments.length=2] > .arguments:nth-child(1)`,
].join(", ")
const emptyString =
  ":matches(Literal[value=''], " +
  "TemplateLiteral[expressions.length=0][quasis.0.value.raw=''])"
const emptyArray = "ArrayExpression[elements.length=0]"
const identitySeed = [
  "Literal[value=0][value=type(number)]",
  "Literal[value=1][value=type(number)]",
  "Literal[value=true][value=type(boolean)]",
  "Literal[value=false][value=type(boolean)]",
  emptyString,
  emptyArray,
  "ObjectExpression[properties.length=0]",
].join(", ")
const emptinessTest =
  "BinaryExpression[operator=/^[!=]==?$/] > :matches(.left, .right)"
const joinCall =
  "CallExpression[callee.type='MemberExpression'][callee.property.name='join']"
const joinSeparator = [
  `${joinCall}:not([callee.object.name=${arrayModules}])` +
    "[arguments.length=1] > .arguments:nth-child(1)",
  `${joinCall}[callee.object.name=${arrayModules}]` +
    "[arguments.length=2] > .arguments:nth-child(2)",
  `${joinCall}[callee.object.name=${arrayModules}]` +
    "[arguments.length=1] > .arguments:nth-child(1)",
].join(", ")
const conditionalBranch =
  "ConditionalExpression > :matches(.consequent, .alternate)"
const nullishFallback = "LogicalExpression[operator='??'] > .right"

// Enabled in dogfood-49c2.
export const emptyArrayIdentity = message(
  `${emptyArray}:not(${foldSeed})`,
  "Use Arr.empty() (the Array module or its configured alias).",
)

export const stringAndSeedIdentities = [
  message(
    `:matches(${identitySeed}):matches(${foldSeed})`,
    "Use the reducer's combineAll (such as Number.ReducerSum or " +
      "Number.ReducerMax), or a named seed fixed by the domain.",
  ),
  message(
    `${emptyString}:matches(${emptinessTest})`,
    "Use String.isEmpty or String.isNonEmpty.",
  ),
  message(
    `${emptyString}:matches(${joinSeparator})`,
    "Use String.ReducerConcat.combineAll.",
  ),
  message(
    `${emptyString}:matches(${conditionalBranch})`,
    "Use Boolean.match with String.empty.",
  ),
  message(
    `${emptyString}:matches(${nullishFallback})`,
    "Use an Option, or String.empty.",
  ),
  message(
    `${emptyString}:not(TSLiteralType > .literal, ` +
      ":matches(TSPropertySignature, TSMethodSignature) > .key, " +
      `${foldSeed}, ${emptinessTest}, ${joinSeparator}, ` +
      `${conditionalBranch}, ${nullishFallback})`,
    "Use String.empty.",
  ),
]
