"""
Y News V3 — 8-Topic 8,000-Article Real Bilingual Long-Form Factual Corpus Collector
Fetches 8,000 100% genuine, unique, long-form factual articles (4,000 ID + 4,000 EN)
balanced across ALL 8 editorial topics (500 ID + 500 EN per topic) from Indonesian & English Wikipedia APIs,
reusing already-verified articles from apps/api/prisma/real-articles-corpus.json.gz.

Performance & Politeness:
- Runs 2 dedicated host workers (1 for id.wikipedia.org, 1 for en.wikipedia.org)
- Fetches up to 50 full articles per single MediaWiki API call with polite pacing
- Output saved to scripts/data/real-articles-8000.json.gz (loaded into local & Neon PostgreSQL via prisma/load-corpus.ts)
"""

import concurrent.futures
import gzip
import html
import json
import os
import re
import time
import unicodedata
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional, Set, Tuple
import requests

USER_AGENT = "YNewsAcademicReader/3.0 (https://ynews.vedora.my.id; factual-bilingual-fl-research)"

BASE_CORPUS_GZ = os.path.join("apps", "api", "prisma", "real-articles-corpus.json.gz")
PREV_8K_GZ = os.path.join("scripts", "data", "real-articles-8000.json.gz")
OUTPUT_9K_GZ = os.path.join("scripts", "data", "real-articles-9000.json.gz")

TOPIC_CAT_IDS = [
    ("cat-ai-001", "ai"),
    ("cat-sports-002", "sports"),
    ("cat-history-003", "history"),
    ("cat-science-004", "science"),
    ("cat-economy-005", "economy"),
    ("cat-health-006", "health"),
    ("cat-climate-007", "climate"),
    ("cat-culture-008", "culture"),
    ("cat-politics-009", "politics"),
]

TARGET_PER_BUCKET = 500  # 9 topics x 500 ID + 9 topics x 500 EN = 9,000 real articles!

