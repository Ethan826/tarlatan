import ts from "typescript"
import {
  compareEdge, compareSpan, cyclicComponents,
} from "./recursion.graph.js"
import { context, compareLimit, declarations, limit, location,
  ruleId, span } from "./recursion.model.js"
import { scan } from "./recursion.walk.js"
import { resolve } from "./recursion.resolve.js"
import { constructTargets } from "./recursion.construct.js"
import { callbackTargets } from "./recursion.callbacks.js"
import { inventoryMutations } from "./recursion.mutations.js"

/** @typedef {import("./recursion.model.js").Analysis} Analysis */
/** @typedef {import("./recursion.model.js").Region} Region */
/** @typedef {import("./recursion.graph.js").Edge} Edge */

/** @param {Analysis} analysis @param {Region} region @returns {Edge[]} */
const invocationEdges = (analysis, region) => {
  const { node, from } = region
  if (!ts.isCallExpression(node) && !ts.isNewExpression(node)) return []
  const site = span(node)
  const construct = ts.isNewExpression(node)
  const targets = construct ? constructTargets(analysis, node)
    : resolve(analysis, node.expression, node, false).targets
  /** @type {Edge[]} */
  const edges = targets.map(to => ({
    from, to, site, origin: site, kind: construct ? "construct" : "call",
  }))
  for (const callback of callbackTargets(analysis, node.arguments ?? [])) {
    edges.push({ from, ...callback, kind: "callback" })
  }
  if (region.implicit) {
    limit(analysis, node, "implicit-constructor",
      "invocation in implicit constructor",
      edges.sort(compareEdge).map(({ to, site, origin, kind }) =>
        ({ to, site, origin, kind })))
    return []
  }
  return edges
}

/** @param {Analysis} analysis @param {ts.Node} node */
const otherDispatch = (analysis, node) => {
  if (ts.isTaggedTemplateExpression(node)) {
    limit(analysis, node, "tagged-template",
      "unsupported tagged template dispatch")
  } else if (ts.isDecorator(node)) {
    limit(analysis, node, "reflection", "decorator dispatch")
  } else if ((ts.isPropertyAccessExpression(node) ||
      ts.isElementAccessExpression(node)) &&
      declarations(analysis, node).some(ts.isAccessor)) {
    limit(analysis, node, "field-accessor-dispatch", "accessor execution")
  }
}

/** @template T @param {T[]} entries @returns {T[]} */
const unique = entries => [...new Map(entries.map(entry =>
  [JSON.stringify(entry), entry])).values()]

/** @param {Analysis} analysis @param {Region[]} sites */
const graph = (analysis, sites) => {
  /** @type {Edge[]} */
  const edges = []
  for (const region of sites) {
    otherDispatch(analysis, region.node)
    for (const edge of invocationEdges(analysis, region)) edges.push(edge)
  }
  return unique(edges).sort(compareEdge)
}

/** @param {Analysis} analysis
 * @param {import("./recursion.graph.js").Component[]} components */
const diagnostics = (analysis, components) => {
  const cycles = components.map(component => {
    const site = component.members[0]
    if (!site) throw new Error("empty cyclic component")
    return { ruleId, category: "unapproved-scc", severity: 2,
      site, ...location(analysis, site), ...component }
  })
  const failures = analysis.failures.map(failure => ({
    ruleId, severity: 2, ...failure, ...location(analysis, failure.site),
  }))
  return [...cycles, ...failures].sort((left, right) =>
    compareSpan(left.site, right.site))
}

/** @param {ts.Program} program @param {ts.SourceFile} source
 * @param {string} file */
export const analyze = (program, source, file) => {
  const analysis = context(program, source, file)
  const sites = scan(analysis)
  inventoryMutations(analysis, sites)
  const nodes = [...analysis.nodes.values()].sort(compareSpan)
  const edges = graph(analysis, sites)
  const components = cyclicComponents(nodes, edges)
  return { file, nodeCount: nodes.length, edgeCount: edges.length,
    cycleCount: components.length, nodes, edges, components,
    diagnostics: diagnostics(analysis, components),
    limits: unique(analysis.limits).sort(compareLimit) }
}
