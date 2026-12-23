import ts from "typescript"
import { limit, span, unwrap } from "./recursion.model.js"
import { resolve } from "./recursion.resolve.js"

/** @typedef {import("./recursion.model.js").Analysis} Analysis */
/** @typedef {import("./recursion.graph.js").Span} Span */
/** @typedef {{to: Span, site: Span, origin: Span}} Callback */
/** @typedef {{node: ts.Expression | ts.ObjectLiteralElementLike,
 * aliasSite?: Span, ancestors: Set<ts.Node>}} Reference */

/** @param {ts.BinaryExpression} expression */
const logical = expression =>
  [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken,
    ts.SyntaxKind.QuestionQuestionToken].includes(expression.operatorToken.kind)

/** @param {ts.Node} node */
const computed = node =>
  (ts.isPropertyAssignment(node) || ts.isMethodDeclaration(node) ||
    ts.isAccessor(node)) && ts.isComputedPropertyName(node.name)

/** @param {ts.Expression | ts.ObjectLiteralElementLike} node */
const operands = node => {
  if (ts.isConditionalExpression(node)) return [node.whenTrue, node.whenFalse]
  if (ts.isBinaryExpression(node) && logical(node)) {
    return [node.left, node.right]
  }
  if (ts.isArrayLiteralExpression(node)) return [...node.elements]
  if (ts.isObjectLiteralExpression(node)) return [...node.properties]
  if (ts.isPropertyAssignment(node)) return [node.initializer]
  return undefined
}

/** @param {Reference[]} work @param {Reference} reference
 * @param {readonly Reference["node"][]} nodes */
const enqueue = (work, reference, nodes) => {
  for (const node of nodes) work.push({ ...reference, node })
}

/** @param {Analysis} analysis @param {Reference} reference
 * @param {Reference[]} work @param {Callback[]} callbacks */
const referent = (analysis, reference, work, callbacks) => {
  const node = reference.node
  if (ts.isAccessor(node)) {
    limit(analysis, node, "field-accessor-dispatch", "accessor handler")
    return
  }
  const origin = span(node)
  const site = reference.aliasSite ?? origin
  const inline = analysis.nodes.get(node)
  if (inline) { callbacks.push({ to: inline, site, origin }); return }
  const expression = ts.isShorthandPropertyAssignment(node)
    ? node.name : node
  if (!ts.isExpression(expression)) return
  const resolved = resolve(analysis, expression, node, true)
  for (const to of resolved.targets) callbacks.push({ to, site, origin })
  if (!resolved.aggregate) return
  if (reference.ancestors.has(resolved.aggregate)) {
    limit(analysis, node, "stored-reference", "cyclic aggregate alias")
    return
  }
  work.push({ node: resolved.aggregate, aliasSite: site,
    ancestors: new Set([...reference.ancestors, resolved.aggregate]) })
}

/** @param {Analysis} analysis @param {Reference} reference
 * @param {Reference[]} work @param {Callback[]} callbacks */
const inspect = (analysis, reference, work, callbacks) => {
  const node = ts.isExpression(reference.node)
    ? unwrap(reference.node) : reference.node
  if (ts.isSpreadElement(node) || ts.isSpreadAssignment(node) ||
      computed(node)) {
    limit(analysis, node, "computed-alias", "spread or computed aggregate flow")
    return
  }
  const children = operands(node)
  if (children) enqueue(work, reference, children)
  else referent(analysis, { ...reference, node }, work, callbacks)
}

/** @param {Analysis} analysis
 * @param {readonly ts.Expression[]} argumentsList */
export const callbackTargets = (analysis, argumentsList) => {
  /** @type {Reference[]} */
  const work = argumentsList.map(node => ({ node, ancestors: new Set() }))
  /** @type {Callback[]} */
  const callbacks = []
  while (work.length) {
    const reference = work.pop()
    if (!reference) throw new Error("missing callback work item")
    inspect(analysis, reference, work, callbacks)
  }
  return callbacks
}
