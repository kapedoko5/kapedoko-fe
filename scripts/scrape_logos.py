"""Find logo candidates for cafes via DuckDuckGo image search (free, no key).

Usage:
  pip install ddgs requests
  python scripts/scrape_logos.py /Users/cyyy/Downloads/cafes-do-not-have-logos-yet.csv [limit]

Output (in ./logo-scrape/):
  logos/<id>.<ext>   first downloadable candidate per cafe
  results.csv        id,name,candidate_urls,saved_file  (review this by hand)
Resumable: rows already in results.csv are skipped, so re-run after rate limits.
"""
import csv, os, sys, time, requests
from ddgs import DDGS

src = sys.argv[1]
limit = int(sys.argv[2]) if len(sys.argv) > 2 else None
out_dir = "logo-scrape"
os.makedirs(f"{out_dir}/logos", exist_ok=True)
results_path = f"{out_dir}/results.csv"

done = set()
if os.path.exists(results_path):
    with open(results_path) as f:
        done = {r["id"] for r in csv.DictReader(f)}

new_file = not os.path.exists(results_path)
out = open(results_path, "a", newline="")
w = csv.writer(out)
if new_file:
    w.writerow(["id", "name", "candidate_urls", "saved_file"])

def city(addr):
    parts = [p.strip() for p in addr.split(",") if p.strip()]
    return parts[-1] if parts else ""

ddg = DDGS()
count = 0
with open(src) as f:
    for row in csv.DictReader(f):
        if row["id"] in done:
            continue
        if limit and count >= limit:
            break
        q = f'{row["name"]} {city(row["address"])} cafe logo'
        try:
            hits = ddg.images(q, max_results=5, type_image="transparent") or \
                   ddg.images(q, max_results=5)
        except Exception as e:
            print(f"rate-limited/error on {row['name']}: {e}; sleeping 30s")
            time.sleep(30)
            continue  # not recorded, so it retries next run
        urls = [h["image"] for h in hits]
        saved = ""
        for u in urls:
            try:
                r = requests.get(u, timeout=15)
                r.raise_for_status()
                if "image" not in r.headers.get("content-type", ""):
                    continue
                ext = u.split("?")[0].rsplit(".", 1)[-1].lower()
                ext = ext if ext in ("png", "jpg", "jpeg", "webp", "svg") else "png"
                saved = f'{out_dir}/logos/{row["id"]}.{ext}'
                open(saved, "wb").write(r.content)
                break
            except Exception:
                continue
        w.writerow([row["id"], row["name"], " | ".join(urls), saved])
        out.flush()
        count += 1
        print(f"[{count}] {row['name']} -> {saved or 'none'}")
        time.sleep(2.5)
out.close()