SEARCH_QUERIES: Dict[Tuple[str, str], List[str]] = {
    # --- INDONESIAN (ID) ---
    ("id", "cat-ai-001"): [
        "kecerdasan buatan", "pembelajaran mesin", "jaringan saraf tiruan", "pemrosesan bahasa alami",
        "visi komputer", "robotika", "algoritma komputer", "komputasi kuantum", "kriptografi",
        "keamanan siber", "komputasi awan", "sistem operasi", "arsitektur komputer", "mikroprosesor",
        "internet of things", "model bahasa besar", "rekayasa perangkat lunak", "basis data",
        "jaringan komputer", "realitas virtual", "blockchain", "superkomputer", "bahasa pemrograman",
        "kompresi data", "protokol internet", "perangkat keras komputer", "kecerdasan komputasional",
        "grafika komputer", "sistem terdistribusi", "otomasi industri",
    ],
    ("id", "cat-sports-002"): [
        "sepak bola", "piala dunia fifa", "bulu tangkis", "olimpiade", "bola basket",
        "formula satu", "motogp", "atletik maraton", "tenis grand slam", "renang olahraga",
        "bola voli", "tinju dunia", "catur", "pencak silat", "balap sepeda",
        "liga champions uefa", "liga inggris", "tim nasional sepak bola", "asian games", "nba",
        "senam artistik", "angkat besi", "panahan", "stadion sepak bola", "tenis meja",
        "golf", "rugbi", "kriket", "bisbol", "hoki es", "panjat tebing", "dayung olahraga",
    ],
    ("id", "cat-history-003"): [
        "sejarah indonesia", "kerajaan majapahit", "kerajaan sriwijaya", "kerajaan mataram",
        "perang diponegoro", "proklamasi kemerdekaan", "jalur rempah", "jalur sutra",
        "mesopotamia", "mesir kuno", "kekaisaran romawi", "yunani kuno",
        "revolusi industri", "renaisans", "perang dunia pertama", "perang dunia kedua",
        "perang dingin", "kekhalifahan abbasiyah", "kesultanan utsmaniyah", "dinasti tiongkok",
        "candi borobudur", "hindia belanda", "sumpah pemuda", "konferensi asia afrika",
        "arkeologi nusantara", "kesultanan aceh", "peradaban maya inka", "kekaisaran mongol",
        "penjelajahan samudra", "revolusi prancis", "sejarah jepang", "kekaisaran bizantium",
    ],
    ("id", "cat-science-004"): [
        "fisika kuantum", "astronomi", "tata surya", "lubang hitam", "galaksi bima sakti",
        "teleskop luar angkasa", "eksplorasi antariksa", "nasa roket", "biologi molekuler",
        "genetika dna", "evolusi biologi", "kimia organik", "tabel periodik unsur",
        "termodinamika", "elektromagnetisme", "relativitas einstein", "partikel subatom",
        "geologi bumi", "tektonik lempeng", "gunung berapi", "oseanografi", "matematika murni",
        "mikrobiologi", "ekologi sains", "satelit buatan", "planet mars", "fisika nuklir",
        "spektroskopi", "paleontologi fosil", "neurobiologi", "botani tumbuhan", "zoologi",
    ],
    ("id", "cat-economy-005"): [
        "ekonomi makro", "ekonomi mikro", "bank sentral", "inflasi ekonomi", "pasar modal saham",
        "perdagangan internasional", "produk domestik bruto", "kebijakan fiskal", "kebijakan moneter",
        "perbankan syariah", "mata uang rupiah", "koperasi indonesia", "industri manufaktur",
        "ekonomi digital", "kewirausahaan bisnis", "manajemen keuangan", "akuntansi",
        "investasi pasar", "ekspor impor", "pertumbuhan ekonomi", "krisis keuangan", "pajak negara",
        "bursa efek", "perusahaan multinasional", "rantai pasok logistik", "ekonomi pembangunan",
        "sumber daya ekonomi", "kredit perbankan", "asuransi keuangan", "pariwisata ekonomi",
    ],
    ("id", "cat-health-006"): [
        "kesehatan masyarakat", "kedokteran modern", "sistem kekebalan tubuh", "vaksinasi imunisasi",
        "anatomi manusia", "penyakit jantung", "kanker onkologi", "diabetes melitus",
        "neurologi otak", "psikologi kesehatan mental", "gizi nutrisi", "farmakologi obat",
        "antibiotik bakteri", "virus epidemiologi", "bedah kedokteran", "radiologi medis",
        "kesehatan ibu anak", "fisiologi manusia", "sistem pernapasan", "sistem pencernaan",
        "penyakit menular", "organisasi kesehatan dunia", "genomik medis", "terapi fisik",
        "hematologi darah", "dermatologi kulit", "oftalmologi mata", "kardiologi", "endokrinologi",
    ],
    ("id", "cat-climate-007"): [
        "perubahan iklim", "pemanasan global", "energi terbarukan", "tenaga surya", "tenaga angin",
        "hutan hujan tropis", "keanekaragaman hayati", "konservasi alam", "terumbu karang",
        "efek rumah kaca", "emisi karbon", "deforestasi hutan", "daur ulang limbah",
        "pencemaran udara", "pencemaran laut", "ekosistem mangrove", "taman nasional indonesia",
        "spesies terancam punah", "geotermal panas bumi", "pembangkit listrik air",
        "meteorologi cuaca", "siklus air hidrologi", "pertanian berkelanjutan", "lautan bumi",
        "gletser es kutub", "lapisan ozon", "bencana banjir kekeringan", "konservasi satwa",
    ],
    ("id", "cat-culture-008"): [
        "kebudayaan indonesia", "seni rupa", "arsitektur tradisional", "sastra indonesia",
        "musik klasik", "gamelan nusantara", "wayang kulit", "batik indonesia",
        "sinema perfilman", "teater seni pertunjukan", "tari tradisional", "bahasa daerah indonesia",
        "museum seni", "warisan budaya unesco", "fotografi seni", "seni patung",
        "kaligrafi seni", "kuliner tradisional", "filsafat budaya", "antropologi budaya",
        "sastra dunia", "desain grafis", "opera musik", "puisi prosa", "kerajinan tekstil",
        "festival budaya", "arsitektur gotik modern", "seni kontemporer", "mitologi nusantara",
    ],
    ("id", "cat-politics-009"): [
        "politik indonesia", "pemilihan umum indonesia", "demokrasi sistem pemerintahan", "dewan perwakilan rakyat",
        "majelis permusyawaratan rakyat", "mahkamah konstitusi", "mahkamah agung", "undang-undang dasar 1945",
        "hubungan internasional", "diplomasi luar negeri", "perserikatan bangsa-bangsa", "asean organisasi",
        "ilmu politik", "kebijakan publik", "partai politik indonesia", "otonomi daerah",
        "hukum tata negara", "geopolitik dunia", "pemerintahan presidensial", "pemerintahan parlementer",
        "hak asasi manusia", "reformasi 1998 indonesia", "kabinet pemerintahan", "komisi pemilihan umum",
        "kementerian luar negeri", "perjanjian internasional", "uni eropa", "kedaulatan negara",
        "birokrasi administrasi publik", "desentralisasi pemerintahan", "konstitusi negara", "politik luar negeri bebas aktif",
    ],

    # --- ENGLISH (EN) ---
    ("en", "cat-ai-001"): [
        "artificial intelligence", "machine learning", "deep learning", "neural network",
        "transformer deep learning", "large language model", "federated learning", "reinforcement learning",
        "computer vision", "natural language processing", "autonomous robotics", "differential privacy",
        "quantum computing", "cryptography", "distributed computing", "graphics processing unit",
        "bayesian inference", "information theory", "recommender system", "diffusion model",
        "graph neural network", "cybersecurity", "edge computing", "compiler programming language",
        "operating system kernel", "database management system", "computer architecture", "semiconductor fabrication",
    ],
    ("en", "cat-sports-002"): [
        "association football tactics", "fifa world cup", "uefa champions league", "basketball analytics",
        "national basketball association", "formula one aerodynamics", "badminton championship",
        "olympic games", "marathon running physiology", "tennis grand slam", "tour de france cycling",
        "sports biomechanics", "exercise physiology", "competitive swimming", "athletics track and field",
        "chess world championship", "boxing heavyweight", "motogp", "cricket test match",
        "rugby union", "volleyball olympic", "baseball sabermetrics", "ice hockey", "golf major",
        "triathlon endurance", "gymnastics", "weightlifting", "rowing sport", "table tennis", "fencing sport",
    ],
    ("en", "cat-history-003"): [
        "roman empire", "ancient greece", "ancient egypt", "mesopotamia", "silk road trade",
        "maritime southeast asia history", "majapahit srivijaya", "angkor khmer empire",
        "islamic golden age", "renaissance europe", "industrial revolution", "printing press history",
        "age of discovery", "ottoman empire", "mongol empire", "tang dynasty ming dynasty",
        "maya civilization inca empire", "archaeology ancient cities", "world war i", "world war ii",
        "cold war history", "french revolution", "scientific revolution", "indian ocean trade",
        "byzantine empire", "persian empire", "meiji restoration", "history of cartography", "bronze age",
    ],
    ("en", "cat-science-004"): [
        "quantum mechanics", "astrophysics", "black hole", "james webb space telescope", "solar system",
        "exoplanet discovery", "nasa spaceflight", "molecular biology", "crispr gene editing",
        "evolutionary biology", "organic chemistry", "particle physics cern", "general relativity",
        "thermodynamics", "electromagnetism", "plate tectonics", "volcanology", "oceanography",
        "paleontology dinosaur", "neuroscience brain", "microbiology", "nuclear fusion", "superconductivity",
        "materials science", "spectroscopy astronomy", "cosmology big bang", "genetics genome", "biochemistry",
    ],
    ("en", "cat-economy-005"): [
        "macroeconomics", "central bank monetary policy", "inflation economics", "stock market finance",
        "international trade", "gross domestic product", "fiscal policy taxation", "financial crisis",
        "supply chain logistics", "venture capital startup", "industrial organization", "game theory economics",
        "behavioral economics", "development economics", "labor economics", "cryptocurrency finance",
        "bond market sovereign debt", "foreign exchange market", "antitrust competition law", "corporate governance",
        "economic history", "globalization trade", "energy economics", "agricultural economics", "banking system",
    ],
    ("en", "cat-health-006"): [
        "public health epidemiology", "immunology vaccine", "oncology cancer research", "cardiology heart disease",
        "neurology brain disorder", "clinical trial medicine", "pharmacology drug discovery", "antibiotic resistance",
        "virology infectious disease", "nutrition metabolism", "mental health psychiatry", "human anatomy physiology",
        "medical imaging mri", "surgical techniques", "endocrinology diabetes", "hematology blood",
        "genetics hereditary disease", "sleep science circadian", "world health organization", "biomedical engineering",
        "regenerative medicine stem cell", "microbiome gut health", "preventive medicine", "radiotherapy",
    ],
    ("en", "cat-climate-007"): [
        "climate change science", "global warming greenhouse", "renewable energy solar", "wind power engineering",
        "tropical rainforest ecology", "biodiversity conservation", "coral reef ecosystem", "carbon capture",
        "deforestation amazon", "ocean acidification", "atmospheric science meteorology", "glaciology ice sheet",
        "geothermal energy", "hydroelectric power", "electric grid energy storage", "circular economy recycling",
        "air pollution environment", "wildlife conservation endangered", "sustainable agriculture", "wetland mangrove",
        "ozone layer stratosphere", "hydrology water cycle", "environmental policy paris agreement", "marine biology",
    ],
    ("en", "cat-culture-008"): [
        "world literature classics", "history of architecture", "classical music symphony", "cinema film history",
        "fine art painting", "renaissance art sculpture", "unesco world heritage", "performing arts theater",
        "jazz blues music history", "photography art history", "modernist architecture", "cultural anthropology",
        "linguistics world languages", "folklore mythology", "graphic design typography", "museum curation",
        "opera ballet", "indonesian traditional culture", "japanese art ukiyo-e", "islamic architecture art",
        "poetry literary criticism", "contemporary art", "culinary history gastronomy", "ceramic textile art",
    ],
    ("en", "cat-politics-009"): [
        "political science theory", "constitutional law", "parliamentary system", "presidential system",
        "electoral system voting", "international relations diplomacy", "united nations security council", "geopolitics strategy",
        "public policy governance", "separation of powers", "european union institutions", "asean diplomacy",
        "foreign policy treaties", "human rights international law", "federalism decentralization", "political party systems",
        "democracy democratization", "supreme court judicial review", "nato collective security", "public administration",
        "comparative politics", "sovereignty nation state", "legislative process", "diplomatic mission embassy",
        "rule of law jurisprudence", "civic participation", "multilateralism global governance", "election campaign",
    ],
}

