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
DEFAULT_VETHATHIRI_MANIFEST_PATH = Path(__file__).resolve().parent / "vethathiri_manifest.json"
DEFAULT_OUTPUT_PATH = Path(__file__).resolve().parent.parent / "src" / "data" / "catalog.json"

SECTIONS = ("packs", "singles", "sleep", "kids", "minis", "animations", "vethathiri", "music")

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
    "vethathiri": {
        "primary": "#B45309",
        "secondary": "#FDE68A",
        "accent": "#D97706",
        "background": "#FFFBEB",
        "text": "#292524",
    },
}

ELLAM_VALLA_DEIVAM_LYRICS = """தமிழ் வரிகள் (Tamil Lyrics):
எல்லாம் வல்ல தெய்வமது எங்கும் உள்ளது நீக்கமற
சொல்லால் மட்டும் நம்பாதே சுயமாய்ச் சிந்தித்தே தெளிவாய்
வல்லாய் உடலில் இயக்கமவன் வாழ்வில் உயிரில் அறிவும் அவன்
கல்லார் கற்றார் செயல் விளைவாய்க் காணும் இன்ப துன்பமவன்

அவனின் இயக்கம் அணுவாற்றல் அணுவின் கூட்டுப் பக்குவம் நீ
அவனில் தான் நீ; உன்னில் அவன்; அவன் யார்? நீயார்? பிரிவேது?

அவனை மறந்தால் நீ சிறியோன்; அவனை அறிந்தால் நீ பெரியோன்
அவன் நீ ஒன்றாய் அறிந்த இடம் அறிவு முழுமை அது முக்தி!

English Meaning & Transliteration:
1. Ellam valla deivamadhu engum ulladhu neekkamara
   Sollal mattum nambaadhey, suyamai sindhitthey thelivai
   -> The all-powerful Divine pervades everywhere without any gap. Do not accept it merely on others' words; reflect independently and attain clarity.
2. Vallaai udalil iyakkamavan, vaazhvil uyiril arivumavan
   Kallaar katraar seyal vilaivaay, kaanum inba thunbamavan
   -> It is the dynamic force within the body and the consciousness within life; it manifests as the joy and sorrow experienced from the deeds of both the unlettered and the learned.
3. Avanin iyakkam anuvaatral, anuvin koottu pakkuvam nee
   Avanil thaan nee; unnil avan; avan yaar? neeyaar? pirivedhu?
   -> Its movement is atomic energy, and you are the matured harmony of atoms. You exist in the Divine and the Divine exists in you—who is It, who are you, and what separation can exist?
4. Avanai marandhaal nee siriyon; avanai arindhaal nee periyon
   Avan nee ondraay arindha idam, arivu mulumai adhu mukthi!
   -> Forget the Divine and you live small; realize the Divine and you become expansive. Where "It" and "you" are realized as One, that perfection of consciousness is Liberation (Mukthi)."""

