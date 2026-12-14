"""Pure zero-DB unit tests for Slice 7 document lifecycle domain rules (T013).

Covers `backend/app/domain/document_lifecycle.py`:
- Reason and note normalization (`1..500` / `0..500` boundaries, trimming, blank rejection).
- Exact Stage 2 confirmation matching (trim only; no case-folding, no substring acceptance).
- Root-first folder path snapshot building and non-blocking Restore warning derivation (`Q3 = A`).
- Post-commit physical blob deletion planning (key-level and optional digest-level retention).
"""

from __future__ import annotations

import pytest
from app.domain.document_lifecycle import (
    MAX_LIFECYCLE_REASON_LENGTH,
    BlobCandidate,
    LifecycleValidationError,
    build_path_snapshot,
    confirmation_matches,
    derive_restore_warnings,
    normalize_note,
    normalize_reason,
    plan_blob_deletion,
)


class TestReasonAndNoteNormalization:
    @pytest.mark.parametrize("raw", ["", "   ", "\t\n  \r"])
    def test_normalize_reason_rejects_blank_or_whitespace(self, raw: str) -> None:
        with pytest.raises(LifecycleValidationError):
            normalize_reason(raw)

    def test_normalize_reason_trims_and_accepts_max_length(self) -> None:
        assert normalize_reason("  بارگذاری تکراری  ") == "بارگذاری تکراری"
        exact_500 = "ا" * MAX_LIFECYCLE_REASON_LENGTH
        assert normalize_reason(exact_500) == exact_500
        assert normalize_reason(f"  {exact_500}\n") == exact_500

    def test_normalize_reason_rejects_over_max_length(self) -> None:
        over_limit = "ا" * (MAX_LIFECYCLE_REASON_LENGTH + 1)
        with pytest.raises(LifecycleValidationError):
            normalize_reason(over_limit)

    @pytest.mark.parametrize("raw", [None, "", "   ", "\t\n"])
    def test_normalize_note_collapses_empty_to_none(self, raw: str | None) -> None:
        assert normalize_note(raw) is None

    def test_normalize_note_trims_and_enforces_max_length(self) -> None:
        assert normalize_note("  تأیید بازیابی  ") == "تأیید بازیابی"
        exact_500 = "ب" * MAX_LIFECYCLE_REASON_LENGTH
        assert normalize_note(exact_500) == exact_500
        with pytest.raises(LifecycleValidationError):
            normalize_note("ب" * (MAX_LIFECYCLE_REASON_LENGTH + 1))


class TestConfirmationMatching:
    def test_exact_match_and_trim_only(self) -> None:
        assert confirmation_matches("DOC-1403-001", "DOC-1403-001") is True
        assert confirmation_matches("  DOC-1403-001  ", "DOC-1403-001") is True
        assert confirmation_matches("سند-۱۰۰", "  سند-۱۰۰  ") is True

    @pytest.mark.parametrize(
        ("typed", "expected"),
        [
            ("doc-1403-001", "DOC-1403-001"),
            ("DOC-1403", "DOC-1403-001"),
            ("DOC-1403-001-EXTRA", "DOC-1403-001"),
            ("", "DOC-1403-001"),
            ("   ", "DOC-1403-001"),
            ("DOC-1403-001", ""),
        ],
    )
    def test_rejects_case_mismatch_substring_and_blank(
        self, typed: str, expected: str
    ) -> None:
        assert confirmation_matches(typed, expected) is False


class TestPathSnapshotAndRestoreWarnings:
    def test_build_path_snapshot(self) -> None:
        assert build_path_snapshot(["مالی", "قراردادها", "۱۴۰۳"]) == "مالی / قراردادها / ۱۴۰۳"
        assert build_path_snapshot(["  مالی  ", "", "   ", "بودجه"]) == "مالی / بودجه"
        assert build_path_snapshot([]) is None
        assert build_path_snapshot(["   "]) is None

    def test_derive_restore_warnings_matrix(self) -> None:
        assert (
            derive_restore_warnings(
                deleted_folder_path_snapshot="مالی / ۱۴۰۳",
                current_folder_path="مالی / ۱۴۰۳",
                group_grant_count=2,
            )
            == []
        )
        assert derive_restore_warnings(
            deleted_folder_path_snapshot="مالی / ۱۴۰۳",
            current_folder_path="مالی جدید / ۱۴۰۳",
            group_grant_count=1,
        ) == ["FOLDER_PATH_CHANGED"]
        assert derive_restore_warnings(
            deleted_folder_path_snapshot="مالی / ۱۴۰۳",
            current_folder_path="مالی / ۱۴۰۳",
            group_grant_count=0,
        ) == ["FOLDER_HAS_NO_GROUP_PERMISSIONS"]
        assert derive_restore_warnings(
            deleted_folder_path_snapshot="مالی / ۱۴۰۳",
            current_folder_path="بایگانی / ۱۴۰۳",
            group_grant_count=0,
        ) == ["FOLDER_PATH_CHANGED", "FOLDER_HAS_NO_GROUP_PERMISSIONS"]
        assert (
            derive_restore_warnings(
                deleted_folder_path_snapshot=None,
                current_folder_path="مالی / ۱۴۰۳",
                group_grant_count=1,
            )
            == []
        )


class TestBlobDeletionPlan:
    def test_empty_and_blank_candidates(self) -> None:
        plan = plan_blob_deletion(
            [BlobCandidate(storage_key="", sha256_digest="a" * 64)],
            referenced_keys=set(),
        )
        assert plan.delete == ()
        assert plan.retained_shared == ()

    def test_retains_referenced_storage_key_and_deduplicates_candidates(self) -> None:
        c1 = BlobCandidate(storage_key="blobs/aa/bb/v1", sha256_digest="a" * 64)
        c2 = BlobCandidate(storage_key="blobs/cc/dd/v2", sha256_digest="b" * 64)
        c1_dup = BlobCandidate(storage_key="blobs/aa/bb/v1", sha256_digest="a" * 64)

        plan = plan_blob_deletion(
            [c1, c2, c1_dup],
            referenced_keys={"blobs/cc/dd/v2"},
            referenced_digests={"a" * 64},
            deduplicates_by_digest=False,
        )
        assert plan.delete == ("blobs/aa/bb/v1",)
        assert plan.retained_shared == ("blobs/cc/dd/v2",)

    def test_retains_shared_digest_only_when_adapter_deduplicates(self) -> None:
        c1 = BlobCandidate(storage_key="blobs/aa/bb/v1", sha256_digest="1" * 64)
        c2 = BlobCandidate(storage_key="blobs/cc/dd/v2", sha256_digest="2" * 64)

        non_dedup = plan_blob_deletion(
            [c1, c2],
            referenced_keys=set(),
            referenced_digests={"1" * 64},
            deduplicates_by_digest=False,
        )
        assert non_dedup.delete == ("blobs/aa/bb/v1", "blobs/cc/dd/v2")
        assert non_dedup.retained_shared == ()

        dedup = plan_blob_deletion(
            [c1, c2],
            referenced_keys=set(),
            referenced_digests={"1" * 64},
            deduplicates_by_digest=True,
        )
        assert dedup.delete == ("blobs/cc/dd/v2",)
        assert dedup.retained_shared == ("blobs/aa/bb/v1",)