TRAILING_SECTION_RE = re.compile(
    r"\n==+\s*(Lihat pula|Referensi|Pranala luar|Bacaan lanjutan|Catatan kaki|Daftar pustaka|Sumber|Galeri|"
    r"See also|References|External links|Further reading|Notes|Bibliography|Sources|Citations|Gallery)\s*==+.*",
    flags=re.IGNORECASE | re.DOTALL,
)

SKIP_TITLE_PREFIXES = (
    "Daftar ", "List of ", "Kategori:", "Category:", "Templat:", "Template:",
    "Portal:", "Berkas:", "File:", "Wikipedia:", "Disambiguasi", "Timeline of ",
    "Garis waktu ", "Indeks ", "Index of ", "Glossary of ", "Glosarium ",
)


def slugify(text: str) -> str:
    norm = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    s = re.sub(r"[^a-z0-9]+", "-", norm.lower()).strip("-")
    return s[:72] or "article"


def strip_balanced(text: str, open_tok: str, close_tok: str) -> str:
    out = []
    i = 0
    n = len(text)
    depth = 0
    ol = len(open_tok)
    cl = len(close_tok)
    while i < n:
        if text[i : i + ol] == open_tok:
            depth += 1
            i += ol
        elif depth > 0 and text[i : i + cl] == close_tok:
            depth -= 1
            i += cl
        elif depth == 0:
            out.append(text[i])
            i += 1
        else:
            i += 1
    return "".join(out)


