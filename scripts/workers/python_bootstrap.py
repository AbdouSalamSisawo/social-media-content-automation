"""Starts the Motia Python runtime and exits if the launching process dies.

A parent killed on Windows does not take its children with it, so this
bootstrap watches the parent and exits when it is gone. That keeps an
orphaned Python worker from lingering after the engine stops or restarts.
"""

from __future__ import annotations

import os
import sys
import threading
import time


def _watch_parent_windows(parent_pid: int) -> None:
    import ctypes
    from ctypes import wintypes

    synchronize = 0x00100000
    infinite = 0xFFFFFFFF
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.OpenProcess.restype = wintypes.HANDLE
    kernel32.OpenProcess.argtypes = (wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)
    handle = kernel32.OpenProcess(synchronize, False, parent_pid)
    if not handle:
        os._exit(0)  # parent already gone
    kernel32.WaitForSingleObject(handle, infinite)
    os._exit(0)


def _watch_parent_posix(parent_pid: int) -> None:
    while os.getppid() == parent_pid:
        time.sleep(2)
    os._exit(0)


def main() -> None:
    parent_pid = os.getppid()
    watcher = _watch_parent_windows if os.name == "nt" else _watch_parent_posix
    threading.Thread(target=watcher, args=(parent_pid,), daemon=True).start()

    repo_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    if repo_root not in sys.path:
        sys.path.insert(0, repo_root)

    from motia.cli import main as motia_main

    sys.argv = ["motia", *sys.argv[1:]]
    motia_main()


if __name__ == "__main__":
    main()
