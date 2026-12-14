/**
 * Pure zero-DOM iterative folder-tree utilities for Slice 9 (`T011`, `data-model.md` §5).
 *
 * Guarantees:
 * - Zero recursion (explicit iterative stacks/loops safe at depth 30+).
 * - Compatible with both backend `FolderTreeNodeResponse[]` and flat `FolderResponse[]`
 *   partial-mock fallbacks (`research.md` R-07).
 * - Dangling external `parent_id`s (unauthorized ancestors) normalize cleanly to `depth = 0`,
 *   `treeParentId = null`, and `path_segments = [name]`.
 * - Cycle-safe descendant collector for move operations, Persian/Arabic normalized search
 *   preserving full ancestor context, iterative collapse filtering, and clamped RTL indentation
 *   for 320px overflow safety.
 */

import type { FolderResponse, FolderTreeNodeResponse } from "../api/client";
import { normalizeFa } from "./persian";

export type FolderLike = FolderResponse | FolderTreeNodeResponse;

export interface FolderTreeNode extends FolderResponse {
  readonly depth: number;
  readonly child_count: number;
  readonly path_segments: readonly string[];
  /**
   * Parent folder ID strictly within the loaded tree (`null` if vault root or if the parent
   * is outside the caller's authorized scope).
   */
  readonly treeParentId: string | null;
}

function isServerEnrichedTreeNode(folder: FolderLike): folder is FolderTreeNodeResponse {
  const candidate = folder as Partial<FolderTreeNodeResponse>;
  return (
    typeof candidate.depth === "number" &&
    Number.isInteger(candidate.depth) &&
    candidate.depth >= 0 &&
    typeof candidate.child_count === "number" &&
    Number.isInteger(candidate.child_count) &&
    candidate.child_count >= 0 &&
    Array.isArray(candidate.path_segments) &&
    candidate.path_segments.length > 0
  );
}

/**
 * Normalize either backend-enriched `FolderTreeNodeResponse[]` or flat `FolderResponse[]`
 * into deterministic iterative DFS pre-order `FolderTreeNode[]`.
 */
export function normalizeFolderTreeNodes(folders: readonly FolderLike[]): FolderTreeNode[] {
  if (folders.length === 0) {
    return [];
  }

  const knownIds = new Set<string>();
  for (const folder of folders) {
    knownIds.add(folder.id);
  }

  // Fast path: preserve authoritative server pre-order metadata when every node is enriched.
  if (folders.every(isServerEnrichedTreeNode)) {
    return folders.map((folder) => {
      const treeParentId =
        folder.parent_id !== null && knownIds.has(folder.parent_id) ? folder.parent_id : null;
      return {
        ...folder,
        depth: folder.depth,
        child_count: folder.child_count,
        path_segments: [...folder.path_segments],
        treeParentId,
      };
    });
  }

  // Fallback path (flat `FolderResponse[]` from partial legacy mocks): iterative stack DFS.
  const childrenByParent = new Map<string | null, FolderLike[]>();
  for (const folder of folders) {
    const inTreeParent =
      folder.parent_id !== null && knownIds.has(folder.parent_id) ? folder.parent_id : null;
    const bucket = childrenByParent.get(inTreeParent);
    if (bucket) {
      bucket.push(folder);
    } else {
      childrenByParent.set(inTreeParent, [folder]);
    }
  }

  const roots = childrenByParent.get(null) ?? [];
  interface StackEntry {
    folder: FolderLike;
    treeParentId: string | null;
    depth: number;
    ancestorPath: readonly string[];
  }

  const stack: StackEntry[] = [];
  for (let i = roots.length - 1; i >= 0; i -= 1) {
    stack.push({
      folder: roots[i],
      treeParentId: null,
      depth: 0,
      ancestorPath: [],
    });
  }

  const result: FolderTreeNode[] = [];
  const visited = new Set<string>();

  while (stack.length > 0) {
    const entry = stack.pop();
    if (!entry || visited.has(entry.folder.id)) {
      continue;
    }
    visited.add(entry.folder.id);

    const children = childrenByParent.get(entry.folder.id) ?? [];
    const pathSegments = [...entry.ancestorPath, entry.folder.name];

    result.push({
      id: entry.folder.id,
      parent_id: entry.folder.parent_id,
      name: entry.folder.name,
      system_tags: [...entry.folder.system_tags],
      effective_permission: entry.folder.effective_permission,
      created_at: entry.folder.created_at,
      depth: entry.depth,
      child_count: children.length,
      path_segments: pathSegments,
      treeParentId: entry.treeParentId,
    });

    for (let i = children.length - 1; i >= 0; i -= 1) {
      const child = children[i];
      if (!visited.has(child.id)) {
        stack.push({
          folder: child,
          treeParentId: entry.folder.id,
          depth: entry.depth + 1,
          ancestorPath: pathSegments,
        });
      }
    }
  }

  return result;
}