def strip_file_links(text: str) -> str:
    prefixes = ("[[file:", "[[image:", "[[berkas:", "[[gambar:", "[[category:", "[[kategori:", "[[media:")
    lower = text.lower()
    out = []
    i = 0
    n = len(text)
    while i < n:
        if text[i : i + 2] == "[[" and any(lower.startswith(p, i) for p in prefixes):
            depth = 1
            i += 2
            while i < n and depth > 0:
                if text[i : i + 2] == "[[":
                    depth += 1
                    i += 2
                elif text[i : i + 2] == "]]":
                    depth -= 1
                    i += 2
                else:
                    i += 1
        else:
            out.append(text[i])
            i += 1
    return "".join(out)


def clean_wikitext_to_prose(raw: str) -> str:
    if not raw or raw.lstrip().lower().startswith("#redirect") or raw.lstrip().lower().startswith("#alih"):
        return ""
    text = TRAILING_SECTION_RE.sub("", raw)
    text = re.sub(r"<!--.*?-->", "", text, flags=re.DOTALL)
    text = re.sub(r"<ref\b[^>]*/>", "", text, flags=re.IGNORECASE)
    text = re.sub(r"<ref\b[^>]*>.*?</ref>", "", text, flags=re.IGNORECASE | re.DOTALL)
    text = re.sub(
        r"<(gallery|math|chem|score|timeline|syntaxhighlight|code|table|style|div)\b[^>]*>.*?</\1>",
        "",
        text,
        flags=re.IGNORECASE | re.DOTALL,
    )
    text = re.sub(r"</?[a-zA-Z][^>]*>", "", text)
    text = strip_balanced(text, "{|", "|}")
    text = strip_balanced(text, "{{", "}}")
    text = strip_file_links(text)
    text = re.sub(r"\[\[[^\[\]|]+\|([^\[\]]+)\]\]", r"\1", text)
    text = re.sub(r"\[\[([^\[\]]+)\]\]", r"\1", text)
    text = re.sub(r"\[https?://[^\s\]]+\s+([^\]]+)\]", r"\1", text)
    text = re.sub(r"\[https?://[^\s\]]+\]", "", text)
    text = re.sub(r"'{2,5}", "", text)
    text = html.unescape(text)

    paragraphs: List[str] = []
    cur_buf: List[str] = []

    def flush():
        if not cur_buf:
            return
        para = " ".join(cur_buf)
        para = re.sub(r"\(\s*[;,:\s]*\)", "", para)
        para = re.sub(r"\s+([,.;:!?])", r"\1", para)
        para = re.sub(r"\s{2,}", " ", para).strip()
        if (
            len(para.split()) >= 16
            and "{{" not in para
            and "}}" not in para
            and "[[" not in para
            and "]]" not in para
            and "{|" not in para
            and "|}" not in para
            and not para.startswith("|")
            and not para.startswith("!")
        ):
            paragraphs.append(para)
        cur_buf.clear()

    for line in text.splitlines():
        s = line.strip()
        if not s:
            flush()
            continue
        if s.startswith(("*", "#", ":", ";", "|", "!", "__")) or re.match(r"^={2,5}\s*.+?\s*={2,5}$", s):
            flush()
            continue
        cur_buf.append(s)
    flush()

    if not paragraphs:
        return ""

    kept: List[str] = []
    total_w = 0
    for p in paragraphs:
        pw = len(p.split())
        if total_w + pw > 800 and total_w >= 340:
            break
        kept.append(p)
        total_w += pw
    return "\n\n".join(kept).strip()


