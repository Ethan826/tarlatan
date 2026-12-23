import ts from "typescript"
import { callable, children, limit, modifier, span } from "./recursion.model.js"

/** @typedef {import("./recursion.model.js").Analysis} Analysis */
/** @typedef {import("./recursion.model.js").Region} Region */
/** @typedef {import("./recursion.model.js").Callable} Callable */

/** @param {ts.Node} node */
const nonExecutable = node =>
  (ts.isTypeNode(node) && !ts.isExpressionWithTypeArguments(node)) ||
  ts.isInterfaceDeclaration(node) ||
  ts.isTypeAliasDeclaration(node) || ts.isImportDeclaration(node) ||
  ts.isExportDeclaration(node) ||
  modifier(node, ts.SyntaxKind.DeclareKeyword)

/** @param {ts.Node} node */
const declarationEvaluation = node =>
  ts.isDecorator(node) || ts.isComputedPropertyName(node)

/** @param {Region[]} work @param {ts.ParameterDeclaration} parameter
 * @param {Region} enclosing @param {Region["from"]} from */
const parameterRegions = (work, parameter, enclosing, from) => {
  for (const child of children(parameter)) {
    if (ts.isDecorator(child)) work.push({ ...enclosing, node: child })
    else work.push({ node: child, from })
  }
}

/** @param {Region[]} work @param {Callable} node
 * @param {Region} enclosing */
const callableRegions = (work, node, enclosing) => {
  const from = span(node)
  for (const child of children(node)) {
    if (declarationEvaluation(child)) work.push({ ...enclosing, node: child })
    else if (ts.isParameter(child)) {
      parameterRegions(work, child, enclosing, from)
    } else if (child === node.body) {
      work.push({ node: child, from })
    }
  }
}

/** @param {Analysis} analysis @param {Region[]} work
 * @param {ts.PropertyDeclaration} node @param {Region} region */
const fieldRegions = (analysis, work, node, region) => {
  for (const child of children(node)) {
    if (declarationEvaluation(child)) work.push({ ...region, node: child })
  }
  if (!node.initializer || !ts.isClassLike(node.parent)) return
  if (modifier(node, ts.SyntaxKind.StaticKeyword)) {
    work.push({ ...region, node: node.initializer })
    return
  }
  const constructor = node.parent.members.find(member =>
    ts.isConstructorDeclaration(member) && callable(member))
  if (!constructor) {
    limit(analysis, node.initializer, "implicit-constructor",
      "instance field initializer without explicit constructor")
  }
  work.push({ node: node.initializer,
    from: constructor ? span(constructor) : region.from,
    implicit: !constructor })
}

/** @param {Analysis} analysis @param {Region[]} work
 * @param {Region} region */
const descend = (analysis, work, region) => {
  const { node } = region
  if (callable(node)) {
    analysis.nodes.set(node, span(node))
    callableRegions(work, node, region)
    return
  }
  if (ts.isClassLike(node)) analysis.classes.push(node)
  if (ts.isPropertyDeclaration(node)) {
    fieldRegions(analysis, work, node, region)
    return
  }
  if (ts.isExpressionWithTypeArguments(node)) {
    work.push({ ...region, node: node.expression })
    return
  }
  for (const child of children(node)) work.push({ ...region, node: child })
}

/** @param {Analysis} analysis */
export const scan = analysis => {
  /** @type {Region[]} */
  const work = [{ node: analysis.source, from: "module" }]
  /** @type {Region[]} */
  const sites = []
  if (analysis.source.isDeclarationFile) return sites
  while (work.length) {
    const region = work.pop()
    if (!region) throw new Error("missing AST work item")
    const { node } = region
    if (nonExecutable(node)) continue
    if (ts.isExpression(node) || ts.isDecorator(node)) sites.push(region)
    descend(analysis, work, region)
  }
  return sites
}
