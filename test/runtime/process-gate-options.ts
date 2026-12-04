// The process gate's syntax rules, split from process-gate-calls.ts, which
// re-exports every name this file had there: the modules a node imports, the
// process calls and whether one runs git, and the properties of a call's
// options object (`env`, the signaling options, and spreads or computed keys
// the gate cannot read).

import ts from "typescript"

/** The calls that start a process and take an options object third. */
const processCalls = ["execFile", "spawn"]

/** The string a module specifier or call argument names, if it is a literal. */
export const literalText = (node: ts.Node | undefined) =>
  node !== undefined && ts.isStringLiteralLike(node) ? [node.text] : []

/** Module names a node imports, re-exports, `import()`s or `require()`s. */
export const importedBy = (node: ts.Node): ReadonlyArray<string> => {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
    return literalText(node.moduleSpecifier)
  if (
    ts.isImportEqualsDeclaration(node) &&
    ts.isExternalModuleReference(node.moduleReference)
  )
    return literalText(node.moduleReference.expression)
  if (ts.isCallExpression(node)) {
    const dynamic = node.expression.kind === ts.SyntaxKind.ImportKeyword
    const required =
      ts.isIdentifier(node.expression) && node.expression.text === "require"
    return dynamic || required ? literalText(node.arguments[0]) : []
  }
  return []
}

/** The name of a process call (`execFile` or `spawn`) by identifier, if the
 * call is one. */
export const processCallName = (
  node: ts.CallExpression,
): ReadonlyArray<string> =>
  ts.isIdentifier(node.expression) &&
  processCalls.includes(node.expression.text)
    ? [node.expression.text]
    : []

/** Whether a process call's program (first argument) is the literal "git". */
export const runsGit = (node: ts.CallExpression) =>
  processCallName(node).length > 0 &&
  literalText(node.arguments[0]).includes("git")

/**
 * The name of an options property, written (`env: value`) or shorthand
 * (`env`), under a name that is an identifier or a string literal
 * (`"env": value`); none for any other property. Every options rule,
 * remove-tree.ts's empty environment included (dogfood-16, review I1),
 * reads names this way.
 */
export const optionNameOf = (
  property: ts.ObjectLiteralElementLike,
): ReadonlyArray<string> =>
  (ts.isPropertyAssignment(property) ||
    ts.isShorthandPropertyAssignment(property)) &&
  (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))
    ? [property.name.text]
    : []

/** The names of an options object's own named properties, written or shorthand.
 * */
const propertyNames = (
  options: ts.ObjectLiteralExpression,
): ReadonlyArray<string> => options.properties.flatMap(optionNameOf)

/** A process call's options object (third argument), when it is written as an
 * object literal. */
export const optionsOf = (
  node: ts.CallExpression,
): ReadonlyArray<ts.ObjectLiteralExpression> => {
  const options = node.arguments[2]
  return options !== undefined && ts.isObjectLiteralExpression(options)
    ? [options]
    : []
}

/** Whether a process call's options object (third argument) has no `env`
 * property. */
export const isProcessCallWithoutEnv = (node: ts.CallExpression) =>
  !optionsOf(node).some((options) => propertyNames(options).includes("env"))

/**
 * The options that bound or time a child and then signal it (dogfood-15,
 * owner ruling 4): `maxBuffer` kills a child past its output bound,
 * `timeout` one past its time, and `killSignal` names the signal either
 * sends. No process start may pass them.
 */
const signalingOptions = ["maxBuffer", "timeout", "killSignal"]

/** The signaling options a process call's options object names. */
export const signalingOptionsOf = (
  node: ts.CallExpression,
): ReadonlyArray<string> =>
  optionsOf(node).flatMap((options) =>
    propertyNames(options).filter((name) => signalingOptions.includes(name)),
  )

/**
 * Whether an options property is a plain one the gate can read: written
 * (`env: value`) or shorthand (`env`), under a name that is an identifier
 * or a string literal.
 */
const isPlainOption = (property: ts.ObjectLiteralElementLike) =>
  optionNameOf(property).length > 0

/**
 * Whether a process call's options object holds anything but plain
 * properties (dogfood-15, owner ruling 4, and review F1): a spread, a
 * computed key, a getter, a setter or a method. `{ ...opts, env }` has an
 * `env` but may carry anything else, a signaling option included, past the
 * gate, and `{ env, get timeout() { ... } }` names `timeout` where
 * {@link propertyNames} does not look.
 */
export const hasOpaqueOption = (node: ts.CallExpression) =>
  optionsOf(node).some((options) => !options.properties.every(isPlainOption))