VETHATHIRI_TRACK_SPECS: list[dict[str, Any]] = [
    {
        "name": "Body Relaxation By vethathri Maharishi.mp3",
        "title": "Body Relaxation (Udal Thalarthal)",
        "tamilTitle": "உடல் தளர்த்தல் பயிற்சி",
        "durationSeconds": 1110,
        "isPriorityPick": True,
        "description": (
            "Guided autosuggestion body-scan by Yogiraj Vethathiri Maharishi that moves awareness "
            "systematically from toes to crown, relaxing muscles, nerves, internal organs, and brain "
            "cells while evenly distributing bio-magnetism."
        ),
        "recommendedTiming": "Bedtime / Before Sleep (also post-exercise or anytime for acute stress/fatigue)",
        "preferredDays": ["Daily"],
        "benefits": [
            "Induces parasympathetic hypometabolic rest and relieves insomnia",
            "Lowers blood pressure and heart rate naturally",
            "Rests overworked brain cells and evenly distributes bio-magnetism",
        ],
        "posture": "Lie flat on your back (Shavasana), arms and legs slightly apart, palms facing up, eyes gently closed on a flat mat or bed.",
        "level": "Beginner / All Levels",
    },
    {
        "name": "01-Akinai-Thavam.m4a",
        "title": "01 · Agna Thavam (Third-Eye Meditation)",
        "tamilTitle": "ஆக்கினை தவம்",
        "durationSeconds": 1695,
        "description": (
            "The foundational SKY meditation focusing the mind on the Agna chakra (point between the eyebrows) "
            "to awaken Kundalini awareness, observe thoughts, and gently lower brainwave frequency from Beta "
            "(14–40 Hz) to Alpha (8–13 Hz)."
        ),
        "recommendedTiming": "Early Morning (5:00–6:00 AM) or Evening (6:30 PM) on an empty/light stomach",
        "preferredDays": ["Daily"],
        "benefits": [
            "Sharpens concentration and mental clarity",
            "Calms anger, anxiety, and emotional restlessness",
            "Builds core Kundalini awareness before advancing to higher thavams",
        ],
        "posture": "Sit cross-legged (Sukhasana/Padmasana) or upright in a chair with spine straight, hands in lap, eyes closed. Avoid within 2–3 hrs of a heavy meal.",
        "level": "Beginner (Foundation)",
    },
    {
        "name": "02-Thuriya-Thavam-துரிய-தவம.m4a",
        "title": "02 · Thuriya Thavam (Crown Center Meditation)",
        "tamilTitle": "துரிய தவம்",
        "durationSeconds": 1626,
        "description": (
            "Elevates life-force awareness from Agna to the crown (Sahasradara / Brahmarandhra), radiating "
            "gentle wavelike bio-magnetic awareness across the brain to awaken dormant cells and expand consciousness."
        ),
        "recommendedTiming": "Early Morning (5:00–6:00 AM) or Evening (6:30 PM) on an empty stomach",
        "preferredDays": ["Monday", "Daily (post-Agna)"],
        "benefits": [
            "Enhances memory, intellect, and willpower",
            "Deepens inner stillness and mental clarity",
            "Reduces Beta agitation into deep Alpha and Theta waves",
        ],
        "posture": "Upright seated meditation posture, spine erect, light or empty stomach.",
        "level": "Intermediate",
    },
    {
        "name": "03 Thuriyatheetha Thavam  (துரியதீத தவம்).mp3",
        "title": "03 · Thuriyatheetha Thavam (Beyond-Crown Meditation)",
        "tamilTitle": "துரியாதீத தவம்",
        "durationSeconds": 1775,
        "description": (
            "Advanced meditation transcending the crown center to merge individual soul-consciousness with "
            "Absolute Space (Universal Consciousness), clearing deep karmic and genetic imprints when paired "
            "with introspection."
        ),
        "recommendedTiming": "Early Morning (5:00–6:00 AM) or Evening (6:30 PM) in a quiet, uninterrupted environment",
        "preferredDays": ["Sunday", "Tuesday", "Saturday"],
        "benefits": [
            "Guides brainwaves toward deep restorative Delta-range stillness",
            "Dissolves ego boundaries and clears deep genetic imprints",
            "Fosters profound peace and cosmic awareness",
        ],
        "posture": "Seated erect on an empty stomach; recommended after mastering Agna and Thuriya.",
        "level": "Advanced",
    },
    {
        "name": "04_Painjathiria_Thavam_Before_Lunch_பஞ_சேந_திரிய_தவம.m4a",
        "title": "04 · Panchendriya Thavam (Five Senses Meditation)",
        "tamilTitle": "பஞ்சேந்திரிய தவம்",
        "durationSeconds": 1562,
        "description": (
            "Directs bio-magnetic awareness sequentially across the five sensory organs (skin, tongue, nose, "
            "eyes, ears) to harmonize sensory impulses, curb over-indulgence, and conserve vital energy."
        ),
        "recommendedTiming": "Before Lunch (~11:30 AM–1:00 PM on an empty stomach), or Morning/Evening before meals",
        "preferredDays": ["Wednesday"],
        "benefits": [
            "Prevents sensory burnout and emotional dissipation",
            "Builds self-discipline and willpower",
            "Strengthens sensory health and mind-body control",
        ],
        "posture": "Seated upright on an empty stomach (crucial before lunch—never right after eating).",
        "level": "Intermediate",
    },
    {
        "name": "05-Onbathumaiya-Thavam.m4a",
        "title": "05 · Onbathu Maiya Thavam (Nine-Center Meditation)",
        "tamilTitle": "ஒன்பது மைய தவம்",
        "durationSeconds": 1748,
        "description": (
            "Guides focus sequentially through 9 vital psycho-energetic hubs—Mooladhara, Swadhisthana, "
            "Manipuraka, Anahata, Vishuddhi, Agna, Thuriya, Shakthi Kalam, and Shiva Kalam—aligning body, "
            "endocrine glands, and cosmos."
        ),
        "recommendedTiming": "Early Morning (5:00–6:00 AM) or Evening (6:30 PM) on an empty stomach",
        "preferredDays": ["Weekly / Satsang", "Full Moon / New Moon", "Weekend"],
        "benefits": [
            "Regulates endocrine gland secretions",
            "Supports healthy blood pressure, pulse, and BMI",
            "Sharpens intellect and harmonizes relationships",
        ],
        "posture": "Seated upright with steady, unhurried breathing.",
        "level": "Intermediate / Advanced",
    },
    {
        "name": "06-Panchabootha-Navagraha-Thavam.m4a",
        "title": "06 · Panchabootha Navagraha Thavam (Five Elements & Nine Planets)",
        "tamilTitle": "பஞ்சபூத நவக்கிரக தவம்",
        "durationSeconds": 1336,
        "description": (
            "Cosmic harmonization meditation attuning individual bio-magnetism with the Five Elements "
            "(Panchabootha: Earth, Water, Fire, Air, Space) and Nine Planetary influences (Navagraha)."
        ),
        "recommendedTiming": "Early Morning (5:00–6:00 AM) or Evening (6:30 PM) on an empty stomach",
        "preferredDays": ["Thursday", "Full Moon (Pournami)", "New Moon (Amavasya)"],
        "benefits": [
            "Neutralizes emotional and lunar tides",
            "Harmonizes elemental imbalances in body and mind",
            "Converts planetary and cosmic friction into positive vitality",
        ],
        "posture": "Seated upright facing north or east in a calm space.",
        "level": "Intermediate / Advanced",
    },
    {
        "name": "07-Nithyananda-Thavam.m4a",
        "title": "07 · Nithyananda Thavam (Eternal Bliss Cellular Meditation)",
        "tamilTitle": "நித்யானந்த தவம்",
        "durationSeconds": 698,
        "description": (
            "Deeply cooling, restorative meditation (Nithya = eternal, Ananda = bliss) that radiates "
            "harmonized bio-magnetic energy throughout every organ and cell of the body to anchor lasting inner joy."
        ),
        "recommendedTiming": "Early Morning (5:00–6:00 AM), Evening (6:30 PM), or Midday/Pre-rest reset on a light stomach",
        "preferredDays": ["Weekly / Weekend", "Anytime for cellular cooling"],
        "benefits": [
            "Cools excess mental and energetic heat",
            "Revitalizes body cells and internal organs",
            "Cultivates unconditional joy independent of external events",
        ],
        "posture": "Seated upright (or relaxed seated posture) with a gentle smile and eyes closed.",
        "level": "Advanced",
    },
    {
        "name": "08-Shanthi-Thavam.m4a",
        "title": "08 · Shanthi Thavam (Peace & Grounding Meditation)",
        "tamilTitle": "சாந்தி தவம்",
        "durationSeconds": 946,
        "description": (
            "Grounding meditation at the Mooladhara (root center at base of spine) designed to bring excess "
            "upward energy and heat down from the head, storing vital force safely in the body's battery."
        ),
        "recommendedTiming": "Evening (6:30 PM) or Morning, whenever feeling head-heavy, tense, or over-stimulated",
        "preferredDays": ["Friday", "2x Weekly (paired with crown practices)"],
        "benefits": [
            "Relieves headaches and excess heat from intense meditation",
            "Converts mental energy into physical vitality",
            "Lowers stress and promotes deep grounding",
        ],
        "posture": "Seated upright, steady breath, empty or light stomach.",
        "level": "Beginner / Grounding",
    },
    {
        "name": "09-Irainilai-Thavam.m4a",
        "title": "09 · Irainilai Thavam (Divine State / Absolute Space Meditation)",
        "tamilTitle": "இறைநிலை தவம்",
        "durationSeconds": 1042,
        "description": (
            "The pinnacle SKY meditation—dissolving individual mind-waves into formless, all-pervading "
            "Absolute Space (Irainilai / Pure Consciousness) to realize oneness with the Divine."
        ),
        "recommendedTiming": "Early Morning (Brahma Muhurta / 5:00–6:00 AM) or Quiet Evening (6:30 PM)",
        "preferredDays": ["Advanced Practice", "Weekend Satsang"],
        "benefits": [
            "Dissolves ego-consciousness into universal stillness",
            "Brings supreme equanimity and philosophical clarity",
            "Deepens spiritual liberation (Arivu Mulumai)",
        ],
        "posture": "Seated upright in stillness on an empty stomach.",
        "level": "Advanced (Pinnacle)",
    },
    {
        "name": "Sky-yoga-exercises-Audio-Guide-Iraithedal.m4a",
        "title": "SKY Simplified Physical Exercises Audio Guide (Iraithedal)",
        "tamilTitle": "எளியமுறை உடற்பயிற்சி வழிகாட்டி (இறைத்தேடல்)",
        "durationSeconds": 2700,
        "description": (
            "Complete 45-minute guided audio companion for Vethathiri Maharishi's Simplified Physical Exercises—"
            "Hand, Leg (with foot reflexology), Neuro-Muscular Breathing, Eye exercises, Kapalabhati, "
            "Makarasana, Acupressure, and Body Relaxation—regulating blood, heat, air, energy, and bio-magnetism."
        ),
        "recommendedTiming": "Early Morning (5:30–7:00 AM) or Evening before dinner on an empty stomach",
        "preferredDays": ["Daily"],
        "benefits": [
            "Improves joint mobility, lung capacity, spine flexibility, and vision",
            "Supports healthy digestion and neuro-muscular tone",
            "Regulates blood, heat, air, and bio-magnetic circulation",
        ],
        "posture": "Standing, seated, and lying on a yoga mat with comfortable clothing and space to stretch arms and legs.",
        "level": "Beginner / All Levels",
    },
    {
        "name": "எல_லாம_வல_ல_தெய_வம_vethathiri_maharishi_வேதாத_திரியகல_வி.m4a",
        "title": "Ellam Valla Deivam (Universal Prayer / Irai Vanakkam)",
        "tamilTitle": "எல்லாம் வல்ல தெய்வமது (இறை வணக்கம்)",
        "durationSeconds": 162,
        "description": (
            "Vethathiri Maharishi's iconic 4-stanza Tamil philosophical invocation reminding seekers to realize "
            "the omnipresent Divine through self-inquiry (Iraithedal) rather than blind dogma—recognizing the "
            "atomic force, life, and consciousness within as one with the Absolute."
        ),
        "recommendedTiming": "Any time immediately before meditation, exercises, or study (2m 42s tune-up)",
        "preferredDays": ["Daily"],
        "benefits": [
            "Shifts mindset from ego/body-consciousness to cosmic oneness in under 3 minutes",
            "Inspires rational self-inquiry (Suyamai Sindhithey Thelivai)",
            "Traditional opening invocation for SKY Yoga practice",
        ],
        "posture": "Seated calmly with hands folded or resting in lap before starting a session.",
        "level": "All Levels (Invocation)",
        "lyrics": ELLAM_VALLA_DEIVAM_LYRICS,
    },
]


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


