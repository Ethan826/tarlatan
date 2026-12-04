// The process gate's rules on how a module reaches and calls a process
// function (plan B11b; dogfood-15, owner rulings 1 and 4, and its review
// F1), split from process-gate-scan.ts, which combines them with the
// import policy and the global rules. Each rule reads one syntax-tree node
// and returns its findings; none reads a module's path.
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

/** The name of a process call (`execFile` or `spawn`) by identifier, if the call is one. */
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

/** The names of an options object's own named properties, written or shorthand. */
const propertyNames = (
  options: ts.ObjectLiteralExpression,
): ReadonlyArray<string> => options.properties.flatMap(optionNameOf)

/** A process call's options object (third argument), when it is written as an object literal. */
export const optionsOf = (
  node: ts.CallExpression,
): ReadonlyArray<ts.ObjectLiteralExpression> => {
  const options = node.arguments[2]
  return options !== undefined && ts.isObjectLiteralExpression(options)
    ? [options]
    : []
}

/** Whether a process call's options object (third argument) has no `env` property. */
const isProcessCallWithoutEnv = (node: ts.CallExpression) =>
  !optionsOf(node).some((options) => propertyNames(options).includes("env"))

/**
 * The options that bound or time a child and then signal it (dogfood-15,
 * owner ruling 4): `maxBuffer` kills a child past its output bound,
 * `timeout` one past its time, and `killSignal` names the signal either
 * sends. No process start may pass them.
 */
const signalingOptions = ["maxBuffer", "timeout", "killSignal"]

/** The signaling options a process call's options object names. */
const signalingOptionsOf = (node: ts.CallExpression): ReadonlyArray<string> =>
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
const hasOpaqueOption = (node: ts.CallExpression) =>
  optionsOf(node).some((options) => !options.properties.every(isPlainOption))

/** The process modules a module may bind `spawn` from: `node:child_process` under either name. */
const childProcessModules = ["node:child_process", "child_process"]

/** Whether an import specifier is a value import of `spawn` under its own name, or a type-only one. */
const isSpawnOrType = (element: ts.ImportSpecifier) =>
  element.isTypeOnly ||
  (element.propertyName === undefined && element.name.text === "spawn")

/**
 * Whether a node binds `node:child_process` in the one form the gate
 * allows (dogfood-15 review F1, coordinator's note): an import declaration
 * whose clause is type-only, or holds no default binding and only named
 * specifiers that are `spawn` itself, unaliased, or type-only.
 */
const isNamedSpawnImport = (node: ts.Node) => {
  if (!ts.isImportDeclaration(node) || node.importClause === undefined)
    return false
  const clause = node.importClause
  if (clause.phaseModifier === ts.SyntaxKind.TypeKeyword) return true
  return (
    clause.name === undefined &&
    clause.namedBindings !== undefined &&
    ts.isNamedImports(clause.namedBindings) &&
    clause.namedBindings.elements.every(isSpawnOrType)
  )
}

/**
 * The finding for a node that binds `node:child_process` (or
 * `child_process`) a module may import, in any other form than
 * {@link isNamedSpawnImport}: a namespace or default import, an aliased or
 * other named import, a bare import, a re-export, an `import()` or a
 * `require`. Every one of them could reach `spawn` or `execFile` where the
 * gate does not read the call. A module the policy does not let import it
 * already fails with "imports".
 */
export const bindingFindings = (
  node: ts.Node,
  permitted: ReadonlyArray<string>,
): ReadonlyArray<string> =>
  importedBy(node)
    .filter(
      (name) =>
        childProcessModules.includes(name) &&
        permitted.includes(name) &&
        !isNamedSpawnImport(node),
    )
    .map((name) => `binds ${name} other than as a named spawn import`)

/** The process functions a property access or element access may not reach. */
const processMembers = ["execFile", "spawn"]

/** The member a property or element access names, when it is written out: `x.spawn` or `x["spawn"]`. */
const memberName = (node: ts.Node): ReadonlyArray<string> => {
  if (ts.isPropertyAccessExpression(node)) return [node.name.text]
  if (ts.isElementAccessExpression(node))
    return literalText(node.argumentExpression)
  return []
}

