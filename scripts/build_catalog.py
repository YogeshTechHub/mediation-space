#!/usr/bin/env python3
"""Build src/data/catalog.json from the Google Drive destination manifest."""

from __future__ import annotations

import argparse
import json
import re
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

DEFAULT_MANIFEST_PATH = Path(
    r"C:\Users\Yogesh\.gemini\antigravity\brain\b2ffbd78-6a18-4b8a-a6f9-1e3a0d32db93\scratch\headspace_dest_manifest.json"
)
DEFAULT_OUTPUT_PATH = Path(__file__).resolve().parent.parent / "src" / "data" / "catalog.json"

SECTIONS = ("packs", "singles", "sleep", "kids", "minis", "animations", "music")

PALETTES: dict[str, dict[str, str]] = {
    "Foundation": {
        "primary": "#F47D31",
        "secondary": "#FDBA74",
        "accent": "#EA580C",
        "background": "#FFF7ED",
        "text": "#292524",
    },
    "Health": {
        "primary": "#4A9B8E",
        "secondary": "#99F6E4",
        "accent": "#0F766E",
        "background": "#F0FDFA",
        "text": "#1E293B",
    },
    "Brave": {
        "primary": "#D97757",
        "secondary": "#FDBA74",
        "accent": "#C2410C",
        "background": "#FEF3C7",
        "text": "#292524",
    },
    "Happiness": {
        "primary": "#F59E0B",
        "secondary": "#FDE68A",
        "accent": "#D97706",
        "background": "#FFFBEB",
        "text": "#292524",
    },
    "Work & Performance": {
        "primary": "#3B82F6",
        "secondary": "#BFDBFE",
        "accent": "#1D4ED8",
        "background": "#EFF6FF",
        "text": "#1E293B",
    },
    "Students": {
        "primary": "#8B5CF6",
        "secondary": "#DDD6FE",
        "accent": "#6D28D9",
        "background": "#F5F3FF",
        "text": "#1E1B4B",
    },
    "Headspace Pro": {
        "primary": "#334155",
        "secondary": "#CBD5E1",
        "accent": "#F47D31",
        "background": "#F8FAFC",
        "text": "#0F172A",
    },
    "Sport": {
        "primary": "#10B981",
        "secondary": "#A7F3D0",
        "accent": "#047857",
        "background": "#ECFDF5",
        "text": "#064E3B",
    },
    "sleep": {
        "primary": "#312E81",
        "secondary": "#6366F1",
        "accent": "#A5B4FC",
        "background": "#1E1B4B",
        "text": "#F8FAFC",
    },
    "kids": {
        "primary": "#EC4899",
        "secondary": "#FBCFE8",
        "accent": "#F59E0B",
        "background": "#FDF2F8",
        "text": "#3B0764",
    },
    "minis": {
        "primary": "#E11D48",
        "secondary": "#FECDD3",
        "accent": "#BE123C",
        "background": "#FFF1F2",
        "text": "#292524",
    },
    "animations": {
        "primary": "#F97316",
        "secondary": "#FED7AA",
        "accent": "#7C3AED",
        "background": "#FFF7ED",
        "text": "#1E293B",
    },
    "singles": {
        "primary": "#0EA5E9",
        "secondary": "#BAE6FD",
        "accent": "#0284C7",
        "background": "#F0F9FF",
        "text": "#0F172A",
    },
}


def strip_number_prefix(label: str) -> str:
    """Remove leading '1 - ' style ordering prefixes."""
    return re.sub(r"^\d+\s*-\s*", "", label).strip()


def natural_sort_key(name: str) -> list[Any]:
    """Sort strings with embedded numbers in human order (Day 2 before Day 10)."""
    parts = re.split(r"(\d+)", name.lower())
    return [int(part) if part.isdigit() else part for part in parts]


def slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug or "item"


def clean_track_title(filename: str) -> str:
    stem = re.sub(r"\.(mp3|mp4)$", "", filename, flags=re.IGNORECASE).strip()
    stem = re.sub(r"^(Headspace|Single|Sound)\s*-\s*", "", stem, flags=re.IGNORECASE)
    return stem.strip()


def parse_duration_seconds(filename: str) -> int | None:
    match = re.search(r"(\d+)\s*min\b", filename, flags=re.IGNORECASE)
    if match:
        return int(match.group(1)) * 60
    return None


def classify_folder(rel_path: str) -> tuple[str, str]:
    """Return (section, category) for any manifest rel_path."""
    parts = rel_path.split("/")
    top = parts[0]

    if top == "Kids":
        return "kids", "Kids"
    if top == "Packs":
        category = strip_number_prefix(parts[1]) if len(parts) > 1 else "Packs"
        return "packs", category
    if top == "Singles":
        sub = strip_number_prefix(parts[1]) if len(parts) > 1 else "Singles"
        if sub in {"Good Night", "Sleep Sounds"}:
            return "sleep", sub
        if sub == "SOS":
            return "minis", "SOS & Quick Resets"
        return "singles", sub
    return "singles", top


def build_track(file_entry: dict[str, Any], order: int) -> dict[str, Any]:
    name = file_entry["name"]
    ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
    track: dict[str, Any] = {
        "id": file_entry["id"],
        "name": name,
        "title": clean_track_title(name),
        "mimeType": file_entry["mimeType"],
        "extension": ext,
        "driveFileId": file_entry["id"],
        "order": order,
    }
    duration = parse_duration_seconds(name)
    if duration is not None:
        track["durationSeconds"] = duration
    size_raw = file_entry.get("size")
    if size_raw is not None:
        try:
            track["sizeBytes"] = int(size_raw)
        except (TypeError, ValueError):
            pass
    return track