def build_vethathiri_section(vethathiri_manifest: dict[str, Any]) -> tuple[dict[str, Any], int]:
    """Build the curated Vethathiri Maharishi / SKY Yoga catalog item and file count."""
    files_by_name = {f["name"]: f for f in vethathiri_manifest.get("files", [])}
    missing = [spec["name"] for spec in VETHATHIRI_TRACK_SPECS if spec["name"] not in files_by_name]
    if missing:
        raise ValueError(f"Missing expected Vethathiri manifest files: {missing}")

    extra = sorted(set(files_by_name) - {spec["name"] for spec in VETHATHIRI_TRACK_SPECS})
    if extra:
        raise ValueError(f"Unexpected Vethathiri manifest files without metadata specs: {extra}")

    tracks: list[dict[str, Any]] = []
    for order, spec in enumerate(VETHATHIRI_TRACK_SPECS, start=1):
        file_entry = files_by_name[spec["name"]]
        track = build_track(file_entry, order)
        for key in (
            "title",
            "tamilTitle",
            "description",
            "recommendedTiming",
            "preferredDays",
            "benefits",
            "posture",
            "level",
            "isPriorityPick",
            "lyrics",
            "durationSeconds",
        ):
            if key in spec:
                track[key] = spec[key]
        tracks.append(track)

    folder_id = vethathiri_manifest["folder_id"]
    folder_name = vethathiri_manifest.get("folder_name", "Vethathiri Maharishi Meditation")
    item = {
        "id": folder_id,
        "title": folder_name,
        "section": "vethathiri",
        "category": "SKY Yoga & Thavam",
        "description": (
            "Authentic Simplified Kundalini Yoga (SKY) guided meditations, Body Relaxation, "
            "Simplified Physical Exercises, and Universal Prayer (Ellam Valla Deivam) by "
            "Yogiraj Vethathiri Maharishi."
        ),
        "colorPalette": PALETTES["vethathiri"],
        "tracks": tracks,
        "trackCount": len(tracks),
        "tags": ["vethathiri", "sky-yoga", "thavam", "body-relaxation", "tamil"],
    }
    return item, len(tracks)