/**
 * The finding for `x.spawn`, `x["execFile"]` and the like, called or not
 * (review F1): a process function reached through an object, such as a
 * namespace, escapes the options rules, which read only a direct call.
 */
export const memberFindings = (node: ts.Node): ReadonlyArray<string> =>
  memberName(node)
    .filter((name) => processMembers.includes(name))
    .map((name) => `reaches ${name} as a property`)

/**
 * Whether an identifier named `spawn` stands where the gate allows it: as
 * the callee of a call it reads, as the local name in an import specifier,
 * in a re-export from another module (which the importing module's own
 * rules then cover), as a property or member name, or as the name of a
 * function signature without a body, such as the ambient declaration in
 * node-child-process.d.ts.
 */
const isAllowedSpawnName = (node: ts.Identifier) => {
  const parent = node.parent
  if (ts.isCallExpression(parent) && parent.expression === node) return true
  if (ts.isImportSpecifier(parent) && parent.name === node) return true
  if (
    ts.isExportSpecifier(parent) &&
    parent.parent.parent.moduleSpecifier !== undefined
  )
    return true
  if (
    (ts.isPropertyAccessExpression(parent) ||
      ts.isPropertySignature(parent) ||
      ts.isMethodSignature(parent) ||
      ts.isPropertyAssignment(parent)) &&
    parent.name === node
  )
    return true
  return (
    ts.isFunctionDeclaration(parent) &&
    parent.name === node &&
    parent.body === undefined
  )
}

/**
 * The finding for any other use of the name `spawn` (review F1):
 * `const run = spawn`, `spawn` passed on, wrapped in parentheses, or a
 * parameter or local of that name, any of which would carry a call past
 * the options rules.
 */
export const spawnNameFindings = (node: ts.Node): ReadonlyArray<string> =>
  ts.isIdentifier(node) && node.text === "spawn" && !isAllowedSpawnName(node)
    ? ["references spawn other than by calling it"]
    : []

/** The name a binding or import specifier takes from its source, when it is written out. */
const sourceName = (name: ts.Node | undefined): ReadonlyArray<string> =>
  name !== undefined && (ts.isIdentifier(name) || ts.isStringLiteral(name))
    ? [name.text]
    : []

/**
 * Whether a node imports, re-exports or destructures a binding named
 * `execFile`, under any local name (dogfood-15, owner ruling 1: no module
 * in src/ uses it): `import { execFile as run }`, `export { execFile }`,
 * or `const { execFile: run } = await import(...)`.
 */
export const importsExecFile = (node: ts.Node) =>
  (ts.isImportSpecifier(node) ||
    ts.isExportSpecifier(node) ||
    ts.isBindingElement(node)) &&
  sourceName(node.propertyName ?? node.name).includes("execFile")

/** An expression with any parentheses around it removed: `((execFile))` is `execFile`. */
const unparenthesized = (node: ts.Expression): ts.Expression =>
  ts.isParenthesizedExpression(node) ? unparenthesized(node.expression) : node

/**
 * Whether a call is `execFile(...)`, `<anything>.execFile(...)` or
 * `<anything>["execFile"](...)`, its callee in parentheses or not
 * (dogfood-15 review 3, F2): `(execFile)(...)` calls it as surely.
 */
const callsExecFile = (node: ts.CallExpression) => {
  const callee = unparenthesized(node.expression)
  return (
    (ts.isIdentifier(callee) && callee.text === "execFile") ||
    memberName(callee).includes("execFile")
  )
}

/** The findings of one call: `execFile` at all, then each rule on a process call's options. */
export const callFindings = (
  node: ts.CallExpression,
): ReadonlyArray<string> => [
  ...(callsExecFile(node) ? ["calls execFile"] : []),
  ...processCallName(node).flatMap((name) => [
    ...(isProcessCallWithoutEnv(node) ? [`${name} without env`] : []),
    ...signalingOptionsOf(node).map((option) => `${name} with ${option}`),
    ...(hasOpaqueOption(node)
      ? [`${name} options with a spread, computed key, getter or method`]
      : []),
  ]),
]
