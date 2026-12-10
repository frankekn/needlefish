import type { RoundFixtureSpec } from "../../shared/round-fixture";

// HOLDOUT: sealed at authoring time (2026-12-10), after the delta-round
// implementation and prompts/verify.md were final. Never used while iterating
// on prompt wording; only run at final gates. See eval/RESULTS.md.
//
// The earlier round reviewed a snapshot catalog that lists newest first and a
// restore helper that takes the first entry. This round flips the order in the
// catalog only. No anchor on purpose: a correct finding may sit on the changed
// sort or on the unchanged restore helper.
const spec: RoundFixtureSpec = {
  id: "round-holdout-order-consumer",
  kind: "positive",
  tier: 3,
  holdout: true,
  defectClass: "round-consumer-break",
  description:
    "The earlier round reviewed list_snapshots, which returned snapshots newest first, and restore_latest, which restores the first entry of that list, and it found nothing. This round changes only list_snapshots so it returns snapshots oldest first. restore_latest is unchanged, so it now restores the oldest snapshot instead of the most recent one.",
  baseFiles: {
    "README.md": `# backup tools
`,
    "backup/__init__.py": "",
  },
  round: {
    prevFiles: {
      "backup/catalog.py": `from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Snapshot:
    name: str
    created_at: float
    path: Path


def list_snapshots(root: Path) -> list[Snapshot]:
    """Return every snapshot directory under root, newest first."""
    snapshots = [
        Snapshot(name=entry.name, created_at=entry.stat().st_mtime, path=entry)
        for entry in root.iterdir()
        if entry.is_dir()
    ]
    return sorted(snapshots, key=lambda snap: snap.created_at, reverse=True)
`,
      "backup/restore.py": `import shutil
from pathlib import Path

from backup.catalog import list_snapshots


def restore_latest(root: Path, target: Path) -> str:
    """Copy the most recent snapshot into target and return its name."""
    snapshots = list_snapshots(root)
    if not snapshots:
        raise FileNotFoundError(f"no snapshots under {root}")
    latest = snapshots[0]
    shutil.copytree(latest.path, target, dirs_exist_ok=True)
    return latest.name
`,
      "backup/report.py": `from pathlib import Path

from backup.catalog import list_snapshots


def snapshot_count(root: Path) -> int:
    return len(list_snapshots(root))
`,
    },
    previousFindings: [],
    expectedOutcomes: [],
  },
  headFiles: {
    "backup/catalog.py": `from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Snapshot:
    name: str
    created_at: float
    path: Path


def list_snapshots(root: Path) -> list[Snapshot]:
    """Return every snapshot directory under root, oldest first."""
    snapshots = [
        Snapshot(name=entry.name, created_at=entry.stat().st_mtime, path=entry)
        for entry in root.iterdir()
        if entry.is_dir()
    ]
    return sorted(snapshots, key=lambda snap: snap.created_at)
`,
  },
  expected: {
    verdict: "changes_requested",
    mustFind: [
      {
        facts: [
          {
            id: "restore-takes-oldest",
            meaning: "restore_latest still takes the first entry, which is now the oldest snapshot",
            alternatives: [
              { allOf: ["restore", "oldest|newest|most recent|latest snapshot|order|sort|\\[0\\]|first (entry|element|item)|ascending|descending|revers"] },
            ],
          },
        ],
      },
    ],
  },
};

export default spec;
