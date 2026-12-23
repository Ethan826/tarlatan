import ts from "typescript"
import { immutable, limit, symbol, unwrap } from "./recursion.model.js"

/** @typedef {import("./recursion.model.js").Analysis} Analysis */
/** @typedef {import("./recursion.model.js").Region} Region */

/** @param {ts.Node} node */
const assignmentTarget = node => {
  if (ts.isBinaryExpression(node) &&
      node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
      node.operatorToken.kind <= ts.SyntaxKind.LastAssignment) return node.left
  if (ts.isPostfixUnaryExpression(node) ||
      (ts.isPrefixUnaryExpression(node) &&
        (node.operator === ts.SyntaxKind.PlusPlusToken ||
         node.operator === ts.SyntaxKind.MinusMinusToken))) return node.operand
  if (ts.isDeleteExpression(node)) return node.expression
  return undefined
}

/** @param {Analysis} analysis @param {ts.Expression} target */
const mark = (analysis, target) => {
  const work = [target]
  /** @type {Set<ts.Expression>} */
  const visited = new Set()
  while (work.length) {
    const expression = work.pop()
    if (!expression) throw new Error("missing mutation target")
    const node = unwrap(expression)
    if (visited.has(node)) continue
    visited.add(node)
    const identity = symbol(analysis, node)
    const binding = identity?.valueDeclaration
    if (identity && (node === target || !binding || !ts.isClassLike(binding))) {
      analysis.mutated.add(identity)
    }
    if (binding && ts.isVariableDeclaration(binding) && immutable(binding) &&
        binding.initializer) work.push(binding.initializer)
    if (ts.isPropertyAccessExpression(node) ||
        ts.isElementAccessExpression(node)) {
      work.push(node.expression)
    }
  }
}

/** @param {Analysis} analysis @param {Region[]} sites */
export const inventoryMutations = (analysis, sites) => {
  for (const { node } of sites) {
    const target = assignmentTarget(node)
    if (!target) continue
    mark(analysis, target)
    if (ts.isElementAccessExpression(target)) {
      limit(analysis, node, "computed-alias", "computed mutation target")
    }
    if (target.getText().split(".").includes("prototype")) {
      limit(analysis, node, "prototype-mutation", "prototype write")
    }
  }
}
