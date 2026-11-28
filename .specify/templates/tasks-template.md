---

description: "Task list template for feature implementation"
---

# Tasks: [FEATURE NAME]

**Input**: Design documents from `/specs/[###-feature-name]/`

**Prerequisites**: plan.md (required), spec.md (required for user stories), research.md, data-model.md, contracts/

**Tests**: MANDATORY per Constitution Principle VI & Gate 3. Every increment MUST include scope-appropriate automated or verifiable tests plus regression tests protecting previously accepted capabilities.

**Governance Gates**: Every increment MUST satisfy Constitution Gates 3, 4, and 5 before advancing:
- **Gate 3 (Incremental Verification, Regression & Human Approval)**: Scope-appropriate tests and regression tests MUST pass and be reviewed; advancing to the next step or phase is strictly prohibited until explicit approval is granted by the project owner (human) (Principle VI).
- **Gate 4 (Security & Audit Verification)**: All new or modified access paths (UI, APIs, background processes) MUST verify server-side authorization, Default Deny, strict input validation, zero hardcoded secrets in source code, tracked configuration files, or version control history, and sensitive-data-free Audit Log coverage (Principle IV).
- **Gate 5 (Documentation & State Sync)**: Affected technical/operational documentation and `PROJECT_STATE.md` MUST be updated before every commit without contradicting approved specifications (Principle VII).

**Organization**: Tasks are grouped by user story to enable independent implementation, verification, and human approval of each increment.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- **Single project**: `src/`, `tests/` at repository root
- **Web app**: `backend/src/`, `frontend/src/`
- **Mobile**: `api/src/`, `ios/src/` or `android/src/`
- Paths shown below assume single project - adjust based on plan.md structure

<!--
  ============================================================================
  IMPORTANT: The tasks below are SAMPLE TASKS for illustration purposes only.

  The /speckit-tasks command MUST replace these with actual tasks based on:
  - User stories from spec.md (with their priorities P1, P2, P3...)
  - Feature requirements from plan.md
  - Entities from data-model.md
  - Endpoints from contracts/

  Tasks MUST be organized by user story so each story can be:
  - Implemented independently
  - Verified independently with mandatory scope & regression tests
  - Checked against Security & Audit Verification (Gate 4)
  - Synced to documentation and PROJECT_STATE.md before commit (Gate 5)
  - Explicitly approved by the project owner (human) before advancing (Gate 3)

  DO NOT keep these sample tasks in the generated tasks.md file.
  ============================================================================
-->

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Project initialization and basic structure

- [ ] T001 Create project structure per implementation plan
- [ ] T002 Initialize project manifest and approved dependencies per `plan.md`
- [ ] T003 [P] Configure code quality, static checks, and secret-hygiene verification
- [ ] T004 Execute setup verification checks and update documentation and `PROJECT_STATE.md` before commit (Gate 5)

**Human Approval Checkpoint (Gate 3)**: Setup verification results and `PROJECT_STATE.md` sync MUST be reviewed. Advancing to Phase 2 is strictly prohibited until results are reviewed and explicit approval is granted by the project owner (human) (Principle VI).

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core infrastructure that MUST be complete before ANY user story can be implemented

**⚠️ CRITICAL**: No user story work can begin until this phase is complete and explicitly approved

Examples of foundational tasks (adjust based on your project):

- [ ] T005 Setup persistent storage schema and migration mechanism per `plan.md`
- [ ] T006 [P] Implement centralized authentication and RBAC/ABAC authorization foundation enforcing Least Privilege and Default Deny
- [ ] T007 [P] Setup API contract routing, server-side authorization enforcement, and strict input validation middleware
- [ ] T008 Create base models/entities that all stories depend on
- [ ] T009 Configure error handling and sensitive-data-free Audit Log infrastructure
- [ ] T010 Setup externalized runtime configuration and secret-management boundaries (zero hardcoded secrets)
- [ ] T011 Execute foundational tests, Security & Audit Verification (Gate 4: server-side auth, Default Deny, input validation, zero hardcoded secrets, sensitive-data-free Audit Log), and regression checks
- [ ] T012 Update technical/operational documentation and `PROJECT_STATE.md` before commit (Gate 5)

