import ts from "typescript"
import { declarations, limit, symbol, unresolved } from "./recursion.model.js"
import { receiverTypes } from "./recursion.dispatch.js"
import { literalReceiver } from "./recursion.receivers.js"

/** @typedef {import("./recursion.model.js").Analysis} Analysis */

/** @param {Analysis} analysis @param {ts.Node} declaration
 * @param {ts.Node} site */
export const external = (analysis, declaration, site) => {
  const file = declaration.getSourceFile()
  if (analysis.program.isSourceFileFromExternalLibrary(file) ||
      analysis.program.isSourceFileDefaultLibrary(file)) {
    limit(analysis, site, "library", "external library call")
  } else {
    limit(analysis, site, "project-other-module", "call outside local module")
  }
}

/** @param {Analysis} analysis @param {ts.Expression} receiver */
const libraryReceiver = (analysis, receiver) => {
  const type = analysis.checker.getNonNullableType(
    analysis.checker.getTypeAtLocation(receiver))
  const declared = type.getSymbol()?.getDeclarations() ?? []
  return declared.length > 0 && declared.every(declaration => {
    const file = declaration.getSourceFile()
    return analysis.program.isSourceFileDefaultLibrary(file) ||
      analysis.program.isSourceFileFromExternalLibrary(file)
  })
}

/** @param {Analysis} analysis
 * @param {ts.PropertyAccessExpression} expression @param {ts.Node} site */
const missingMember = (analysis, expression, site) => {
  const receiver = declarations(analysis, expression.expression)[0]
  if (libraryReceiver(analysis, expression.expression)) {
    limit(analysis, site, "unresolved-external-flow",
      "unresolved library receiver member")
  } else if (receiver && receiver.getSourceFile() !== analysis.source) {
    external(analysis, receiver, site)
  } else if (literalReceiver(analysis, expression.expression) ||
    [...receiverTypes(analysis, expression.expression)].some(declaration =>
      declaration.getSourceFile() === analysis.source &&
      ts.isClassLike(declaration))) {
    unresolved(analysis, site)
  } else {
    limit(analysis, site, "unresolved-external-flow", "unresolved receiver")
  }
}

/** @param {Analysis} analysis @param {ts.Expression} expression
 * @param {ts.Node} site @param {boolean} callback */
export const missing = (analysis, expression, site, callback) => {
  if (callback) return
  if (ts.isIdentifier(expression)) {
    const identity = analysis.checker.getSymbolAtLocation(expression)
    if (identity && (identity.flags & ts.SymbolFlags.Alias)) {
      limit(analysis, site, "unresolved-external-flow",
        "unresolved imported target")
    } else unresolved(analysis, site)
  } else if (ts.isPropertyAccessExpression(expression)) {
    missingMember(analysis, expression, site)
  } else {
    limit(analysis, site, "unsupported-dispatch",
      "unsupported invocation target")
  }
}

/** @param {Analysis} analysis
 * @param {ts.PropertyAccessExpression} expression */
const functionHelper = (analysis, expression) =>
  ["call", "apply", "bind"].includes(expression.name.text) &&
  declarations(analysis, expression).some(declaration =>
    ts.isInterfaceDeclaration(declaration.parent) &&
    ["Function", "CallableFunction", "NewableFunction"].includes(
      declaration.parent.name.text) &&
    analysis.program.isSourceFileDefaultLibrary(declaration.getSourceFile()))

/** @param {Analysis} analysis @param {ts.Expression} expression */
const reflection = (analysis, expression) => {
  const receiver = ts.isPropertyAccessExpression(expression)
    ? expression.expression : expression
  const identity = symbol(analysis, receiver)
  const objectReflection = identity?.name === "Object" &&
    ts.isPropertyAccessExpression(expression) &&
    ["defineProperty", "defineProperties", "setPrototypeOf", "getPrototypeOf",
      "create", "getOwnPropertyDescriptor"].includes(expression.name.text)
  return identity !== undefined &&
    (objectReflection || ["Reflect", "eval", "Function", "Proxy"]
      .includes(identity.name)) &&
    (identity.declarations ?? []).some(declaration =>
      analysis.program.isSourceFileDefaultLibrary(declaration.getSourceFile()))
}

/** @param {Analysis} analysis @param {ts.Expression} expression
 * @param {ts.Node} site */
export const special = (analysis, expression, site) => {
  if (ts.isCallExpression(expression)) {
    limit(analysis, site, "returned-callable", "returned callable invocation")
  } else if (ts.isElementAccessExpression(expression)) {
    limit(analysis, site, "computed-alias", "computed target name")
  } else if (reflection(analysis, expression)) {
    limit(analysis, site, "reflection", "reflective invocation")
    if (ts.isPropertyAccessExpression(expression) &&
        expression.name.text === "setPrototypeOf") {
      limit(analysis, site, "prototype-mutation", "reflective prototype write")
    }
  } else if (ts.isPropertyAccessExpression(expression) &&
      functionHelper(analysis, expression)) {
    limit(analysis, site, "call-apply-bind", "unsupported indirect invocation")
  } else if (expression.kind === ts.SyntaxKind.SuperKeyword) {
    limit(analysis, site, "implicit-constructor",
      "super constructor invocation")
  } else return false
  return true
}
