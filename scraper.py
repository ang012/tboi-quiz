import os
import re
import json
import requests
from bs4 import BeautifulSoup
from PIL import Image
from io import BytesIO

URL = "https://tboi.com/"
OUTPUT_DIR = "data"
SPRITES_DIR = os.path.join(OUTPUT_DIR, "sprites")
os.makedirs(SPRITES_DIR, exist_ok=True)

headers = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
}

print("Pobieranie strony tboi.com...")
response = requests.get(URL, headers=headers)
response.raise_for_status()
soup = BeautifulSoup(response.text, "html.parser")

# 1. Pobranie arkuszy CSS
css_links = [link["href"] for link in soup.find_all("link", rel="stylesheet") if "href" in link.attrs]
full_css = ""
for css_href in css_links:
    css_url = css_href if css_href.startswith("http") else URL.rstrip("/") + "/" + css_href.lstrip("/")
    try:
        full_css += requests.get(css_url, headers=headers).text + "\n"
    except Exception:
        pass

# 2. Pobranie wszystkich arkuszy spritesheetów
loaded_sheets = {}
for img_match in re.finditer(r"url\(['\"]?([^'\")]+\.(?:png|webp|jpg|jpeg))['\"]?\)", full_css, re.IGNORECASE):
    raw_url = img_match.group(1)
    if raw_url in loaded_sheets:
        continue
    full_img_url = raw_url if raw_url.startswith("http") else URL.rstrip("/") + "/" + raw_url.lstrip("/")
    try:
        img_resp = requests.get(full_img_url, headers=headers)
        if img_resp.status_code == 200:
            loaded_sheets[raw_url] = Image.open(BytesIO(img_resp.content)).convert("RGBA")
    except Exception:
        pass

print(f"Załadowano {len(loaded_sheets)} arkuszy graficznych.")

# 3. Parsowanie reguł CSS (z obsługą selektorów wieloklasowych jak .reb-itm-new.re-itm263)
css_rules = []
for block in re.finditer(r"([^{]+)\{([^}]+)\}", full_css):
    selectors_raw = block.group(1)
    body = block.group(2)

    bg_img_m = re.search(r"background(?:-image)?\s*:[^;]*url\(['\"]?([^'\")]+)['\"]?\)", body, re.IGNORECASE)
    bg_pos_m = re.search(r"background-position\s*:\s*(-?\d+)(?:px)?\s+(-?\d+)(?:px)?", body, re.IGNORECASE)
    if not bg_pos_m:
        bg_pos_m = re.search(r"background\s*:[^;]*url\([^)]+\)[^;]*?(-?\d+)px\s+(-?\d+)px", body, re.IGNORECASE)

    w_m = re.search(r"(?:^|;|\s)width\s*:\s*(\d+)px", body, re.IGNORECASE)
    h_m = re.search(r"(?:^|;|\s)height\s*:\s*(\d+)px", body, re.IGNORECASE)

    if not (bg_img_m or bg_pos_m or w_m or h_m):
        continue

    props = {}
    if bg_img_m:
        props["sheet"] = bg_img_m.group(1)
    if bg_pos_m:
        props["x"] = abs(int(bg_pos_m.group(1)))
        props["y"] = abs(int(bg_pos_m.group(2)))
    if w_m:
        props["w"] = int(w_m.group(1))
    if h_m:
        props["h"] = int(h_m.group(1))

    for sel in selectors_raw.split(","):
        # Wyciągamy wszystkie klasy z selektora (np. ".reb-itm-new.re-itm263" -> {"reb-itm-new", "re-itm263"})
        classes_in_sel = set(re.findall(r"\.([a-zA-Z0-9_-]+)", sel))
        if classes_in_sel:
            css_rules.append((classes_in_sel, props))

def detect_version(li_element):
    prev_header = li_element.find_previous(["h1", "h2", "h3"])
    if prev_header:
        header_text = prev_header.get_text(" ", strip=True).lower()
        if "repentance+" in header_text or "repentance plus" in header_text:
            return "Repentance+"
        if "repentance" in header_text:
            return "Repentance"
        if "afterbirth+" in header_text or "afterbirth plus" in header_text:
            return "Afterbirth+"
        if "afterbirth" in header_text:
            return "Afterbirth"
        if "rebirth" in header_text:
            return "Rebirth"
    return "Rebirth"

items = []
saved_count = 0

for li in soup.select("li.textbox"):
    item_id_el = li.select_one(".r-itemid")
    if not item_id_el:
        continue

    raw_id = item_id_el.get_text(strip=True).replace("ItemID:", "").strip()
    if not raw_id.isdigit():
        continue
    item_id = int(raw_id)

    title_el = li.select_one(".item-title")
    name = title_el.get_text(strip=True) if title_el else "Unknown"

    pickup_el = li.select_one(".pickup")
    pickup_quote = pickup_el.get_text(strip=True).strip('"') if pickup_el else ""
    if not pickup_quote:
        continue

    quality = "Unknown"
    pools = []
    for p in li.find_all("p"):
        text = p.get_text(" ", strip=True)
        if text.startswith("Quality:"):
            quality = text.replace("Quality:", "").strip()
        elif text.startswith("Item Pool:"):
            raw_pools = text.replace("Item Pool:", "").strip()
            pools = [pool.strip() for pool in raw_pools.split(",") if pool.strip()]

    version = detect_version(li)

    # Dopasowanie reguł CSS, których wszystkie klasy pasują do klas elementu <div class="item ...">
    sprite_saved = False
    icon_div = li.select_one("div.item") or li.find("div", class_=True)
    if icon_div:
        div_classes = set(icon_div.get("class", []))
        merged_style = {}
        # Sortujemy po liczbie klas (bardziej szczegółowe reguły nadpisują ogólne)
        for req_classes, props in sorted(css_rules, key=lambda r: len(r[0])):
            if req_classes.issubset(div_classes):
                merged_style.update(props)

        sheet_key = merged_style.get("sheet")
        if sheet_key in loaded_sheets and "x" in merged_style and "y" in merged_style:
            sheet_img = loaded_sheets[sheet_key]
            x, y = merged_style["x"], merged_style["y"]
            w = merged_style.get("w", 50)
            h = merged_style.get("h", 50)
            icon_img = sheet_img.crop((x, y, x + w, y + h))
            icon_img.save(os.path.join(SPRITES_DIR, f"{item_id}.png"))
            sprite_saved = True
            saved_count += 1

    items.append({
        "id": item_id,
        "name": name,
        "pickup_quote": pickup_quote,
        "version": version,
        "quality": quality,
        "pools": pools if pools else ["None / Special"],
        "sprite": f"data/sprites/{item_id}.png" if sprite_saved else None
    })

items.sort(key=lambda x: x["id"])
json_path = os.path.join(OUTPUT_DIR, "items.json")
with open(json_path, "w", encoding="utf-8") as f:
    json.dump(items, f, ensure_ascii=False, indent=2)

print(f"Gotowe! Zapisano {len(items)} przedmiotów i wycięto {saved_count} ikon.")