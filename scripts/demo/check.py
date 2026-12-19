"""Exécute chaque exemple du parcours de démonstration et compare sa sortie à celle affichée dans la leçon.

Usage : node scripts/demo/export.mjs | python -I scripts/demo/check.py
"""

import json
import subprocess
import sys
import tempfile

sys.stdin.reconfigure(encoding="utf-8")
failures = 0
examples = json.load(sys.stdin)
for example in examples:
    with tempfile.TemporaryDirectory() as folder:
        run = subprocess.run(
            [sys.executable, "-X", "utf8", "-c", example["code"]],
            cwd=folder,
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=20,
        )
    if run.stdout.strip() != example["output"].strip():
        failures += 1
        print(f"ÉCART {example['lesson']}\n attendu : {example['output']!r}\n obtenu  : {run.stdout!r}\n {run.stderr}")
print(f"{len(examples) - failures} exemples conformes sur {len(examples)}")
sys.exit(1 if failures or not examples else 0)