**Human Approval Checkpoint (Gate 3)**: Foundational tests, regression checks, Security & Audit Verification (Gate 4), and Documentation/`PROJECT_STATE.md` Sync (Gate 5) MUST pass. Advancing to user story implementation is strictly prohibited until test and regression results are reviewed and explicit approval is granted by the project owner (human) (Principle VI).

---

## Phase 3: User Story 1 - [Title] (Priority: P1) 🎯 MVP

**Goal**: [Brief description of what this story delivers]

**Independent Test**: [How to verify this story works on its own]

### Tests for User Story 1 (MANDATORY — Principle VI & Gate 3) ⚠️

> **NOTE: Scope-appropriate tests and regression tests are MANDATORY for every increment; write and verify tests according to `plan.md`**

- [ ] T013 [P] [US1] Contract test for [endpoint/contract] in `tests/contract/test_[name].[ext]`
- [ ] T014 [P] [US1] Integration and access-control test for [user journey] in `tests/integration/test_[name].[ext]`
- [ ] T015 [P] [US1] Regression tests protecting previously accepted baseline capabilities in `tests/regression/test_[name].[ext]`

### Implementation for User Story 1

- [ ] T016 [P] [US1] Create [Entity1] model in `src/models/[entity1].[ext]`
- [ ] T017 [P] [US1] Create [Entity2] model in `src/models/[entity2].[ext]`
- [ ] T018 [US1] Implement [Service] in `src/services/[service].[ext]` (depends on T016, T017)
- [ ] T019 [US1] Implement [endpoint/feature] in `src/[location]/[file].[ext]`
- [ ] T020 [US1] Enforce server-side authorization, Default Deny, strict input validation, and error handling
- [ ] T021 [US1] Add Audit Log recording for User Story 1 security and operational events (zero sensitive data in logs)

### Verification & Sync for User Story 1 (MANDATORY — Gates 3, 4, 5)

- [ ] T022 [US1] Run User Story 1 scope tests and full regression suite; perform Security & Audit Verification (Gate 4: server-side auth, Default Deny, input validation, zero hardcoded secrets in code/tracked config/version control history, sensitive-data-free Audit Log across UI, APIs, and background processes)
- [ ] T023 [US1] Update affected documentation and `PROJECT_STATE.md` before commit without contradicting approved specifications (Gate 5)

**Human Approval Checkpoint (Gate 3)**: User Story 1 scope tests, regression tests, Security & Audit Verification (Gate 4), and Documentation/`PROJECT_STATE.md` Sync (Gate 5) MUST pass. Advancing to the next step or phase is strictly prohibited until test and regression results are reviewed and explicit approval is granted by the project owner (human) (Principle VI).

---

## Phase 4: User Story 2 - [Title] (Priority: P2)

**Goal**: [Brief description of what this story delivers]

**Independent Test**: [How to verify this story works on its own]

### Tests for User Story 2 (MANDATORY — Principle VI & Gate 3) ⚠️

- [ ] T024 [P] [US2] Contract test for [endpoint/contract] in `tests/contract/test_[name].[ext]`
- [ ] T025 [P] [US2] Integration and access-control test for [user journey] in `tests/integration/test_[name].[ext]`
- [ ] T026 [P] [US2] Regression tests protecting User Story 1 and prior accepted capabilities in `tests/regression/test_[name].[ext]`

### Implementation for User Story 2

- [ ] T027 [P] [US2] Create [Entity] model in `src/models/[entity].[ext]`
- [ ] T028 [US2] Implement [Service] in `src/services/[service].[ext]`
- [ ] T029 [US2] Implement [endpoint/feature] in `src/[location]/[file].[ext]`
- [ ] T030 [US2] Integrate with User Story 1 components (if needed) while preserving isolation boundaries

### Verification & Sync for User Story 2 (MANDATORY — Gates 3, 4, 5)