def make_excerpt(body: str) -> str:
    first_para = body.split("\n\n")[0].strip()
    if len(first_para) <= 235:
        return first_para
    cut = first_para[:235]
    last_dot = cut.rfind(". ")
    if last_dot > 100:
        return cut[: last_dot + 1]
    last_space = cut.rfind(" ")
    return (cut[:last_space] if last_space > 100 else cut) + "..."


def polite_get(session: requests.Session, url: str, params: Dict) -> Optional[requests.Response]:
    for attempt in range(4):
        try:
            r = session.get(url, params=params, timeout=25)
            if r.status_code == 200:
                time.sleep(0.20)
                return r
            if r.status_code == 429:
                wait = int(r.headers.get("Retry-After", "4")) + attempt * 2
                time.sleep(wait)
                continue
            return None
        except Exception:
            time.sleep(1.0)
    return None


def collect_for_language(lang: str, existing_articles: List[Dict]) -> List[Dict]:
    """Dedicated host worker for one Wikipedia language (id or en) across all 8 topics."""
    session = requests.Session()
    session.headers.update({"User-Agent": USER_AGENT})
    api_url = f"https://{lang}.wikipedia.org/w/api.php"

    kept: List[Dict] = []
    seen_titles: Set[str] = set()
    seen_slugs: Set[str] = set()
    seen_pageids: Set[int] = set()
    bucket_counts: Dict[str, int] = {cat_id: 0 for cat_id, _ in TOPIC_CAT_IDS}

    # Reuse already-verified articles for this language first
    for art in existing_articles:
        if art.get("language") != lang:
            continue
        cat_id = art["categoryId"]
        if cat_id in bucket_counts and bucket_counts[cat_id] < TARGET_PER_BUCKET:
            kept.append(art)
            seen_titles.add(art["title"].lower().strip())
            seen_slugs.add(art["slug"].lower().strip())
            if art["id"].startswith(f"wiki-{lang}-"):
                try:
                    seen_pageids.add(int(art["id"].split("-")[-1]))
                except ValueError:
                    pass
            bucket_counts[cat_id] += 1

    print(f"[{lang.upper()}] Reused {len(kept)} existing verified articles.", flush=True)

    # Fetch missing articles per topic using 50-article batches!
    for cat_id, cat_short in TOPIC_CAT_IDS:
        needed = TARGET_PER_BUCKET - bucket_counts[cat_id]
        if needed <= 0:
            continue

        queries = SEARCH_QUERIES[(lang, cat_id)]
        cands: List[Tuple[int, str]] = []
        pool_target = int(needed * 1.9) + 120

        for q in queries:
            if len(cands) >= pool_target:
                break
            r = polite_get(
                session,
                api_url,
                {
                    "action": "query",
                    "format": "json",
                    "list": "search",
                    "srsearch": q,
                    "srnamespace": 0,
                    "srlimit": 50,
                },
            )
            if not r:
                continue
            for h in r.json().get("query", {}).get("search", []):
                title = h.get("title", "")
                if not title or any(title.startswith(p) for p in SKIP_TITLE_PREFIXES):
                    continue
                if "(disambiguasi)" in title.lower() or "(disambiguation)" in title.lower():
                    continue
                if h.get("wordcount", 0) < 350:
                    continue
                pid = int(h["pageid"])
                nt = title.lower().strip()
                if pid in seen_pageids or nt in seen_titles:
                    continue
                seen_pageids.add(pid)
                seen_titles.add(nt)
                cands.append((pid, title))

        print(f"[{lang.upper()}/{cat_short}] Fetching {needed} articles (pool={len(cands)})...", flush=True)
        got = 0

        for i in range(0, len(cands), 50):
            if got >= needed:
                break
            pids = [pid for pid, _ in cands[i : i + 50]]
            r = polite_get(
                session,
                api_url,
                {
                    "action": "query",
                    "format": "json",
                    "formatversion": "2",
                    "pageids": "|".join(str(p) for p in pids),
                    "prop": "revisions|info",
                    "rvslots": "main",
                    "rvprop": "content",
                    "inprop": "url",
                },
            )
            if not r:
                continue
            for p in r.json().get("query", {}).get("pages", []):
                if got >= needed or p.get("missing"):
                    continue
                title = (p.get("title") or "").strip()
                fullurl = (p.get("fullurl") or "").strip()
                revs = p.get("revisions") or []
                if not title or not fullurl or not revs:
                    continue
                raw_content = revs[0].get("slots", {}).get("main", {}).get("content", "")
                body = clean_wikitext_to_prose(raw_content)
                wc = len(body.split())
                if wc < 220 or len(body.split("\n\n")) < 2:
                    continue

                pid = int(p["pageid"])
                base_slug = f"{lang}-{cat_short}-{slugify(title)}"
                slug = base_slug if base_slug not in seen_slugs else f"{base_slug}-{pid}"
                if slug in seen_slugs:
                    continue
                seen_slugs.add(slug)

                source_label = (
                    f"Wikipedia Bahasa Indonesia — {title} (CC BY-SA 4.0). {fullurl}"
                    if lang == "id"
                    else f"Wikipedia — {title} (CC BY-SA 4.0). {fullurl}"
                )
                kept.append(
                    {
                        "id": f"wiki-{lang}-{pid}",
                        "slug": slug,
                        "title": title,
                        "excerpt": make_excerpt(body),
                        "body": body,
                        "categoryId": cat_id,
                        "authorName": "Wikipedia Indonesia (CC BY-SA 4.0)" if lang == "id" else "Wikipedia (CC BY-SA 4.0)",
                        "language": lang,
                        "wordCount": wc,
                        "estimatedReadMin": max(2, round(wc / 185)),
                        "sourceType": "EXTERNAL_BENCHMARK",
                        "referenceUrls": [source_label],
                    }
                )
                got += 1

        bucket_counts[cat_id] += got
        print(f"[{lang.upper()}/{cat_short}] Done: {bucket_counts[cat_id]}/{TARGET_PER_BUCKET}", flush=True)

    return kept


