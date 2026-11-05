import re
import pathlib

cfg = pathlib.Path(
    "riveredge-backend/src/core/config/custom_field_pages.py"
).read_text(encoding="utf-8")
tables = re.findall(r'"table_name":\s*"([^"]+)"', cfg)
names = re.findall(r'"page_name":\s*"([^"]+)"', cfg)
codes = re.findall(r'"page_code":\s*"([^"]+)"', cfg)

root = pathlib.Path("riveredge-frontend/src")
chunks = []
for p in root.rglob("*"):
    if p.suffix in {".ts", ".tsx"} and "node_modules" not in p.parts:
        try:
            chunks.append(p.read_text(encoding="utf-8"))
        except Exception:
            pass
all_text = "\n".join(chunks)

print("REGISTRY", len(tables))
missing = []
present = []
for t, n, c in zip(tables, names, codes):
    hit = f"'{t}'" in all_text or f'"{t}"' in all_text
    (present if hit else missing).append((c, n, t))
print("PRESENT", len(present))
print("MISSING", len(missing))
for c, n, t in missing:
    print(f"{c}\t{n}\t{t}")