- [ ] T031 [US2] Run User Story 2 scope tests and full regression suite; perform Security & Audit Verification (Gate 4: server-side auth, Default Deny, input validation, zero hardcoded secrets in code/tracked config/version control history, sensitive-data-free Audit Log across UI, APIs, and background processes)
- [ ] T032 [US2] Update affected documentation and `PROJECT_STATE.md` before commit without contradicting approved specifications (Gate 5)

**Human Approval Checkpoint (Gate 3)**: User Story 2 scope tests, regression tests protecting User Story 1, Security & Audit Verification (Gate 4), and Documentation/`PROJECT_STATE.md` Sync (Gate 5) MUST pass. Advancing to the next step or phase is strictly prohibited until test and regression results are reviewed and explicit approval is granted by the project owner (human) (Principle VI).

---

## Phase 5: User Story 3 - [Title] (Priority: P3)

**Goal**: [Brief description of what this story delivers]

**Independent Test**: [How to verify this story works on its own]

### Tests for User Story 3 (MANDATORY — Principle VI & Gate 3) ⚠️

- [ ] T033 [P] [US3] Contract test for [endpoint/contract] in `tests/contract/test_[name].[ext]`
- [ ] T034 [P] [US3] Integration and access-control test for [user journey] in `tests/integration/test_[name].[ext]`
- [ ] T035 [P] [US3] Regression tests protecting User Stories 1–2 and prior accepted capabilities in `tests/regression/test_[name].[ext]`

### Implementation for User Story 3

- [ ] T036 [P] [US3] Create [Entity] model in `src/models/[entity].[ext]`
- [ ] T037 [US3] Implement [Service] in `src/services/[service].[ext]`
- [ ] T038 [US3] Implement [endpoint/feature] in `src/[location]/[file].[ext]`

### Verification & Sync for User Story 3 (MANDATORY — Gates 3, 4, 5)

- [ ] T039 [US3] Run User Story 3 scope tests and full regression suite; perform Security & Audit Verification (Gate 4: server-side auth, Default Deny, input validation, zero hardcoded secrets in code/tracked config/version control history, sensitive-data-free Audit Log across UI, APIs, and background processes)
- [ ] T040 [US3] Update affected documentation and `PROJECT_STATE.md` before commit without contradicting approved specifications (Gate 5)

**Human Approval Checkpoint (Gate 3)**: User Story 3 scope tests, regression tests protecting User Stories 1–2, Security & Audit Verification (Gate 4), and Documentation/`PROJECT_STATE.md` Sync (Gate 5) MUST pass. Advancing to the next step or phase is strictly prohibited until test and regression results are reviewed and explicit approval is granted by the project owner (human) (Principle VI).

---

[Add more user story phases as needed, following the same pattern]

---

## Phase N: Polish & Cross-Cutting Concerns

**Purpose**: Improvements that affect multiple user stories

- [ ] TXXX [P] Documentation alignment review across technical and operational docs (without contradicting approved specifications)
- [ ] TXXX Code readability, clarity, and rationale-comment review (Principle VII)
- [ ] TXXX Performance verification across all stories
- [ ] TXXX [P] Full regression and cross-story verification test suite execution (Principle VI & Gate 3)
- [ ] TXXX Comprehensive Security & Audit Verification across all access paths: server-side authorization, Default Deny, input validation, zero hardcoded secrets, and sensitive-data-free Audit Log (Principle IV & Gate 4)
- [ ] TXXX Run `quickstart.md` validation and update `PROJECT_STATE.md` before final commit (Principle VII & Gate 5)

**Human Approval Checkpoint (Gate 3)**: Final regression suite, Security & Audit Verification (Gate 4), and Documentation/`PROJECT_STATE.md` Sync (Gate 5) MUST pass. Finalizing delivery or advancing to the next phase is strictly prohibited until results are reviewed and explicit approval is granted by the project owner (human) (Principle VI).

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies - can start immediately after approved `spec.md` and `plan.md`; requires explicit human approval at checkpoint before Phase 2
- **Foundational (Phase 2)**: Depends on Setup completion and approval - BLOCKS all user stories until complete and explicitly approved
- **User Stories (Phase 3+)**: All depend on Foundational phase completion and explicit approval
  - User stories proceed sequentially in priority order (P1 → P2 → P3), or in approved parallel increments where independent
  - Each phase MUST pass its Human Approval Checkpoint before advancing to the next step or phase