/**
 * Format unambiguous RTL hierarchy breadcrumb path (`"A / B / C"`).
 * Returns plain `node.name` at `depth === 0` (`path_segments.length === 1`).
 */
export function formatFolderHierarchyPath(node: Pick<FolderTreeNode, "name" | "path_segments">): string {
  if (node.path_segments.length <= 1) {
    return node.path_segments[0] ?? node.name;
  }
  return node.path_segments.join(" / ");
}

/**
 * Format unambiguous `<option>` label for native RTL `<select>` dropdowns.
 */
export function formatFolderOptionLabel(node: Pick<FolderTreeNode, "name" | "path_segments">): string {
  return formatFolderHierarchyPath(node);
}

/**
 * Iteratively collect `folderId` and every transitive descendant ID to prevent parent-move cycles.
 */
export function collectSubtreeFolderIds(
  nodes: readonly FolderTreeNode[],
  folderId: string,
): Set<string> {
  const childrenByParent = new Map<string, string[]>();
  for (const node of nodes) {
    if (node.treeParentId !== null) {
      const list = childrenByParent.get(node.treeParentId);
      if (list) {
        list.push(node.id);
      } else {
        childrenByParent.set(node.treeParentId, [node.id]);
      }
    }
  }

  const excluded = new Set<string>([folderId]);
  const stack: string[] = [folderId];

  while (stack.length > 0) {
    const currentId = stack.pop();
    if (!currentId) continue;
    const children = childrenByParent.get(currentId);
    if (!children) continue;
    for (const childId of children) {
      if (!excluded.has(childId)) {
        excluded.add(childId);
        stack.push(childId);
      }
    }
  }

  return excluded;
}

/**
 * Filter tree nodes using Persian/Arabic normalized search (`normalizeFa`) against folder name
 * or full path while retaining the full ancestor chain of every matched node in DFS pre-order.
 */
export function filterFolderTreeNodes(
  nodes: readonly FolderTreeNode[],
  rawQuery: string,
): FolderTreeNode[] {
  const normQuery = normalizeFa(rawQuery);
  if (!normQuery) {
    return [...nodes];
  }

  const byId = new Map<string, FolderTreeNode>();
  for (const node of nodes) {
    byId.set(node.id, node);
  }

  const includedIds = new Set<string>();
  for (const node of nodes) {
    const nameMatches = normalizeFa(node.name).includes(normQuery);
    const pathMatches = normalizeFa(formatFolderHierarchyPath(node)).includes(normQuery);
    if (!nameMatches && !pathMatches) {
      continue;
    }

    // Iteratively retain node and all in-tree ancestors so hierarchy context stays intact.
    let current: FolderTreeNode | undefined = node;
    while (current && !includedIds.has(current.id)) {
      includedIds.add(current.id);
      current = current.treeParentId ? byId.get(current.treeParentId) : undefined;
    }
  }

  return nodes.filter((node) => includedIds.has(node.id));
}

/**
 * Iteratively omit descendants of any collapsed folder ID while keeping collapsed parents visible.
 */
export function getVisibleTreeNodes(
  nodes: readonly FolderTreeNode[],
  collapsedIds: ReadonlySet<string>,
): FolderTreeNode[] {
  if (collapsedIds.size === 0) {
    return [...nodes];
  }

  const byId = new Map<string, FolderTreeNode>();
  for (const node of nodes) {
    byId.set(node.id, node);
  }

  const hiddenMemo = new Map<string, boolean>();
  const visible: FolderTreeNode[] = [];

  for (const node of nodes) {
    let curParentId = node.treeParentId;
    let hidden = false;
    const trail: string[] = [];
    const seen = new Set<string>([node.id]);

    while (curParentId && !seen.has(curParentId)) {
      if (collapsedIds.has(curParentId)) {
        hidden = true;
        break;
      }
      const cached = hiddenMemo.get(curParentId);
      if (cached !== undefined) {
        hidden = cached;
        break;
      }
      seen.add(curParentId);
      trail.push(curParentId);
      curParentId = byId.get(curParentId)?.treeParentId ?? null;
    }

    hiddenMemo.set(node.id, hidden);
    for (const ancestorId of trail) {
      if (!hiddenMemo.has(ancestorId)) {
        hiddenMemo.set(ancestorId, hidden);
      }
    }

    if (!hidden) {
      visible.push(node);
    }
  }

  return visible;
}

