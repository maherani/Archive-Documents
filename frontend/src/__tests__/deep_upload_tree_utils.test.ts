import { describe, expect, it } from "vitest";

import type { EffectivePermission, FolderTreeNodeResponse } from "../api/client";
import {
  buildFolderBreadcrumbTrail,
  buildUploadSelectableTree,
  filterWritableTreeNodes,
  formatFolderHierarchyPath,
  normalizeFolderTreeNodes,
  type FolderTreeNode,
} from "../utils/folderTree";

function makeNode(params: {
  id: string;
  parent_id: string | null;
  name: string;
  depth: number;
  child_count: number;
  path_segments: string[];
  effective_permission: EffectivePermission;
}): FolderTreeNodeResponse {
  return {
    id: params.id,
    parent_id: params.parent_id,
    name: params.name,
    system_tags: params.path_segments.slice(0, -1),
    effective_permission: params.effective_permission,
    created_at: "2026-01-01T08:00:00Z",
    depth: params.depth,
    child_count: params.child_count,
    path_segments: params.path_segments,
  };
}

describe("Slice 10 — Pure Iterative Upload & Breadcrumb Tree Helpers (T015)", () => {
  it("reconstructs depth-30 breadcrumb trail iteratively, handles disconnected roots, missing IDs, and cycles", () => {
    const chain: FolderTreeNodeResponse[] = [];
    const segments: string[] = [];
    for (let d = 0; d <= 30; d += 1) {
      const name = `لایه-${d}`;
      segments.push(name);
      chain.push(
        makeNode({
          id: `node-${d}`,
          parent_id: d === 0 ? null : `node-${d - 1}`,
          name,
          depth: d,
          child_count: d === 30 ? 0 : 1,
          path_segments: [...segments],
          effective_permission: "WRITE",
        }),
      );
    }

    const normalized = normalizeFolderTreeNodes(chain);
    const trail = buildFolderBreadcrumbTrail(normalized, "node-30");
    expect(trail).toHaveLength(31);
    expect(trail[0].id).toBe("node-0");
    expect(trail[15].id).toBe("node-15");
    expect(trail[30].id).toBe("node-30");

    // Missing target ID -> empty trail
    expect(buildFolderBreadcrumbTrail(normalized, "does-not-exist")).toEqual([]);
    expect(buildFolderBreadcrumbTrail([], "node-0")).toEqual([]);

    // Disconnected authorized entry root (unauthorized ancestor stripped to parent_id = null)
    const disconnected = normalizeFolderTreeNodes([
      makeNode({
        id: "dept",
        parent_id: null,
        name: "واحد عملیات",
        depth: 0,
        child_count: 1,
        path_segments: ["واحد عملیات"],
        effective_permission: "WRITE",
      }),
      makeNode({
        id: "leaf",
        parent_id: "dept",
        name: "برگ نهایی",
        depth: 1,
        child_count: 0,
        path_segments: ["واحد عملیات", "برگ نهایی"],
        effective_permission: "WRITE",
      }),
    ]);
    const disconnectedTrail = buildFolderBreadcrumbTrail(disconnected, "leaf");
    expect(disconnectedTrail.map((n) => n.id)).toEqual(["dept", "leaf"]);

    // Synthetic cyclic treeParentId graph must terminate without infinite loop
    const cyclic: FolderTreeNode[] = [
      {
        ...normalized[0],
        id: "cyc-a",
        treeParentId: "cyc-b",
      },
      {
        ...normalized[1],
        id: "cyc-b",
        treeParentId: "cyc-a",
      },
    ];
    const cyclicTrail = buildFolderBreadcrumbTrail(cyclic, "cyc-a");
    expect(cyclicTrail.map((n) => n.id)).toEqual(["cyc-b", "cyc-a"]);
  });

  it("filters mixed READ/WRITE/ADMIN nodes to strictly writable destinations preserving DFS pre-order and paths", () => {
    const raw: FolderTreeNodeResponse[] = [
      makeNode({
        id: "r0",
        parent_id: null,
        name: "حوزه مالی",
        depth: 0,
        child_count: 1,
        path_segments: ["حوزه مالی"],
        effective_permission: "READ",
      }),
      makeNode({
        id: "r1",
        parent_id: "r0",
        name: "قراردادها",
        depth: 1,
        child_count: 1,
        path_segments: ["حوزه مالی", "قراردادها"],
        effective_permission: "READ",
      }),
      makeNode({
        id: "w2",
        parent_id: "r1",
        name: "سال ۱۴۰۴",
        depth: 2,
        child_count: 1,
        path_segments: ["حوزه مالی", "قراردادها", "سال ۱۴۰۴"],
        effective_permission: "WRITE",
      }),
      makeNode({
        id: "a3",
        parent_id: "w2",
        name: "برگ نهایی",
        depth: 3,
        child_count: 0,
        path_segments: ["حوزه مالی", "قراردادها", "سال ۱۴۰۴", "برگ نهایی"],
        effective_permission: "ADMIN",
      }),
      makeNode({
        id: "ro-root",
        parent_id: null,
        name: "بایگانی عمومی",
        depth: 0,
        child_count: 0,
        path_segments: ["بایگانی عمومی"],
        effective_permission: "READ",
      }),
    ];

    const normalized = normalizeFolderTreeNodes(raw);
    const writable = filterWritableTreeNodes(normalized);
    expect(writable.map((n) => n.id)).toEqual(["w2", "a3"]);
    expect(formatFolderHierarchyPath(writable[0])).toBe("حوزه مالی / قراردادها / سال ۱۴۰۴");
    expect(formatFolderHierarchyPath(writable[1])).toBe(
      "حوزه مالی / قراردادها / سال ۱۴۰۴ / برگ نهایی",
    );

    const readOnlyNormalized = normalizeFolderTreeNodes([raw[0], raw[4]]);
    expect(filterWritableTreeNodes(readOnlyNormalized)).toEqual([]);
  });

  it("projects upload selectable tree keeping READ ancestors of nested WRITE leaves while pruning strictly READ-only branches", () => {
    const raw: FolderTreeNodeResponse[] = [
      makeNode({
        id: "finance",
        parent_id: null,
        name: "حوزه مالی",
        depth: 0,
        child_count: 2,
        path_segments: ["حوزه مالی"],
        effective_permission: "READ",
      }),
      makeNode({
        id: "contracts",
        parent_id: "finance",
        name: "قراردادها",
        depth: 1,
        child_count: 1,
        path_segments: ["حوزه مالی", "قراردادها"],
        effective_permission: "READ",
      }),
      makeNode({
        id: "year-1404",
        parent_id: "contracts",
        name: "سال ۱۴۰۴",
        depth: 2,
        child_count: 1,
        path_segments: ["حوزه مالی", "قراردادها", "سال ۱۴۰۴"],
        effective_permission: "WRITE",
      }),
      makeNode({
        id: "leaf",
        parent_id: "year-1404",
        name: "برگ نهایی",
        depth: 3,
        child_count: 0,
        path_segments: ["حوزه مالی", "قراردادها", "سال ۱۴۰۴", "برگ نهایی"],
        effective_permission: "WRITE",
      }),
      makeNode({
        id: "dead-read-branch",
        parent_id: "finance",
        name: "گزارش‌های عمومی",
        depth: 1,
        child_count: 1,
        path_segments: ["حوزه مالی", "گزارش‌های عمومی"],
        effective_permission: "READ",
      }),
      makeNode({
        id: "dead-read-leaf",
        parent_id: "dead-read-branch",
        name: "بایگانی قدیم",
        depth: 2,
        child_count: 0,
        path_segments: ["حوزه مالی", "گزارش‌های عمومی", "بایگانی قدیم"],
        effective_permission: "READ",
      }),
      makeNode({
        id: "public-root",
        parent_id: null,
        name: "بایگانی عمومی",
        depth: 0,
        child_count: 0,
        path_segments: ["بایگانی عمومی"],
        effective_permission: "READ",
      }),
    ];

    const normalized = normalizeFolderTreeNodes(raw);
    const projected = buildUploadSelectableTree(normalized);

    // Strictly READ-only branches are pruned completely
    expect(projected.map((n) => n.id)).toEqual(["finance", "contracts", "year-1404", "leaf"]);
    // Projected child_count is recomputed strictly for retained branches (`finance` now has 1 child)
    expect(projected[0].child_count).toBe(1);
    expect(projected[1].child_count).toBe(1);
    expect(projected[2].child_count).toBe(1);
    expect(projected[3].child_count).toBe(0);

    // Strictly read-only tree returns []
    const onlyRead = normalizeFolderTreeNodes([raw[4], raw[5], raw[6]]);
    expect(buildUploadSelectableTree(onlyRead)).toEqual([]);
  });
});
