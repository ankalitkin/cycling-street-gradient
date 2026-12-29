"""Download the native DGM1 tiles into terrain/, preserving existing files."""

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess

TERRAIN = Path("terrain")
BASE_URL = "https://download1.bayernwolke.de/a/dgm/dgm1"


def download(name):
    target = TERRAIN / name
    if target.exists():
        return True
    partial = target.with_suffix(".part")
    command = [
        "curl",
        "--fail",
        "--silent",
        "--location",
        "--max-time",
        "60",
        "--retry",
        "2",
        f"{BASE_URL}/{name}",
        "--output",
        str(partial),
    ]
    if subprocess.run(command).returncode:
        # A few tiles in the southwest lie outside Bavaria.
        return False
    partial.replace(target)
    return True


if __name__ == "__main__":
    TERRAIN.mkdir(exist_ok=True)
    names = [
        f"{east}_{north}.tif" for east in range(549, 586) for north in range(5496, 5534)
    ]
    with ThreadPoolExecutor(6) as pool:
        missing = [
            name
            for name, success in zip(names, pool.map(download, names))
            if not success
        ]
    print(
        f"{len(names)-len(missing)} tiles available. Check terrain/missing.txt before building."
    )
    (TERRAIN / "missing.txt").write_text("\n".join(missing))