def build_catalog(
    manifest: dict[str, Any],
    vethathiri_manifest: dict[str, Any] | None = None,
) -> dict[str, Any]:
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

    expected_folders = manifest["folder_count"]
    expected_files = manifest["file_count"]

    if vethathiri_manifest is not None:
        vethathiri_item, vethathiri_file_count = build_vethathiri_section(vethathiri_manifest)
        sections["vethathiri"].append(vethathiri_item)
        folder_counts["vethathiri"] += 1
        file_counts["vethathiri"] += vethathiri_file_count
        expected_folders += 1
        expected_files += vethathiri_manifest["file_count"]

    total_folders = sum(folder_counts.values())
    total_files = sum(file_counts.values())

    if total_folders != expected_folders:
        raise ValueError(
            f"Folder count mismatch: catalog={total_folders}, expected={expected_folders}"
        )
    if total_files != expected_files:
        raise ValueError(
            f"File count mismatch: catalog={total_files}, expected={expected_files}"
        )

    seen_ids = {
        track["driveFileId"]
        for items in sections.values()
        for item in items
        for track in item["tracks"]
    }
    if len(seen_ids) != expected_files:
        raise ValueError(
            f"Unique file ID count mismatch: {len(seen_ids)} != {expected_files}"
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
    parser.add_argument(
        "--vethathiri-manifest", type=Path, default=DEFAULT_VETHATHIRI_MANIFEST_PATH
    )
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT_PATH)
    args = parser.parse_args()

    with args.manifest.open("r", encoding="utf-8") as fh:
        manifest = json.load(fh)

    vethathiri_manifest = None
    if args.vethathiri_manifest.exists():
        with args.vethathiri_manifest.open("r", encoding="utf-8") as fh:
            vethathiri_manifest = json.load(fh)

    catalog = build_catalog(manifest, vethathiri_manifest)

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
