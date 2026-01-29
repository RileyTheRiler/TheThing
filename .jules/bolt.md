## 2024-05-22 - Instantiation inside Loops
**Learning:** Instantiating logic classes (like `ResolutionSystem`) inside nested loops can cause significant performance overhead (O(N) allocations) and hides bugs (like signature mismatches) if the code path is rarely exercised or crashed before measuring.
**Action:** Always hoist stateless or reusable system instantiations out of loops. Verify function signatures statically or with a test before assuming optimization is the only task.

## 2024-05-23 - Redundant Loop Iteration
**Learning:** Found a pattern where orthogonal and diagonal neighbors were iterated in separate loops (sometimes with empty bodies) BEFORE a unified loop that handled everything. This caused 1.5x-2x redundant work per node expansion.
**Action:** Inspect loops in hot paths (like A*) for redundancy. Ensure the loop logic matches the intent and doesn't duplicate work done in subsequent loops.

## 2024-05-24 - Double Budget Billing in Movement Loops
**Learning:** In `AISystem._pathfind_step`, a legacy loop structure caused the action budget to be charged twice per movement: once in a vestigial checking loop, and again in the actual movement loop. This effectively halved the AI's action economy.
**Action:** When refactoring movement logic, ensure budget checks are performed once per high-level action (like "move to target") rather than per low-level step, or use a "budget_used" flag consistently across all code paths.

## 2024-05-24 - Duplicate Logic Blocks
**Learning:** Discovered a `_pathfind_step` method containing two identical loops. The first loop performed calculations and budget checks but had no side effects (no movement), while the second loop repeated the calculations and executed movement. This doubled the computational cost and budget usage.
**Action:** When refactoring or merging code, verify that "dry run" loops or duplicate blocks are intentional. Redundant logic blocks are a prime target for deletion to instantly double efficiency.

## 2024-05-25 - Dense Grid Lookups
**Learning:** Using Dictionaries for coordinate lookups `(x, y)` in a small, fixed-size dense grid (20x20) incurs significant hashing overhead (~35%) compared to flat array indexing.
**Action:** For fixed-size grids, prefer flat arrays mapped by `y * width + x` over dictionaries to reduce overhead in hot paths like A*.

## 2025-02-18 - A* Set Membership Arrays
**Learning:** Maintaining a separate `in_open_set` boolean array to prevent duplicate heap pushes in A* is often less efficient than "lazy deletion" (pushing duplicates and handling them on pop). The array approach complicates logic (preventing priority updates if a better path is found to a node already in open set) and adds overhead.
**Action:** When implementing A* with `heapq`, prefer allowing duplicates in the heap and skipping closed nodes on pop, rather than maintaining a separate set membership structure.
