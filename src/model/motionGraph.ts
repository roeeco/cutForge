import { v3add, v3mul, v3norm, v3sub } from '../geom/v3';
import { descendants, mountGraph, type GraphIssue } from '../kinematics/graph';
import { compose, identity, inverse, rotation, type Rigid } from '../kinematics/pose';
import { findEdge } from './edges';
import { matDir, toWorld } from './frame';
import { tOf } from './materials';
import { netRoot } from './place';
import type { Design, MotionSpec } from './types';

const cache = new WeakMap<Design, ReturnType<typeof buildMotionGraph>>();

function buildMotionGraph(d: Design) {
  const parents = new Map<string, string>();
  const motions = new Map<string, MotionSpec>();
  const issues: GraphIssue[] = [];
  const attach = (id: string, host: string) => {
    if (parents.has(id) && parents.get(id) !== host) issues.push({ id, reason: 'competing' });
    else parents.set(id, host);
  };
  for (const c of Object.values(d.connections)) if (c.grown) attach(c.b.panelId, c.a.panelId);
  for (const p of Object.values(d.panels)) {
    if (p.place?.host) attach(p.id, p.place.host);
    if (p.mate) attach(netRoot(d, p.mate.mover.panelId), p.mate.anchor.panelId);
  }
  for (const m of Object.values(d.motions ?? {}).sort((a, b) => a.id.localeCompare(b.id))) {
    const root = netRoot(d, m.moverId), anchorRoot = netRoot(d, m.anchorId);
    const id = root === anchorRoot ? m.moverId : root;
    if (motions.has(id)) {
      issues.push({ id, reason: 'competing' });
      continue;
    }
    if (root === anchorRoot) parents.delete(id); // A hinge replaces the rigid edge inside its own net.
    attach(id, m.anchorId);
    motions.set(id, m);
  }
  const graph = mountGraph(Object.keys(d.panels).map((id) => ({ id, host: parents.get(id) })));
  const ordered = graph.ordered.flatMap((id) => {
    const motion = motions.get(id);
    return motion ? [{
      root: id, motion,
      riders: descendants(graph.children, id).filter((rid) => {
        const p = d.panels[rid];
        return !p.mechHelper || p.mechHelper.customized || rid === motion.moverId || !!p.place?.host || !!p.mate;
      }),
    }] : [];
  });
  return { parents: graph.parents, ordered, issues: [...issues, ...graph.issues] };
}

export function motionGraph(d: Design) {
  if (!Object.isFrozen(d)) return buildMotionGraph(d);
  let graph = cache.get(d);
  if (!graph) {
    graph = buildMotionGraph(d);
    cache.set(d, graph);
  }
  return graph;
}

export function motionDelta(d: Design, m: MotionSpec, value: number): Rigid {
  const a = d.panels[m.anchorId], b = d.panels[m.moverId];
  if (!a || !b || Math.abs(value) < 1e-6) return identity;
  if (m.kind === 'slide' || m.kind === 'pinSlot') {
    const scale = value / (Math.hypot(m.axis.x, m.axis.y) || 1);
    return { ...identity, o: v3add(v3mul(a.frame.u, scale * m.axis.x), v3mul(a.frame.v, scale * m.axis.y)) };
  }
  if (m.kind === 'spin') return rotation(toWorld(a.frame, m.at.x, m.at.y, tOf(d, a.id)), v3norm(matDir(a.frame)), value);
  const edgeA = m.edgeA ? findEdge(a, m.edgeA) : null;
  const edge = edgeA ?? (m.edgeB ? findEdge(b, m.edgeB) : null);
  if (!edge) return rotation(b.frame.o, v3norm(b.frame.u), value);
  const host = edgeA ? a : b, z = edgeA ? tOf(d, a.id) : 0;
  const pivot = toWorld(host.frame, edge.a.x, edge.a.y, z);
  const end = toWorld(host.frame, edge.b.x, edge.b.y, z);
  return rotation(pivot, v3norm(edgeA ? v3sub(pivot, end) : v3sub(end, pivot)), value);
}

/** Ancestor motions whose riders carry `motionId`'s anchor board, ordered root-to-parent. */
export function ancestorMotions(d: Design, motionId: string): MotionSpec[] {
  const m = d.motions?.[motionId];
  if (!m) return [];
  const graph = motionGraph(d);
  const visited = new Set<string>();
  const chain = new Set<string>();
  let cur: string | undefined = m.anchorId;
  while (cur && !visited.has(cur)) {
    visited.add(cur);
    chain.add(cur);
    cur = graph.parents.get(cur);
  }
  return graph.ordered
    .filter(({ motion, riders }) => motion.id !== motionId && (chain.has(motion.moverId) || riders.includes(m.anchorId)))
    .map(({ motion }) => motion);
}

/** Relative transforms applied to authored world points in the solved rest design. */
export function motionTransforms(d: Design, values: Readonly<Record<string, number>>, base?: ReadonlyMap<string, Rigid>) {
  const graph = motionGraph(d);
  const transforms = new Map<string, Rigid>(base);
  for (const { motion, riders } of graph.ordered) {
    const delta = motionDelta(d, motion, values[motion.id] ?? 0);
    if (delta === identity) continue;
    const anchor = transforms.get(motion.anchorId) ?? identity;
    const world = anchor === identity ? delta : compose(compose(anchor, delta), inverse(anchor));
    for (const id of riders) transforms.set(id, compose(world, transforms.get(id) ?? identity));
  }
  return transforms;
}
