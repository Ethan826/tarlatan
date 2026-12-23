import ts from "typescript"
import {
  declarations, immutable, limit, symbol, unwrap,
} from "./recursion.model.js"
import { virtualTargets } from "./recursion.dispatch.js"

/** @typedef {import("./recursion.model.js").Analysis} Analysis */

/** Trace local immutable aliases to the actual object literal, even when a
 * contextual type exposes only a signature.
 * @param {Analysis} analysis @param {ts.Expression} receiver */
export const literalReceiver = (analysis, receiver) => {
  let current = unwrap(receiver)
  /** @type {Set<ts.Declaration>} */
  const visited = new Set()
  while (ts.isIdentifier(current)) {
    const identity = symbol(analysis, current)
    if (identity && analysis.mutated.has(identity)) return undefined
    const declaration = identity?.valueDeclaration
    if (!declaration || visited.has(declaration) ||
        declaration.getSourceFile() !== analysis.source ||
        !ts.isVariableDeclaration(declaration) || !immutable(declaration) ||
        !declaration.initializer) return undefined
    visited.add(declaration)
    current = unwrap(declaration.initializer)
  }
  return ts.isObjectLiteralExpression(current) ? current : undefined
}

/** @param {ts.Expression} receiver
 * @param {readonly ts.Declaration[]} selected */
const objectThis = (receiver, selected) => {
  if (receiver.kind !== ts.SyntaxKind.ThisKeyword) return false
  let current = receiver.parent
  while (current) {
    if (ts.isObjectLiteralExpression(current)) {
      return selected.some(declaration => declaration.parent === current)
    }
    if (ts.isFunctionDeclaration(current) || ts.isFunctionExpression(current) ||
        ts.isClassLike(current)) return false
    current = current.parent
  }
  return false
}

/** @param {ts.ObjectLiteralElementLike} property */
const ambiguous = property =>
  ts.isSpreadAssignment(property) ||
  (property.name !== undefined && ts.isComputedPropertyName(property.name))

/** @param {Analysis} analysis @param {ts.ObjectLiteralExpression} literal
 * @param {string} name @param {ts.Node} site */
const literalMember = (analysis, literal, name, site) => {
  if (literal.properties.some(ambiguous)) {
    limit(analysis, site, "computed-alias", "spread or computed member flow")
    return undefined
  }
  const matches = literal.properties.filter(property =>
    property.name && (ts.isIdentifier(property.name) ||
      ts.isStringLiteral(property.name) || ts.isNumericLiteral(property.name))
      && property.name.text === name)
  if (matches.length === 1) return matches
  if (matches.length > 1) {
    limit(analysis, site, "stored-reference", "ambiguous object member")
    return undefined
  }
  return []
}

/** @param {Analysis} analysis @param {ts.Expression} expression
 * @param {ts.Node} site */
export const propertyDeclarations = (analysis, expression, site) => {
  const selected = declarations(analysis, expression)
  if (!ts.isPropertyAccessExpression(expression)) return selected
  const receiver = expression.expression
  const literal = ts.isIdentifier(unwrap(receiver))
    ? literalReceiver(analysis, receiver) : undefined
  if (literal) {
    const members = literalMember(
      analysis, literal, expression.name.text, site)
    if (!members || members.length || !selected.length) return members
    if (selected.every(value => value.getSourceFile() !== analysis.source)) {
      return selected
    }
    limit(analysis, site, "stored-reference", "absent literal member")
    return undefined
  }
  if (selected.some(value => ts.isObjectLiteralExpression(value.parent)) &&
      !objectThis(receiver, selected)) {
    limit(analysis, site, "stored-reference", "arbitrary object receiver")
    return undefined
  }
  return virtualTargets(analysis, expression, site, selected)
}
