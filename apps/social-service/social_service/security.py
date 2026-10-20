"""Internal token check and the media path guard."""
import hmac
import os
from pathlib import Path


def token_ok(given: str | None) -> bool:
    expected = os.environ.get("SOCIAL_SERVICE_TOKEN", "")
    return bool(expected) and bool(given) and hmac.compare_digest(given.encode(), expected.encode())


class PathRejected(ValueError):
    pass


def storage_root() -> Path:
    root = os.environ.get("STORAGE_LOCAL_DIR", "")
    if not root:
        raise PathRejected("STORAGE_LOCAL_DIR belum diatur.")
    return Path(root).resolve()


def media_path(path: str) -> Path:
    """An existing file under the storage directory (realpath, so no ../ or symlink escapes)."""
    root = storage_root()
    resolved = Path(path).resolve()
    if resolved != root and root not in resolved.parents:
        raise PathRejected("Lokasi file media tidak diizinkan.")
    if not resolved.is_file():
        raise PathRejected("File media tidak ditemukan.")
    return resolved