def make_description(section: str, category: str, title: str, count: int) -> str:
    if section == "packs":
        return f"{count}-session guided meditation pack in {category}: {title}."
    if section == "sleep":
        return f"{count} calming sleep tracks for {title.lower()} and restful nights."
    if section == "kids":
        return f"{count} playful mindfulness sessions tailored for {title}."
    if section == "minis":
        return f"{count} quick reset sessions for {title.lower()} whenever you need a breather."
    if section == "animations":
        return f"{count} animated visual guides and pack introductions for {title}."
    return f"{count} standalone meditation sessions for {title.lower()}."


def build_catalog(manifest: dict[str, Any]) -> dict[str, Any]:
    folders: list[dict[str, Any]] = manifest["folders"]
    files: list[dict[str, Any]] = manifest["files"]

    files_by_dir: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for file_entry in files:
        files_by_dir[file_entry["rel_dir"]].append(file_entry)

    sections: dict[str, list[dict[str, Any]]] = {s: [] for s in SECTIONS}
    folder_counts: dict[str, int] = {s: 0 for s in SECTIONS}
    file_counts: dict[str, int] = {s: 0 for s in SECTIONS}

    animation_groups: dict[str, list[dict[str, Any]]] = defaultdict(list)

    for folder in sorted(folders, key=lambda f: natural_sort_key(f["rel_path"])):
        rel_path = folder["rel_path"]
        section, category = classify_folder(rel_path)
        folder_counts[section] += 1

        dir_files = files_by_dir.get(rel_path, [])
        if not dir_files:
            continue

        audio_files = []
        video_files = []
        for f in sorted(dir_files, key=lambda item: natural_sort_key(item["name"])):
            ext = f["name"].rsplit(".", 1)[-1].lower() if "." in f["name"] else ""
            if ext == "mp4" or f.get("mimeType", "").startswith("video/"):
                video_files.append(f)
            else:
                audio_files.append(f)

        if video_files:
            animation_groups[f"{category} — {strip_number_prefix(folder['name'])}"].extend(video_files)

        if not audio_files:
            continue

        title = strip_number_prefix(folder["name"])
        palette = PALETTES.get(category) or PALETTES.get(section) or PALETTES["singles"]
        tracks = [build_track(f, idx) for idx, f in enumerate(audio_files, start=1)]
        file_counts[section] += len(tracks)

        sections[section].append(
            {
                "id": folder["id"],
                "title": title,
                "section": section,
                "category": category,
                "description": make_description(section, category, title, len(tracks)),
                "colorPalette": palette,
                "tracks": tracks,
                "trackCount": len(tracks),
                "tags": [section, category.lower(), slugify(title)],
            }
        )

    for group_title, video_files in sorted(
        animation_groups.items(), key=lambda kv: natural_sort_key(kv[0])
    ):
        sorted_videos = sorted(video_files, key=lambda item: natural_sort_key(item["name"]))
        tracks = [build_track(f, idx) for idx, f in enumerate(sorted_videos, start=1)]
        file_counts["animations"] += len(tracks)
        category = group_title.split(" — ", 1)[0]
        sections["animations"].append(
            {
                "id": f"anim-{slugify(group_title)}",
                "title": group_title,
                "section": "animations",
                "category": category,
                "description": make_description("animations", category, group_title, len(tracks)),
                "colorPalette": PALETTES["animations"],
                "tracks": tracks,
                "trackCount": len(tracks),
                "tags": ["animations", "video", slugify(category)],
            }
        )

    total_folders = sum(folder_counts.values())
    total_files = sum(file_counts.values())

    if total_folders != manifest["folder_count"]:
        raise ValueError(
            f"Folder count mismatch: catalog={total_folders}, manifest={manifest['folder_count']}"
        )
    if total_files != manifest["file_count"]:
        raise ValueError(
            f"File count mismatch: catalog={total_files}, manifest={manifest['file_count']}"
        )

    seen_ids = {
        track["driveFileId"]
        for items in sections.values()
        for item in items
        for track in item["tracks"]
    }
    if len(seen_ids) != manifest["file_count"]:
        raise ValueError(
            f"Unique file ID count mismatch: {len(seen_ids)} != {manifest['file_count']}"
        )

    return {
        "stats": {
            "totalFolders": total_folders,
            "totalFiles": total_files,
            "bySection": {
                section: {
                    "folders": folder_counts[section],
                    "files": file_counts[section],
                }
                for section in SECTIONS
            },
            "generatedAt": datetime.now(timezone.utc).isoformat(),
            "targetRootId": manifest.get("target_root_id", ""),
        },
        "sections": sections,
        "musicMetadata": {
            "enabled": False,
            "description": "Ready for Yogesh's curated focus, ambient, and instrumental music collection.",
            "supportedFormats": ["mp3", "m4a", "flac", "ogg", "wav"],
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Build Mediation Space catalog.json")
    parser.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST_PATH)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT_PATH)
    args = parser.parse_args()

    with args.manifest.open("r", encoding="utf-8") as fh:
        manifest = json.load(fh)

    catalog = build_catalog(manifest)

    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("w", encoding="utf-8") as fh:
        json.dump(catalog, fh, indent=2, ensure_ascii=False)
        fh.write("\n")

    stats = catalog["stats"]
    print(f"Wrote {args.output}")
    print(f"Total folders: {stats['totalFolders']}, Total files: {stats['totalFiles']}")
    for section, counts in stats["bySection"].items():
        print(
            f"  {section:11s}: items={len(catalog['sections'][section]):2d}, "
            f"folders={counts['folders']:2d}, files={counts['files']:3d}"
        )


if __name__ == "__main__":
    main()
