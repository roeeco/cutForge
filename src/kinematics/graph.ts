export type Mount = { id: string; host?: string };
export type GraphIssue = { id: string; reason: 'duplicate' | 'missing' | 'cycle' | 'competing' };

export function mountGraph(nodes: readonly Mount[]) {
  const parents = new Map<string, string | undefined>();
  const issues: GraphIssue[] = [];
  for (const { id, host } of nodes) {
    if (parents.has(id)) {
      issues.push({ id, reason: 'duplicate' });
      continue;
    }
    parents.set(id, host);
  }
  const ordered: string[] = [];
  const children = new Map<string, string[]>();
  const visited = new Map<string, boolean>();
  function visit(id: string): boolean {
    if (visited.has(id)) return visited.get(id)!;
    visited.set(id, false);
    const host = parents.get(id);
    if (host !== undefined) {
      if (!parents.has(host)) {
        issues.push({ id, reason: 'missing' });
        return false;
      }
      if (!visit(host)) {
        issues.push({ id, reason: 'cycle' });
        return false;
      }
      const siblings = children.get(host) ?? [];
      siblings.push(id);
      children.set(host, siblings);
    }
    visited.set(id, true);
    ordered.push(id);
    return true;
  }
  for (const id of [...parents.keys()].sort()) visit(id);
  return { ordered, children, parents, issues };
}

export function descendants(children: ReadonlyMap<string, string[]>, root: string): string[] {
  const result = [root];
  for (let i = 0; i < result.length; i++) result.push(...(children.get(result[i]) ?? []));
  return result;
}