- **Polish (Final Phase)**: Depends on all desired user stories being complete, verified, and explicitly approved

### User Story Dependencies

- **User Story 1 (P1)**: Can start after Foundational (Phase 2) approval - No dependencies on other stories
- **User Story 2 (P2)**: Can start after prior increment approval - May integrate with US1 while remaining independently testable
- **User Story 3 (P3)**: Can start after prior increment approval - May integrate with US1/US2 while remaining independently testable

### Within Each User Story

- Scope-appropriate tests and regression tests are MANDATORY for every increment (Principle VI)
- Models before services
- Services before endpoints/interfaces
- Core implementation before integration
- Security & Audit Verification (Gate 4) MUST pass for all new/modified access paths
- Documentation and `PROJECT_STATE.md` MUST be updated before every commit (Gate 5)
- Story increment MUST receive explicit project-owner (human) approval before moving to the next step or priority (Gate 3)

### Parallel Opportunities

- All Setup tasks marked [P] can run in parallel
- All Foundational tasks marked [P] can run in parallel (within Phase 2)
- All mandatory tests for a user story marked [P] can run in parallel
- Models within a story marked [P] can run in parallel
- Parallel execution MUST NOT bypass any phase Human Approval Checkpoint (Gate 3)

---

## Parallel Example: User Story 1

```text
# Launch all mandatory tests for User Story 1 together:
Task: "Contract test for [endpoint/contract] in tests/contract/test_[name].[ext]"
Task: "Integration and access-control test for [user journey] in tests/integration/test_[name].[ext]"
Task: "Regression tests protecting previously accepted baseline capabilities in tests/regression/test_[name].[ext]"

# Launch all models for User Story 1 together:
Task: "Create [Entity1] model in src/models/[entity1].[ext]"
Task: "Create [Entity2] model in src/models/[entity2].[ext]"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup → verify → obtain explicit human approval
2. Complete Phase 2: Foundational (CRITICAL - blocks all stories) → verify + Gate 4 + Gate 5 → obtain explicit human approval
3. Complete Phase 3: User Story 1 → run mandatory scope & regression tests + Gate 4 + Gate 5
4. **STOP, VALIDATE & OBTAIN HUMAN APPROVAL**: Review test/regression results with project owner (human) before any release or next phase

### Incremental Delivery

1. Complete Setup + Foundational → verify & obtain explicit human approval → Foundation ready
2. Add User Story 1 → mandatory scope & regression tests + Gate 4 + Gate 5 → explicit human approval (MVP!)
3. Add User Story 2 → mandatory scope & regression tests + Gate 4 + Gate 5 → explicit human approval
4. Add User Story 3 → mandatory scope & regression tests + Gate 4 + Gate 5 → explicit human approval
5. Each increment adds value without breaking previously accepted behavior

### Parallel Team Strategy

With multiple developers (where explicitly approved):

1. Team completes Setup + Foundational together and obtains explicit human approval
2. Once Foundational is approved:
   - Developer A: User Story 1
   - Developer B: User Story 2
   - Developer C: User Story 3
3. Each story completes mandatory scope/regression tests, Gate 4, Gate 5, and explicit human approval independently before integration/advancement

---

## Notes

- `[P]` tasks = different files, no dependencies
- `[Story]` label maps task to specific user story for traceability
- Each user story MUST be independently completable and verified with mandatory scope and regression tests (Principle VI & Gate 3)
- Every new or modified access path MUST pass Security & Audit Verification: server-side authorization, Default Deny, strict input validation, zero hardcoded secrets, and sensitive-data-free Audit Log (Principle IV & Gate 4)
- Update affected documentation and `PROJECT_STATE.md` before every commit without contradicting approved specifications (Principle VII & Gate 5)
- STOP at every checkpoint: advancing to the next step or phase is strictly prohibited until test and regression results are reviewed and explicit approval is granted by the project owner (human) (Principle VI & Gate 3)
- Avoid: vague tasks, same-file conflicts, cross-story dependencies that break independence, or unapproved deviations from specifications (Principle V)