/**
 * Compute clamped RTL right-indentation in pixels so arbitrary depth (12+) never overflows 320px.
 */
export function computeClampedIndentPx(depth: number, compact = false): number {
  const safeDepth = Number.isFinite(depth) ? Math.max(0, Math.floor(depth)) : 0;
  return compact ? Math.min(safeDepth, 5) * 14 : Math.min(safeDepth, 6) * 16;
}

/**
 * Iteratively reconstruct the root-to-target authorized breadcrumb trail `[L0, L1, ..., target]`
 * by walking `treeParentId` links upward with a cycle guard (zero recursion, safe at depth 30+).
 * Returns `[]` when `targetFolderId` is absent from `nodes`.
 */
export function buildFolderBreadcrumbTrail(
  nodes: readonly FolderTreeNode[],
  targetFolderId: string,
): FolderTreeNode[] {
  if (nodes.length === 0 || !targetFolderId) {
    return [];
  }

  const byId = new Map<string, FolderTreeNode>();
  for (const node of nodes) {
    byId.set(node.id, node);
  }

  const reversedTrail: FolderTreeNode[] = [];
  const visited = new Set<string>();
  let current: FolderTreeNode | undefined = byId.get(targetFolderId);

  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    reversedTrail.push(current);
    current = current.treeParentId ? byId.get(current.treeParentId) : undefined;
  }

  reversedTrail.reverse();
  return reversedTrail;
}

/**
 * Filter normalized folder tree nodes to strictly writable (`WRITE` or `ADMIN`) destinations,
 * preserving deterministic DFS pre-order and authorized `path_segments`.
 */
export function filterWritableTreeNodes(nodes: readonly FolderTreeNode[]): FolderTreeNode[] {
  return nodes.filter(
    (node) => node.effective_permission === "WRITE" || node.effective_permission === "ADMIN",
  );
}

/**
 * Iteratively project an authorized folder tree for upload destination picking:
 * retains every writable (`WRITE`/`ADMIN`) node plus the minimal chain of `READ` ancestors
 * required to display full branch context down to nested writable subfolders, pruning strictly
 * `READ`-only branches with zero writable descendants and recomputing projected `child_count`.
 */
export function buildUploadSelectableTree(nodes: readonly FolderTreeNode[]): FolderTreeNode[] {
  if (nodes.length === 0) {
    return [];
  }

  const byId = new Map<string, FolderTreeNode>();
  for (const node of nodes) {
    byId.set(node.id, node);
  }

  const includedIds = new Set<string>();
  for (const node of nodes) {
    if (node.effective_permission !== "WRITE" && node.effective_permission !== "ADMIN") {
      continue;
    }

    let current: FolderTreeNode | undefined = node;
    const seen = new Set<string>();
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      if (includedIds.has(current.id)) {
        break;
      }
      includedIds.add(current.id);
      current = current.treeParentId ? byId.get(current.treeParentId) : undefined;
    }
  }

  if (includedIds.size === 0) {
    return [];
  }

  const projectedChildCounts = new Map<string, number>();
  for (const node of nodes) {
    if (!includedIds.has(node.id)) {
      continue;
    }
    if (node.treeParentId && includedIds.has(node.treeParentId)) {
      projectedChildCounts.set(
        node.treeParentId,
        (projectedChildCounts.get(node.treeParentId) ?? 0) + 1,
      );
    }
  }

  const projected: FolderTreeNode[] = [];
  for (const node of nodes) {
    if (!includedIds.has(node.id)) {
      continue;
    }
    projected.push({
      ...node,
      child_count: projectedChildCounts.get(node.id) ?? 0,
    });
  }

  return projected;
}
