"""Lookup history persistence operations (planned implementation)."""


def save_lookup(db_path: str, lookup_record: dict) -> int:
    """Save a DNS lookup entry to SQLite history.

    Raises:
        NotImplementedError: History persistence is not implemented yet.
    """
    raise NotImplementedError("Saving lookup history is not implemented yet.")


def get_history(db_path: str, limit: int = 50) -> list[dict]:
    """Retrieve recent DNS lookup history entries.

    Raises:
        NotImplementedError: History retrieval is not implemented yet.
    """
    raise NotImplementedError("Retrieving lookup history is not implemented yet.")


def get_history_by_id(db_path: str, entry_id: int) -> dict | None:
    """Retrieve a single DNS lookup history entry by its ID.

    Raises:
        NotImplementedError: Single-entry history lookup is not implemented yet.
    """
    raise NotImplementedError("Retrieving history entry by ID is not implemented yet.")
