import { describe, expect, it } from "vitest";

import type { FolderResponse, FolderTreeNodeResponse } from "../api/client";
import {
  collectSubtreeFolderIds,
  computeClampedIndentPx,
  filterFolderTreeNodes,
  formatFolderHierarchyPath,
  formatFolderOptionLabel,
  getVisibleTreeNodes,
  normalizeFolderTreeNodes,
} from "../utils/folderTree";

function makeFlatFolder(
  id: string,
  name: string,
  parentId: string | null = null,
  permission: "READ" | "WRITE" | "ADMIN" = "ADMIN",
): FolderResponse {
  return {
    id,
    parent_id: parentId,
    name,
    system_tags: [],
    effective_permission: permission,
    created_at: "2026-01-01T08:00:00Z",
  };
}

function makeServerNode(
  id: string,
  name: string,
  parentId: string | null,
  depth: number,
  childCount: number,
  pathSegments: string[],
  permission: "READ" | "WRITE" | "ADMIN" = "ADMIN",
): FolderTreeNodeResponse {
  return {
    ...makeFlatFolder(id, name, parentId, permission),
    depth,
    child_count: childCount,
    path_segments: pathSegments,
  };
}

describe("Slice 9 — Pure Iterative Folder Tree Utilities (T019)", () => {
  it("preserves server-enriched multi-depth FolderTreeNodeResponse metadata cleanly", () => {
    const serverTree: FolderTreeNodeResponse[] = [
      makeServerNode("r1", "مالی", null, 0, 1, ["مالی"]),
      makeServerNode("c1", "قراردادها", "r1", 1, 1, ["مالی", "قراردادها"]),
      makeServerNode("l1", "فصل اول", "c1", 2, 0, ["مالی", "قراردادها", "فصل اول"]),
    ];

    const normalized = normalizeFolderTreeNodes(serverTree);
    expect(normalized).toHaveLength(3);
    expect(normalized.map((n) => [n.id, n.depth, n.child_count, n.treeParentId])).toEqual([
      ["r1", 0, 1, null],
      ["c1", 1, 1, "r1"],
      ["l1", 2, 0, "c1"],
    ]);
    expect(formatFolderHierarchyPath(normalized[0])).toBe("مالی");
    expect(formatFolderHierarchyPath(normalized[2])).toBe("مالی / قراردادها / فصل اول");
    expect(formatFolderOptionLabel(normalized[2])).toBe("مالی / قراردادها / فصل اول");
  });

  it("derives DFS pre-order tree fields from flat FolderResponse fallback arrays including dangling external parent_ids", () => {
    // Deliberately scrambled order + external unauthorized parent_id ("ext-secret-root")
    const flatFallback: FolderResponse[] = [
      makeFlatFolder("leaf-1", "فاکتورهای نهایی", "team-1", "WRITE"),
      makeFlatFolder("dept-a", "بخش مالی", "ext-secret-root", "READ"),
      makeFlatFolder("team-1", "تیم تدارکات", "dept-a", "WRITE"),
      makeFlatFolder("dept-b", "بخش حقوقی", "ext-secret-root", "READ"),
    ];

    const normalized = normalizeFolderTreeNodes(flatFallback);
    expect(
      normalized.map((n) => ({
        id: n.id,
        depth: n.depth,
        child_count: n.child_count,
        treeParentId: n.treeParentId,
        path: formatFolderHierarchyPath(n),
      })),
    ).toEqual([
      { id: "dept-a", depth: 0, child_count: 1, treeParentId: null, path: "بخش مالی" },
      {
        id: "team-1",
        depth: 1,
        child_count: 1,
        treeParentId: "dept-a",
        path: "بخش مالی / تیم تدارکات",
      },
      {
        id: "leaf-1",
        depth: 2,
        child_count: 0,
        treeParentId: "team-1",
        path: "بخش مالی / تیم تدارکات / فاکتورهای نهایی",
      },
      { id: "dept-b", depth: 0, child_count: 0, treeParentId: null, path: "بخش حقوقی" },
    ]);
  });

  it("handles arbitrarily deep 30-level chains iteratively with zero recursion error", () => {
    const flatChain: FolderResponse[] = [];
    let parentId: string | null = null;
    for (let idx = 0; idx < 30; idx += 1) {
      const id = `node-${idx}`;
      flatChain.push(makeFlatFolder(id, `لایه-${idx + 1}`, parentId));
      parentId = id;
    }

    // Reverse input to verify iterative DFS reconstruction does not depend on array order
    const normalized = normalizeFolderTreeNodes([...flatChain].reverse());
    expect(normalized).toHaveLength(30);
    expect(normalized[0].depth).toBe(0);
    expect(normalized[0].child_count).toBe(1);
    expect(normalized[29].depth).toBe(29);
    expect(normalized[29].child_count).toBe(0);
    expect(normalized[29].path_segments).toHaveLength(30);
    expect(normalized[29].path_segments[0]).toBe("لایه-1");
    expect(normalized[29].path_segments[29]).toBe("لایه-30");
  });

  it("collectSubtreeFolderIds excludes self and all transitive descendants while keeping ancestors & siblings", () => {
    const nodes = normalizeFolderTreeNodes([
      makeFlatFolder("r1", "ریشه ۱", null),
      makeFlatFolder("b1", "شاخه الف", "r1"),
      makeFlatFolder("c1", "زیرشاخه ۱", "b1"),
      makeFlatFolder("l1", "برگ ۱", "c1"),
      makeFlatFolder("b2", "شاخه ب", "r1"),
      makeFlatFolder("r2", "ریشه ۲", null),
    ]);

    const excluded = collectSubtreeFolderIds(nodes, "b1");
    expect(Array.from(excluded).sort()).toEqual(["b1", "c1", "l1"]);
    expect(excluded.has("r1")).toBe(false);
    expect(excluded.has("b2")).toBe(false);
    expect(excluded.has("r2")).toBe(false);
  });

  it("filterFolderTreeNodes supports Persian/Arabic normalization (ي/ی, ك/ک) while preserving ancestor chains", () => {
    const nodes = normalizeFolderTreeNodes([
      makeFlatFolder("r1", "امور مالی", null),
      makeFlatFolder("b1", "قراردادهای کلان", "r1"),
      makeFlatFolder("l1", "کپی سند نهایی", "b1"),
      makeFlatFolder("b2", "بودجه عمومی", "r1"),
      makeFlatFolder("r2", "فنی و مهندسی", null),
    ]);

    // Arabic Kaf (ك) + Arabic Yeh (ي) query matches Persian "کپی" deep leaf and retains r1 -> b1 -> l1
    const matched = filterFolderTreeNodes(nodes, "كپي");
    expect(matched.map((n) => n.id)).toEqual(["r1", "b1", "l1"]);

    // Blank query returns complete tree
    expect(filterFolderTreeNodes(nodes, "   ").map((n) => n.id)).toEqual(nodes.map((n) => n.id));
  });

  it("getVisibleTreeNodes iteratively hides transitive descendants of collapsed parents", () => {
    const nodes = normalizeFolderTreeNodes([
      makeFlatFolder("r1", "ریشه ۱", null),
      makeFlatFolder("b1", "شاخه ۱", "r1"),
      makeFlatFolder("c1", "لایه ۳", "b1"),
      makeFlatFolder("l1", "لایه ۴", "c1"),
      makeFlatFolder("r2", "ریشه ۲", null),
    ]);

    // Collapsing b1 hides c1 and l1, keeps r1, b1, r2
    const collapsedMid = getVisibleTreeNodes(nodes, new Set(["b1"]));
    expect(collapsedMid.map((n) => n.id)).toEqual(["r1", "b1", "r2"]);

    // Collapsing r1 hides b1, c1, l1, keeps r1 and r2
    const collapsedRoot = getVisibleTreeNodes(nodes, new Set(["r1"]));
    expect(collapsedRoot.map((n) => n.id)).toEqual(["r1", "r2"]);
  });

  it("computeClampedIndentPx clamps deep RTL indentation safely for 320px layouts", () => {
    expect(computeClampedIndentPx(0, true)).toBe(0);
    expect(computeClampedIndentPx(3, true)).toBe(42);
    expect(computeClampedIndentPx(5, true)).toBe(70);
    expect(computeClampedIndentPx(15, true)).toBe(70);

    expect(computeClampedIndentPx(0, false)).toBe(0);
    expect(computeClampedIndentPx(4, false)).toBe(64);
    expect(computeClampedIndentPx(6, false)).toBe(96);
    expect(computeClampedIndentPx(25, false)).toBe(96);
    expect(computeClampedIndentPx(-3, false)).toBe(0);
  });
});
