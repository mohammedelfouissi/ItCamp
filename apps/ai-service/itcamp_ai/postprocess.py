"""Contrôle des sorties du modèle (LLM05) : jamais considérées comme fiables."""

import json
import re
from typing import Any

from pydantic import BaseModel, ValidationError

from .prompts import INSUFFICIENT, clean
from .schemas import GeneratedFlashcard, GeneratedQuestion

MAX_ANSWER_CHARS = 12_000
_CITATION = re.compile(r"\s?\[(\d{1,3}(?:\s*,\s*\d{1,3})*)\]")
_CODE = re.compile(r"(```.*?(?:```|\Z)|`[^`\n]*`)", re.DOTALL)


def process_answer(text: str, passage_count: int, tag: str) -> tuple[str, list[int], bool]:
    """Renvoie (texte, citations valides, suffisant). Les numéros inventés sont retirés du texte."""
    text = clean(text).replace(tag, "").strip()[:MAX_ANSWER_CHARS]
    if text.strip(" .*`[]\n").upper() == INSUFFICIENT:
        return "", [], False
    found: set[int] = set()

    def keep(match: re.Match[str]) -> str:
        numbers = [int(n) for n in match.group(1).split(",")]
        if 0 in numbers:
            return match.group(0)  # « liste[0] » : un indice, pas une citation.
        valid = [n for n in numbers if n <= passage_count]
        if not valid:
            return ""
        found.update(valid)
        lead = " " if match.group(0)[0].isspace() else ""
        return lead + "".join(f"[{n}]" for n in valid)

    # Les blocs et extraits de code restent intacts : `t[1]` n'y est pas une citation.
    parts = _CODE.split(text)
    cleaned = "".join(p if i % 2 else _CITATION.sub(keep, p) for i, p in enumerate(parts))
    return cleaned.strip(), sorted(found), True


def _items(text: str) -> list[Any]:
    try:
        data = json.loads(text)
    except ValueError:
        return []
    items = data.get("items") if isinstance(data, dict) else None
    return items if isinstance(items, list) else []


def _coherent(question: GeneratedQuestion) -> bool:
    correct = set(question.correct)
    if len(correct) != len(question.correct):
        return False
    if question.type == "TRUE_FALSE":
        return correct in ({0}, {1})
    if len({o.casefold() for o in question.options}) != len(question.options):
        return False
    if len(question.options) < 2 or max(correct) >= len(question.options):
        return False
    return len(correct) == 1 if question.type == "SINGLE_CHOICE" else len(correct) >= 2


def parse_items[T: BaseModel](text: str, model: type[T], limit: int) -> tuple[list[T], int]:
    valid: list[T] = []
    rejected = 0
    for raw in _items(text):
        try:
            item = model.model_validate(raw)
        except ValidationError:
            rejected += 1
            continue
        if isinstance(item, GeneratedQuestion) and not _coherent(item):
            rejected += 1
            continue
        valid.append(item)
    return valid[:limit], rejected


def items_schema(kind: str) -> dict[str, Any]:
    """Schéma JSON imposé au modèle, sans les contraintes de longueur que certains fournisseurs refusent."""
    if kind == "questions":
        properties: dict[str, Any] = {
            "type": {"type": "string", "enum": ["SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE"]},
            "prompt": {"type": "string"},
            "options": {"type": "array", "items": {"type": "string"}},
            "correct": {"type": "array", "items": {"type": "integer"}},
            "explanation": {"type": "string"},
        }
    else:
        properties = {name: {"type": "string"} for name in GeneratedFlashcard.model_fields}
    item = {"type": "object", "properties": properties, "required": list(properties)}
    return {
        "type": "object",
        "properties": {"items": {"type": "array", "items": item}},
        "required": ["items"],
    }
