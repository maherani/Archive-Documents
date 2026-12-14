"""Pure zero-DB domain rules for Slice 7 two-stage document deletion (T007).

Enforces canonical `data-model.md` §1.1, §3, §4, and §5 constraints:
- Mandatory Stage 1 / Stage 2 reason normalization (`1..500` trimmed non-blank characters).
- Optional Restore note normalization (`0..500` trimmed characters; empty collapses to `None`).
- Stage 2 dual confirmation matching (`confirm_document_number` exact trimmed equality;
  no case-folding and no substring acceptance).
- Root-first folder path snapshot formatting and non-blocking Restore warning derivation
  (`FOLDER_PATH_CHANGED`, `FOLDER_HAS_NO_GROUP_PERMISSIONS`).
- Post-commit physical blob deletion planning guarding shared `storage_key` references and
  (when an adapter advertises content-addressed deduplication) shared `sha256_digest` references.
"""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from collections.abc import Set as AbstractSet
from dataclasses import dataclass
from typing import Final, Literal

MAX_LIFECYCLE_REASON_LENGTH: Final[int] = 500

DocumentLifecycleWarning = Literal[
    "FOLDER_PATH_CHANGED",
    "FOLDER_HAS_NO_GROUP_PERMISSIONS",
]


class LifecycleValidationError(ValueError):
    """Raised when lifecycle reason or note fails strict domain validation."""


@dataclass(frozen=True, slots=True)
class BlobCandidate:
    """Physical blob metadata snapshotted prior to Stage 2 database purge."""

    storage_key: str
    sha256_digest: str


@dataclass(frozen=True, slots=True)
class BlobDeletionPlan:
    """Partition of candidate storage keys into safe-to-delete vs retained-shared."""

    delete: tuple[str, ...]
    retained_shared: tuple[str, ...]


def normalize_reason(raw: str) -> str:
    """Trim and validate a mandatory deletion or permanent-purge reason (`1..500` chars)."""
    cleaned = raw.strip()
    if not cleaned:
        raise LifecycleValidationError("Reason must not be blank.")
    if len(cleaned) > MAX_LIFECYCLE_REASON_LENGTH:
        raise LifecycleValidationError(
            f"Reason must not exceed {MAX_LIFECYCLE_REASON_LENGTH} characters."
        )
    return cleaned


def normalize_note(raw: str | None) -> str | None:
    """Trim and validate an optional restore note (`0..500` chars; blank becomes `None`)."""
    if raw is None:
        return None
    cleaned = raw.strip()
    if not cleaned:
        return None
    if len(cleaned) > MAX_LIFECYCLE_REASON_LENGTH:
        raise LifecycleValidationError(
            f"Restore note must not exceed {MAX_LIFECYCLE_REASON_LENGTH} characters."
        )
    return cleaned


def confirmation_matches(typed_document_number: str, expected_document_number: str) -> bool:
    """Return True iff trimmed confirmation equals expected document number verbatim.

    No case-folding and no partial/substring acceptance are permitted.
    """
    typed_cleaned = typed_document_number.strip()
    expected_cleaned = expected_document_number.strip()
    return bool(typed_cleaned) and typed_cleaned == expected_cleaned


def build_path_snapshot(root_first_labels: Sequence[str]) -> str | None:
    """Join root-first folder path labels with ` / `, returning `None` if empty."""
    cleaned = [label.strip() for label in root_first_labels if label and label.strip()]
    if not cleaned:
        return None
    return " / ".join(cleaned)


def derive_restore_warnings(
    *,
    deleted_folder_path_snapshot: str | None,
    current_folder_path: str | None,
    group_grant_count: int,
) -> list[DocumentLifecycleWarning]:
    """Compute non-blocking Restore notices per `Q3 = A` and `data-model.md` §3.2."""
    warnings: list[DocumentLifecycleWarning] = []
    if (
        deleted_folder_path_snapshot is not None
        and deleted_folder_path_snapshot != current_folder_path
    ):
        warnings.append("FOLDER_PATH_CHANGED")
    if group_grant_count <= 0:
        warnings.append("FOLDER_HAS_NO_GROUP_PERMISSIONS")
    return warnings


def plan_blob_deletion(
    candidates: Iterable[BlobCandidate],
    *,
    referenced_keys: AbstractSet[str],
    referenced_digests: AbstractSet[str] = frozenset(),
    deduplicates_by_digest: bool = False,
) -> BlobDeletionPlan:
    """Compute post-commit physical blob deletions while protecting any shared references.

    Rules (`data-model.md` §4):
    1. A candidate whose `storage_key` is still referenced by a surviving version is retained.
    2. When `deduplicates_by_digest` is True, a candidate whose `sha256_digest` is still
       referenced by a surviving version is also retained.
    3. All other unique candidates are scheduled for deletion in deterministic first-seen order.
    """
    seen_keys: set[str] = set()
    to_delete: list[str] = []
    retained_shared: list[str] = []

    for candidate in candidates:
        key = candidate.storage_key.strip()
        if not key or key in seen_keys:
            continue
        seen_keys.add(key)

        if key in referenced_keys:
            retained_shared.append(key)
        elif deduplicates_by_digest and candidate.sha256_digest in referenced_digests:
            retained_shared.append(key)
        else:
            to_delete.append(key)

    return BlobDeletionPlan(
        delete=tuple(to_delete),
        retained_shared=tuple(retained_shared),
    )
