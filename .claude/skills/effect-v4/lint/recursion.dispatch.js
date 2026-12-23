import ts from "typescript"
import { declarations, limit, modifier, symbol } from "./recursion.model.js"

/** @typedef {import("./recursion.model.js").Analysis} Analysis */
/** @typedef {ts.ClassLikeDeclaration | ts.InterfaceDeclaration} Nominal */

/** @param {ts.Node} node @returns {node is Nominal} */
const nominal = node => ts.isClassLike(node) || ts.isInterfaceDeclaration(node)

/** @param {Analysis} analysis @param {Nominal} declaration */
const parents = (analysis, declaration) =>
  (declaration.heritageClauses ?? []).flatMap(clause =>
    clause.types.flatMap(type =>
      [...declarations(analysis, type.expression),
        ...(analysis.checker.getTypeAtLocation(type).getSymbol()
          ?.getDeclarations() ?? [])].filter(nominal)))

/** @param {Analysis} analysis @param {Nominal} candidate
 * @param {Set<Nominal>} roots */
const descends = (analysis, candidate, roots) => {
  /** @type {Nominal[]} */
  const work = [candidate]
  /** @type {Set<Nominal>} */
  const visited = new Set()
  while (work.length) {
    const current = work.pop()
    if (!current) throw new Error("missing heritage declaration")
    if (roots.has(current)) return true
    if (visited.has(current)) continue
    visited.add(current)
    work.push(...parents(analysis, current))
  }
  return false
}

/** @param {Analysis} analysis @param {ts.Expression} receiver */
export const receiverTypes = (analysis, receiver) => {
  const type = analysis.checker.getNonNullableType(
    analysis.checker.getTypeAtLocation(receiver))
  const types = type.isUnionOrIntersection() ? type.types : [type]
  const roots = new Set(types.flatMap(member => {
    const resolved = analysis.checker.getBaseConstraintOfType(member) ?? member
    return resolved.getSymbol()?.getDeclarations()?.filter(nominal) ?? []
  }))
  if (receiver.kind === ts.SyntaxKind.ThisKeyword && !roots.size) {
    let enclosing = receiver.parent
    while (enclosing) {
      if (ts.isClassLike(enclosing)) { roots.add(enclosing); break }
      if (ts.isFunctionDeclaration(enclosing) ||
          ts.isFunctionExpression(enclosing)) break
      enclosing = enclosing.parent
    }
  }
  return roots
}

/** @param {Analysis} analysis @param {ts.ClassLikeDeclaration} candidate
 * @param {string} name @param {boolean} staticSide */
const implementation = (analysis, candidate, name, staticSide) => {
  const checker = analysis.checker
  const identity = candidate.name ? symbol(analysis, candidate.name)
    : checker.getTypeAtLocation(candidate).getSymbol()
  const type = !identity ? checker.getTypeAtLocation(candidate)
    : staticSide ? checker.getTypeOfSymbolAtLocation(identity, candidate)
      : checker.getDeclaredTypeOfSymbol(identity)
  return checker.getPropertyOfType(type, name)?.getDeclarations() ?? []
}

/** @param {Analysis} analysis @param {ts.Expression} receiver
 * @param {ts.Node} site @param {Set<Nominal>} roots */
const virtualLimits = (analysis, receiver, site, roots) => {
  if (ts.isCallExpression(receiver) || ts.isElementAccessExpression(receiver)) {
    limit(analysis, site, "stored-reference", "arbitrary class receiver flow")
  }
  limit(analysis, site, "open-virtual-dispatch",
    "additional virtual targets may exist")
  if ([...roots].some(ts.isInterfaceDeclaration)) {
    limit(analysis, site, "structural-implementation",
      "structural implementations may exist")
  }
}

/** @param {Analysis} analysis @param {ts.PropertyAccessExpression} reference
 * @param {ts.Node} site @param {readonly ts.Declaration[]} selected */
export const virtualTargets = (analysis, reference, site, selected) => {
  const receiver = reference.expression
  const roots = receiverTypes(analysis, receiver)
  if (!roots.size || receiver.kind === ts.SyntaxKind.SuperKeyword) {
    return selected
  }
  const staticSide = selected.some(declaration =>
    modifier(declaration, ts.SyntaxKind.StaticKeyword))
  if (staticSide && declarations(analysis, receiver).some(ts.isClassLike) &&
      receiver.kind !== ts.SyntaxKind.ThisKeyword) {
    return selected
  }
  const candidates = analysis.classes
    .filter(candidate => descends(analysis, candidate, roots))
  if (!candidates.length &&
      ![...roots].some(root => root.getSourceFile() === analysis.source)) {
    return selected
  }
  virtualLimits(analysis, receiver, site, roots)
  const overrides = candidates
    .flatMap(candidate => implementation(
      analysis, candidate, reference.name.text, staticSide))
  return [...new Set([...selected, ...overrides])]
}