def main():
    t0 = time.time()
    print("=== Y News V3: 9-Topic 9,000-Article Real Bilingual Collector ===", flush=True)

    existing: List[Dict] = []
    if os.path.exists(OUTPUT_9K_GZ):
        with gzip.open(OUTPUT_9K_GZ, "rt", encoding="utf-8") as gz:
            existing = json.load(gz)
        print(f"Loaded {len(existing)} already-verified articles from 9k archive.", flush=True)
    elif os.path.exists(PREV_8K_GZ):
        with gzip.open(PREV_8K_GZ, "rt", encoding="utf-8") as gz:
            existing = json.load(gz)
        print(f"Loaded {len(existing)} already-verified articles from 8k archive.", flush=True)
    elif os.path.exists(BASE_CORPUS_GZ):
        with gzip.open(BASE_CORPUS_GZ, "rt", encoding="utf-8") as gz:
            existing = json.load(gz)
        print(f"Loaded {len(existing)} already-verified base articles.", flush=True)

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
        fut_id = ex.submit(collect_for_language, "id", existing)
        fut_en = ex.submit(collect_for_language, "en", existing)
        id_articles = fut_id.result()
        en_articles = fut_en.result()

    # Exact 50:50 balance & round-robin interleaving across all 8 topics
    balanced_each = min(len(id_articles), len(en_articles))

    def order_round_robin(items: List[Dict]) -> List[Dict]:
        flagships = [a for a in items if a.get("sourceType") == "EDITORIAL_ORIGINAL"]
        rest = [a for a in items if a.get("sourceType") != "EDITORIAL_ORIGINAL"]
        buckets = {cid: [a for a in rest if a["categoryId"] == cid] for cid, _ in TOPIC_CAT_IDS}
        out = list(flagships)
        max_b = max((len(v) for v in buckets.values()), default=0)
        for i in range(max_b):
            for cid, _ in TOPIC_CAT_IDS:
                if i < len(buckets[cid]):
                    out.append(buckets[cid][i])
        return out[:balanced_each]

    id_ord = order_round_robin(id_articles)
    en_ord = order_round_robin(en_articles)

    final_articles: List[Dict] = []
    # Leave room at the very top for live RSS news (which use today's timestamps)
    base_dt = datetime(2026, 12, 18, 12, 0, 0, tzinfo=timezone.utc)
    idx_counter = 0
    for i in range(balanced_each):
        for art in (id_ord[i], en_ord[i]):
            art_copy = dict(art)
            art_copy["publishedAt"] = (base_dt - timedelta(minutes=idx_counter * 12)).isoformat()
            final_articles.append(art_copy)
            idx_counter += 1

    os.makedirs(os.path.dirname(OUTPUT_9K_GZ), exist_ok=True)
    with gzip.open(OUTPUT_9K_GZ, "wt", encoding="utf-8", compresslevel=9) as gz:
        json.dump(final_articles, gz, ensure_ascii=False, separators=(",", ":"))

    size_mb = os.path.getsize(OUTPUT_9K_GZ) / (1024 * 1024)
    avg_w = sum(a["wordCount"] for a in final_articles) / max(1, len(final_articles))
    uniq_t = len({a["title"].lower() for a in final_articles})

    print("\n========================================================", flush=True)
    print(f"DONE in {time.time() - t0:.1f}s!", flush=True)
    print(f"Saved: {OUTPUT_9K_GZ} ({size_mb:.2f} MB gzipped)", flush=True)
    print(f"Total Articles: {len(final_articles)} ({balanced_each} ID + {balanced_each} EN)", flush=True)
    print(f"Unique Titles : {uniq_t}/{len(final_articles)}", flush=True)
    print(f"Avg Word Count: {avg_w:.0f} words/article", flush=True)
    print("========================================================", flush=True)


if __name__ == "__main__":
    main()
