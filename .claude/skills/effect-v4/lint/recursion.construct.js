import ts from "typescript"
import { immutable, limit, symbol, unwrap } from "./recursion.model.js"
import { external } from "./recursion.boundaries.js"
import { resolve } from "./recursion.resolve.js"

/** @typedef {import("./recursion.model.js").Analysis} Analysis */

/** @param {Analysis} analysis @param {ts.Expression} reference */
const classTarget = (analysis, reference) => {
  let current = unwrap(reference)
  /** @type {Set<ts.Node>} */
  const visited = new Set()
  while (!visited.has(current)) {
    visited.add(current)
    if (ts.isClassExpression(current)) return current
    const identity = symbol(analysis, current)
    if (!identity || analysis.mutated.has(identity)) return undefined
    const declaration = identity.valueDeclaration
    if (!declaration) return undefined
    if (ts.isClassLike(declaration)) return declaration
    if (!ts.isVariableDeclaration(declaration) || !immutable(declaration) ||
        !declaration.initializer) return undefined
    current = unwrap(declaration.initializer)
  }
  return undefined
}

/** @param {Analysis} analysis @param {ts.NewExpression} invocation */
export const constructTargets = (analysis, invocation) => {
  const declaration = classTarget(analysis, invocation.expression)
  if (!declaration) {
    return resolve(analysis, invocation.expression, invocation, false).targets
  }
  if (declaration.getSourceFile() !== analysis.source) {
    external(analysis, declaration, invocation)
    return []
  }
  const targets = declaration.members.filter(ts.isConstructorDeclaration)
    .flatMap(member => {
      const target = analysis.nodes.get(member)
      return target ? [target] : []
    })
  if (!targets.length) limit(analysis, invocation, "implicit-constructor",
    "class has no explicit constructor")
  return targets
}
