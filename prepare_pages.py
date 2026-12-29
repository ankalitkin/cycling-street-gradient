"""Build the local gh-pages branch from the atlas. Never push or switch branches."""

import json
import os
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parent
SITE = ROOT / "web"
REF = "refs/heads/gh-pages"

# Only these runtime files, numerical tiles and lookup blocks belong online.
STATIC_FILES = (
    ".nojekyll",
    "index.html",
    "style.css",
    "map.js",
    "inspect.js",
    "pdf.js",
    "image.js",
    "render-image.js",
    "palette.js",
    "labels.js",
    "search.js",
    "coverage.js",
    "vendor/leaflet.js",
    "vendor/leaflet.css",
    "vendor/LICENSE",
    "vendor/jspdf.umd.min.js",
    "vendor/jspdf.LICENSE",
)


def site_files():
    for name in STATIC_FILES:
        yield SITE / name
    manifest = (SITE / "coverage.js").read_text(encoding="utf-8")
    columns = json.loads(manifest.removeprefix("const tileRows = ").removesuffix(";"))
    levels = set()
    for key, rows in columns.items():
        zoom, x = map(int, key.split("/"))
        levels.add(zoom)
        for y in rows:
            yield SITE / "tiles" / str(zoom) / str(x) / f"{int(y)}.png"
    if levels != set(range(12, 19)):
        raise ValueError("Build z12 through z18 and run pipeline/manifest.py first")
    blocks = sorted((SITE / "details").glob("*_*.js"))
    if not blocks:
        raise ValueError("Build inspection data with pipeline/details.py first")
    for path in blocks:
        x, y = path.stem.split("_")
        if not (x.isdecimal() and y.isdecimal()):
            raise ValueError(f"Unexpected lookup file {path}")
        yield path


def prepare():
    git_dir = subprocess.check_output(
        ["git", "rev-parse", "--absolute-git-dir"], cwd=ROOT, text=True
    ).strip()
    with tempfile.TemporaryDirectory() as temporary:
        env = dict(
            os.environ,
            GIT_DIR=git_dir,
            GIT_WORK_TREE=str(SITE),
            GIT_INDEX_FILE=str(Path(temporary) / "index"),
        )

        def git(*args, payload=None):
            return (
                subprocess.check_output(
                    ["git", *args], cwd=SITE, env=env, input=payload
                )
                .decode()
                .strip()
            )

        if f"branch {REF}" in git("worktree", "list", "--porcelain").splitlines():
            raise SystemExit("Switch the gh-pages worktree to another branch first.")
        paths = []
        size = 0
        for path in site_files():
            if path.resolve() != path or not path.is_file():
                raise ValueError(f"Missing file or symlink: {path}")
            size += path.stat().st_size
            paths.append(path.relative_to(SITE).as_posix().encode())
        print(f"Static site: {len(paths):,} files, {size:,} bytes", flush=True)
        if size >= 1_000_000_000:
            raise SystemExit("Site exceeds the GitHub Pages size budget")

        # A separate index leaves the source checkout and staging area alone.
        parent = git("for-each-ref", "--format=%(objectname)", REF)
        git("read-tree", "--empty")
        git("update-index", "--add", "-z", "--stdin", payload=b"\0".join(paths) + b"\0")
        tree = git("write-tree")
        if parent and tree == git("rev-parse", parent + "^{tree}"):
            print("gh-pages is already current")
            return
        ancestry = ["-p", parent] if parent else []
        commit = git(
            "commit-tree",
            tree,
            *ancestry,
            "-m",
            "Publish Würzburg gradient atlas through z18",
        )
        git("update-ref", REF, commit, parent or "0" * len(commit))
        print(f"Prepared local gh-pages at {commit}")


if __name__ == "__main__":
    prepare()
