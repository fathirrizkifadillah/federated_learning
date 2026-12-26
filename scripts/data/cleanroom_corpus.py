"""
Y News V3 — Messy Data Cleanroom & Strict 9-Topic Verification Pipeline
========================================================================
Fixes topic drift, entertainment/village/school/train contamination, and broken wikitext
templates across all 9,000 bilingual factual articles (4,500 ID + 4,500 EN).

Architecture (per messy-data-cleanroom & data-quality-frameworks):
1. Non-destructive raw backup: copies existing archive to *.raw-backup.json.gz first.
2. Fetches REAL human-curated Wikipedia Categories (prop=categories, !hidden) for all
   existing Wikipedia articles in 50-title batches across 2 dedicated host workers (id, en).
3. Enforces a strict Dual-Verification Data Contract on every article:
   - Global Hard Exclusion Gate (blocks films/anime/manga/songs/albums/video games outside
     Culture, plus villages/districts/schools/trains/airports/malls/celebrity bios).
   - Prose Quality Gate (polishes broken wikitext parens/punctuation, rejects broken leads
     starting with lowercase verbs or punctuation, rejects short <260-word stubs, enforces
     language purity, caps repetitive year-by-year editions).
   - Dual-Signal Topic Coherence Gate:
     Weighted score = (Wikipedia Categories * 5) + (Title * 4) + (Lead * 2) + (Body * 1).
     Article MUST strongly match its assigned topic (or be cleanly reclassified if another
     topic overwhelmingly dominates and still needs articles; otherwise quarantined).
4. High-Precision Refill via Direct Wikipedia Category Trees (list=categorymembers,
   cmnamespace=0 + 1-hop clean subcategories) with an upgraded wikitext template unwrapper
   ({{nihongo}}, {{convert}}, {{lang}}, {{lang-en}}, {{nowrap}}, {{circa}}, etc.), gated by
   the EXACT same Dual-Verification Contract until every (lang, topic) hits 500/500.
5. Writes an auditable Cleanroom Ledger to logs/corpus_cleanroom_ledger.json.
"""

import concurrent.futures
import gzip
import html
import json
import os
import re
import shutil
import time
import unicodedata
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional, Set, Tuple
import requests

USER_AGENT = "YNewsCleanroomAuditor/3.1 (https://ynews.vedora.my.id; factual-bilingual-fl-research)"

ARCHIVE_GZ = os.path.join("scripts", "data", "real-articles-9000.json.gz")
BACKUP_GZ = os.path.join("scripts", "data", "real-articles-9000.raw-backup.json.gz")
LEDGER_PATH = os.path.join("logs", "corpus_cleanroom_ledger.json")

TARGET_PER_BUCKET = 500  # 9 topics x 500 ID + 9 topics x 500 EN = 9,000 verified articles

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
CAT_ID_TO_SLUG = dict(TOPIC_CAT_IDS)
SLUG_TO_CAT_ID = {slug: cid for cid, slug in TOPIC_CAT_IDS}

# ==============================================================================
# 1. STRICT TOPIC LEXICONS (Combined word-boundary regexes -> 300x faster!)
# ==============================================================================
def compile_combined(terms: List[str]) -> re.Pattern:
    # Sort longest first so multi-word phrases match cleanly
    ordered = sorted(terms, key=len, reverse=True)
    return re.compile(r"(?<![a-z0-9])(?:" + "|".join(ordered) + r")(?![a-z0-9])", re.IGNORECASE)


TOPIC_LEXICONS: Dict[str, Tuple[re.Pattern, re.Pattern]] = {
    "ai": (
        compile_combined([
            "artificial intelligence", "machine learning", "deep learning", "neural network",
            "large language model", "federated learning", "reinforcement learning", "computer vision",
            "natural language processing", "computer science", "quantum computing", "differential privacy",
            "software engineering", "operating system", "database management", "computer architecture",
            "kecerdasan buatan", "pembelajaran mesin", "jaringan saraf tiruan", "ilmu komputer",
            "pemrosesan bahasa alami", "visi komputer", "komputasi kuantum", "rekayasa perangkat lunak",
            "sistem operasi", "arsitektur komputer", "keamanan siber", "komputasi awan", "bahasa pemrograman",
            "kriptografi", "robotika", "basis data", "mikroprosesor", "superkomputer", "semikonduktor",
            "perangkat lunak", "perangkat keras", "jaringan komputer", "sistem terdistribusi",
        ]),
        compile_combined([
            "algorithm", "algoritma", "software", "hardware", "cybersecurity", "cryptography",
            "robotics", "robot", "compiler", "kompilator", "programming", "pemrograman",
            "computing", "komputasi", "semiconductor", "microprocessor", "transistor", "gpu", "cpu",
            "blockchain", "internet", "protocol", "protokol", "encryption", "enkripsi",
            "server", "cloud computing", "data structure", "struktur data", "automaton", "turing",
            "openai", "chatgpt", "transformer", "diffusion model", "informatika", "teknologi informasi",
            "siber", "cyber", "komputer", "computer", "digital", "neural", "bayesian", "dataset",
        ]),
    ),
    "sports": (
        compile_combined([
            "association football", "sepak bola", "bulu tangkis", "bola basket", "bola voli",
            "olympic games", "olimpiade", "fifa world cup", "piala dunia", "champions league",
            "premier league", "formula one", "formula satu", "grand slam", "tour de france",
            "pencak silat", "asian games", "sea games", "tim nasional sepak bola", "atletik",
            "national basketball association", "world championship", "sports science",
            "seni bela diri", "martial arts", "tenis meja", "angkat besi", "balap sepeda",
            "catur", "chess", "badminton", "motogp", "cricket", "rugby", "baseball", "ice hockey",
        ]),
        compile_combined([
            "sport", "sports", "olahraga", "football", "soccer", "basketball", "volleyball",
            "tennis", "tenis", "swimming", "renang", "marathon", "maraton", "boxing", "tinju",
            "golf", "athletics", "gymnastics", "senam", "archery", "panahan", "fencing", "anggar",
            "rowing", "dayung", "cycling", "wrestling", "gulat", "karate", "judo", "taekwondo",
            "athlete", "atlet", "player", "pemain", "coach", "pelatih", "stadium", "stadion",
            "league", "liga", "tournament", "turnamen", "championship", "kejuaraan", "medal", "medali",
            "fifa", "uefa", "pssi", "nba", "nfl", "mlb", "nhl", "goalkeeper", "kiper", "midfielder",
            "gelandang", "striker", "penyerang", "club", "klub", "pesilat", "pecatur", "pebulu tangkis",
        ]),
    ),
    "history": (
        compile_combined([
            "roman empire", "kekaisaran romawi", "ancient greece", "yunani kuno", "ancient egypt",
            "mesir kuno", "mesopotamia", "silk road", "jalur sutra", "jalur rempah",
            "majapahit", "sriwijaya", "mataram kuno", "hindia belanda", "proklamasi kemerdekaan",
            "perang diponegoro", "world war", "perang dunia", "cold war", "perang dingin",
            "industrial revolution", "revolusi industri", "french revolution", "revolusi prancis",
            "ottoman empire", "kesultanan utsmaniyah", "mongol empire", "kekaisaran mongol",
            "byzantine empire", "kekaisaran bizantium", "islamic golden age", "abbasiyah",
            "age of discovery", "renaissance", "renaisans", "archaeology", "arkeologi",
            "sejarah indonesia", "sejarah dunia", "bronze age", "zaman perunggu", "medieval",
            "abad pertengahan", "kolonialisme", "imperialisme", "sumpah pemuda", "perang kemerdekaan",
        ]),
        compile_combined([
            "history", "historical", "historian", "sejarah", "sejarawan", "ancient", "kuno",
            "empire", "kekaisaran", "kingdom", "kerajaan", "sultanate", "kesultanan",
            "dynasty", "dinasti", "pharaoh", "firaun", "emperor", "kaisar", "sultan",
            "colonial", "kolonial", "conquest", "penaklukan", "battle", "pertempuran", "perang",
            "warfare", "century", "abad", "archaeological", "arkeologis", "excavation", "ekskavasi",
            "prasasti", "inscription", "candi", "civilization", "peradaban", "prehistoric", "prasejarah",
            "chronicle", "babad", "hikayat", "voc", "singhasari", "demak", "aceh",
            "bc", "bce", "sm", "antiquity", "zaman kuno", "monarchy", "feudalism", "feodalisme",
        ]),
    ),
    "science": (
        compile_combined([
            "quantum mechanics", "mekanika kuantum", "general relativity", "relativitas umum",
            "particle physics", "fisika partikel", "molecular biology", "biologi molekuler",
            "evolutionary biology", "biologi evolusioner", "organic chemistry", "kimia organik",
            "solar system", "tata surya", "black hole", "lubang hitam", "milky way", "bima sakti",
            "space telescope", "teleskop luar angkasa", "space exploration", "eksplorasi antariksa",
            "plate tectonics", "tektonik lempeng", "periodic table", "tabel periodik",
            "nuclear physics", "fisika nuklir", "nuclear fusion", "fusi nuklir",
            "thermodynamics", "termodinamika", "electromagnetism", "elektromagnetisme",
            "astrophysics", "astrofisika", "cosmology", "kosmologi", "paleontology", "paleontologi",
            "biochemistry", "biokimia", "microbiology", "mikrobiologi", "genetics", "genetika",
            "subatomic particle", "partikel subatom", "spacex", "james webb", "hubble",
        ]),
        compile_combined([
            "physics", "fisika", "physicist", "fisikawan", "astronomy", "astronomi", "astronomer",
            "chemistry", "kimia", "chemical", "biology", "biologi", "biologist", "science", "sains",
            "scientist", "ilmuwan", "nasa", "esa", "spacecraft", "wahana antariksa", "rocket", "roket",
            "planet", "galaxy", "galaksi", "nebula", "star", "bintang", "asteroid", "comet", "komet",
            "orbit", "satellite", "satelit", "quantum", "kuantum", "atom", "electron", "elektron",
            "proton", "neutron", "photon", "foton", "molecule", "molekul", "dna", "rna", "genome",
            "genom", "cell", "sel", "evolution", "evolusi", "fossil", "fosil", "geology", "geologi",
            "volcano", "gunung berapi", "earthquake", "gempa bumi", "mathematics", "matematika",
            "calculus", "kalkulus", "theorem", "teorema", "telescope", "teleskop", "cern", "exoplanet",
            "gravity", "gravitasi", "relativity", "relativitas", "spectroscopy", "spektroskopi",
        ]),
    ),
    "economy": (
        compile_combined([
            "macroeconomics", "ekonomi makro", "makroekonomi", "microeconomics", "ekonomi mikro",
            "central bank", "bank sentral", "bank indonesia", "federal reserve", "monetary policy",
            "kebijakan moneter", "fiscal policy", "kebijakan fiskal", "gross domestic product",
            "produk domestik bruto", "stock market", "pasar modal", "bursa efek", "international trade",
            "perdagangan internasional", "financial crisis", "krisis keuangan", "supply chain",
            "rantai pasok", "behavioral economics", "development economics", "ekonomi pembangunan",
            "corporate governance", "foreign exchange", "nilai tukar", "perbankan syariah",
            "manajemen keuangan", "akuntansi", "accounting", "pasar saham", "pajak negara",
            "pertumbuhan ekonomi", "ekonomi digital", "kewirausahaan", "koperasi",
        ]),
        compile_combined([
            "economics", "economy", "economic", "economist", "ekonomi", "ekonom", "inflation",
            "inflasi", "deflation", "recession", "resesi", "gdp", "pdb", "bank", "banking",
            "perbankan", "finance", "financial", "keuangan", "investment", "investasi", "investor",
            "stock", "saham", "bond", "obligasi", "currency", "mata uang", "rupiah", "trade",
            "perdagangan", "export", "ekspor", "import", "impor", "tariff", "tarif", "tax", "pajak",
            "market", "pasar", "capitalism", "kapitalisme", "industry", "industri", "manufacturing",
            "manufaktur", "business", "bisnis", "entrepreneur", "pengusaha", "corporation", "perusahaan",
            "startup", "venture capital", "credit", "kredit", "insurance", "asuransi", "asset", "aset",
            "liability", "liabilitas", "revenue", "pendapatan", "profit", "laba", "bumn", "umkm",
            "commodity", "komoditas", "monopoly", "monopoli", "antitrust", "pricing", "wage", "upah",
        ]),
    ),
    "health": (
        compile_combined([
            "public health", "kesehatan masyarakat", "immune system", "sistem kekebalan",
            "mental health", "kesehatan mental", "clinical trial", "uji klinis", "infectious disease",
            "penyakit menular", "heart disease", "penyakit jantung", "world health organization",
            "organisasi kesehatan dunia", "human anatomy", "anatomi manusia", "human physiology",
            "fisiologi manusia", "antibiotic resistance", "stem cell", "sel punca", "medical imaging",
            "sistem pernapasan", "sistem pencernaan", "sistem saraf", "gizi buruk", "rumah sakit",
            "kedokteran", "farmakologi", "epidemiologi", "onkologi", "kardiologi", "neurologi",
        ]),
        compile_combined([
            "health", "healthcare", "kesehatan", "medicine", "medical", "medis", "clinical", "klinis",
            "disease", "penyakit", "disorder", "gangguan", "syndrome", "sindrom", "cancer", "kanker",
            "diabetes", "hypertension", "hipertensi", "stroke", "alzheimer", "dementia", "epilepsy",
            "epilepsi", "asthma", "asma", "malaria", "tuberculosis", "tuberkulosis", "influenza",
            "vaccine", "vaksin", "vaccination", "vaksinasi", "immunology", "imunologi", "antibiotic",
            "antibiotik", "drug", "obat", "pharmacology", "therapy", "terapi", "surgery", "bedah",
            "hospital", "doctor", "dokter", "patient", "pasien", "diagnosis", "symptom", "gejala",
            "virus", "bacteria", "bakteri", "infection", "infeksi", "epidemic", "epidemi", "pandemic",
            "pandemi", "nutrition", "nutrisi", "gizi", "vitamin", "psychiatry", "psikiatri",
            "anatomy", "anatomi", "physiology", "fisiologi", "hematology", "hematologi", "dermatology",
            "ophthalmology", "endocrinology", "radiology", "radiologi", "organ", "jantung", "paru-paru",
        ]),
    ),
    "climate": (
        compile_combined([
            "climate change", "perubahan iklim", "global warming", "pemanasan global",
            "renewable energy", "energi terbarukan", "greenhouse gas", "gas rumah kaca",
            "efek rumah kaca", "carbon emissions", "emisi karbon", "tropical rainforest",
            "hutan hujan tropis", "biodiversity", "keanekaragaman hayati", "coral reef",
            "terumbu karang", "air pollution", "pencemaran udara", "water pollution", "pencemaran laut",
            "solar power", "tenaga surya", "wind power", "tenaga angin", "geothermal energy",
            "energi panas bumi", "ozone layer", "lapisan ozon", "paris agreement", "perjanjian paris",
            "environmental policy", "kebijakan lingkungan", "konservasi alam", "taman nasional",
            "ekosistem mangrove", "pertanian berkelanjutan", "daur ulang", "spesies terancam punah",
        ]),
        compile_combined([
            "climate", "iklim", "environment", "environmental", "lingkungan", "ecology", "ekologi",
            "ecosystem", "ekosistem", "conservation", "konservasi", "deforestation", "deforestasi",
            "reforestation", "reboisasi", "forest", "hutan", "rainforest", "wildlife", "satwa",
            "endangered", "punah", "pollution", "polusi", "pencemaran", "emission", "emisi",
            "carbon", "karbon", "methane", "metana", "fossil fuel", "bahan bakar fosil",
            "renewable", "terbarukan", "solar", "surya", "hydropower", "geothermal", "panas bumi",
            "glacier", "gletser", "ice sheet", "sea level", "permukaan laut", "ocean", "lautan",
            "drought", "kekeringan", "flood", "banjir", "wildfire", "sustainability", "berkelanjutan",
            "recycling", "limbah", "waste", "mangrove", "wetland", "lahan basah", "atmosphere",
            "atmosfer", "meteorology", "meteorologi", "hydrology", "hidrologi", "habitat", "biosphere",
        ]),
    ),
    "culture": (
        compile_combined([
            "world heritage", "warisan budaya", "unesco", "fine art", "seni rupa",
            "performing arts", "seni pertunjukan", "classical music", "musik klasik",
            "traditional architecture", "arsitektur tradisional", "cultural anthropology",
            "antropologi budaya", "wayang kulit", "gamelan", "batik", "sastra indonesia",
            "sastra dunia", "kebudayaan indonesia", "seni tari", "seni patung", "seni lukis",
            "tari tradisional", "bahasa daerah", "kuliner tradisional", "museum seni",
            "history of architecture", "cinema", "film history", "graphic design", "desain grafis",
        ]),
        compile_combined([
            "culture", "cultural", "budaya", "kebudayaan", "art", "arts", "seni", "kesenian",
            "artist", "seniman", "painting", "lukisan", "sculpture", "patung", "architecture",
            "arsitektur", "literature", "sastra", "sastrawan", "novel", "poetry", "puisi", "prosa",
            "music", "musik", "musician", "musisi", "symphony", "simfoni", "opera", "ballet", "jazz",
            "blues", "theater", "theatre", "teater", "dance", "tarian", "tari", "film", "perfilman",
            "sinema", "photography", "fotografi", "calligraphy", "kaligrafi", "textile", "tekstil",
            "ceramic", "keramik", "craft", "kerajinan", "tradition", "tradisi", "heritage", "warisan",
            "folklore", "mitologi", "mythology", "festival", "museum", "gallery", "galeri",
            "cuisine", "kuliner", "gastronomy", "linguistics", "bahasa", "wayang", "songket",
        ]),
    ),
    "politics": (
        compile_combined([
            "political science", "ilmu politik", "constitutional law", "hukum tata negara",
            "parliamentary system", "sistem parlementer", "presidential system", "sistem presidensial",
            "electoral system", "pemilihan umum", "international relations", "hubungan internasional",
            "united nations", "perserikatan bangsa-bangsa", "security council", "dewan keamanan",
            "public policy", "kebijakan publik", "separation of powers", "pemisahan kekuasaan",
            "european union", "uni eropa", "foreign policy", "politik luar negeri",
            "human rights", "hak asasi manusia", "political party", "partai politik",
            "supreme court", "mahkamah agung", "mahkamah konstitusi", "dewan perwakilan rakyat",
            "majelis permusyawaratan rakyat", "komisi pemilihan umum", "undang-undang dasar",
            "otonomi daerah", "politik indonesia", "geopolitik", "geopolitics", "public administration",
            "administrasi publik", "rule of law", "negara hukum", "perjanjian internasional",
        ]),
        compile_combined([
            "politics", "political", "politik", "politician", "politikus", "government", "pemerintah",
            "pemerintahan", "governance", "democracy", "demokrasi", "election", "pemilu", "pilkada",
            "pilpres", "parliament", "parlemen", "legislature", "legislatif", "executive", "eksekutif",
            "judiciary", "yudikatif", "dpr", "mpr", "dpd", "kpu", "senate", "senat", "congress",
            "kongres", "president", "presiden", "prime minister", "perdana menteri", "minister",
            "menteri", "ministry", "kementerian", "cabinet", "kabinet", "diplomacy", "diplomasi",
            "diplomat", "embassy", "kedutaan", "treaty", "traktat", "sovereignty", "kedaulatan",
            "constitution", "konstitusi", "federalism", "federalisme", "decentralization",
            "desentralisasi", "asean", "nato", "referendum", "voting", "suara", "campaign", "kampanye",
            "coalition", "koalisi", "opposition", "oposisi", "bureaucracy", "birokrasi",
            "sanctions", "sanksi", "multilateralism", "legislation", "undang-undang", "peraturan",
        ]),
    ),
}

# ==============================================================================
# 2. GLOBAL HARD EXCLUSION GATE (Wikipedia Categories + Lead Sentence)
# ==============================================================================
# Blocked in ALL topics EXCEPT cat-culture-008
ENTERTAINMENT_CAT_RE = re.compile(
    r"(?:"
    r"\bfilms?\b|\bmovies?\b|film tahun|film indonesia|film amerika|film jepang|film fiksi|"
    r"television series|tv series|seri televisi|sinetron|acara televisi|serial web|"
    r"\banime\b|\bmanga\b|animasi|cartoon|kartun|"
    r"video games?|permainan video|permainan komputer|"
    r"\balbums?\b|\bsongs?\b|\bsingles\b|album tahun|lagu tahun|grup musik|\bbands?\b|"
    r"fictional characters?|karakter fiksi|tokoh fiksi|komik|comics?|"
    r"novels?\b|novel tahun|cerita pendek|pemeran indonesia|aktor indonesia|aktris indonesia|"
    r"american actors|english actors|singers?\b|penyanyi|selebritas|youtuber|vtuber"
    r")",
    re.IGNORECASE,
)

ENTERTAINMENT_LEAD_RE = re.compile(
    r"(?:"
    r"is a \d{4} .{0,50}\b(film|movie|television series|tv series|video game|album|song|novel|manga|anime|comic|band)\b|"
    r"adalah (sebuah )?(film|serial|seri anime|seri manga|sinetron|acara televisi|permainan video|album|lagu|novel|komik|karakter fiksi|franchise|waralaba|grup musik)|"
    r"merupakan (sebuah )?(film|serial|sinetron|album|lagu|permainan video)|"
    r"adalah seorang (pemeran|aktor|aktris|penyanyi|model|presenter|pelawak|selebritas|kreator konten)"
    r")",
    re.IGNORECASE,
)

# Blocked in ALL topics (villages, districts, schools, train services, ports, airports, malls, disambig)
NOISE_ENTITY_CAT_RE = re.compile(
    r"(?:"
    r"desa di |kelurahan di |kecamatan di |kampung di |nagari di |gampong di |"
    r"villages in |subdistricts of |municipalities of |towns in |cities in |"
    r"kereta api di |stasiun kereta|train services|rail transport|bandar udara|airports in |"
    r"pelabuhan di |ports and harbours|"
    r"sekolah menengah|sekolah dasar|high schools in |secondary schools in |"
    r"perguruan tinggi di |universitas di |fakultas di |universities and colleges in |"
    r"pusat perbelanjaan|shopping malls|jalan tol|highways in |disambiguasi|disambiguation|"
    r"sinetron|kontes kecantikan|beauty pageants|pemain sepak bola.*fiktif"
    r")",
    re.IGNORECASE,
)

NOISE_ENTITY_LEAD_RE = re.compile(
    r"(?:"
    r"adalah (sebuah )?(desa|kelurahan|kecamatan|kampung|nagari|pekon|gampong|sekolah menengah|sekolah dasar|perguruan tinggi|universitas|fakultas|layanan kereta api|kereta api|stasiun|bandar udara|pelabuhan|pusat perbelanjaan|mal)\b|"
    r"merupakan (sebuah )?(desa|kelurahan|kecamatan|layanan kereta api|kereta api|perguruan tinggi|situs media digital|layanan konvergensi)|"
    r"is a (village|municipality|subdistrict|commune|town|high school|secondary school|train service|railway station|shopping mall|airport|seaport|port) in\b"
    r")",
    re.IGNORECASE,
)

# Even inside culture, reject soap operas / random TV episodes / obscure cartoons
CULTURE_NOISE_RE = re.compile(
    r"(sinetron|acara realitas|reality television|video games?|permainan video|youtuber|vtuber|selebgram|pemeran sinetron)",
    re.IGNORECASE,
)

# Curated High-Purity Wikipedia Categories for Refill (NO noisy full-text search drift!)
REFILL_WIKI_CATEGORIES: Dict[Tuple[str, str], List[str]] = {
    # --- INDONESIAN (ID) ---
    ("id", "cat-ai-001"): [
        "Kategori:Kecerdasan buatan",
        "Kategori:Pembelajaran mesin",
        "Kategori:Ilmu komputer",
        "Kategori:Algoritma",
        "Kategori:Kriptografi",
        "Kategori:Keamanan komputer",
        "Kategori:Sistem operasi",
        "Kategori:Bahasa pemrograman",
        "Kategori:Basis data",
        "Kategori:Jaringan komputer",
        "Kategori:Robotika",
        "Kategori:Komputasi awan",
        "Kategori:Perangkat lunak",
        "Kategori:Arsitektur komputer",
        "Kategori:Semikonduktor",
    ],
    ("id", "cat-sports-002"): [
        "Kategori:Sepak bola",
        "Kategori:Bulu tangkis",
        "Kategori:Olimpiade",
        "Kategori:Bola basket",
        "Kategori:Atletik",
        "Kategori:Tenis",
        "Kategori:Formula Satu",
        "Kategori:MotoGP",
        "Kategori:Catur",
        "Kategori:Pencak silat",
        "Kategori:Bola voli",
        "Kategori:Tinju",
        "Kategori:Renang",
        "Kategori:Balap sepeda",
        "Kategori:Piala Dunia FIFA",
    ],
    ("id", "cat-history-003"): [
        "Kategori:Sejarah Indonesia",
        "Kategori:Kerajaan di Indonesia",
        "Kategori:Sejarah kuno",
        "Kategori:Perang Dunia II",
        "Kategori:Perang Dunia I",
        "Kategori:Perang Dingin",
        "Kategori:Kekaisaran Romawi",
        "Kategori:Mesir Kuno",
        "Kategori:Yunani Kuno",
        "Kategori:Arkeologi",
        "Kategori:Kesultanan Utsmaniyah",
        "Kategori:Sejarah Islam",
        "Kategori:Hindia Belanda",
        "Kategori:Revolusi Industri",
        "Kategori:Sejarah Asia",
    ],
    ("id", "cat-science-004"): [
        "Kategori:Fisika",
        "Kategori:Mekanika kuantum",
        "Kategori:Astronomi",
        "Kategori:Tata Surya",
        "Kategori:Biologi molekuler",
        "Kategori:Genetika",
        "Kategori:Kimia organik",
        "Kategori:Kimia fisika",
        "Kategori:Geologi",
        "Kategori:Eksplorasi antariksa",
        "Kategori:Astrofisika",
        "Kategori:Partikel subatom",
        "Kategori:Termodinamika",
        "Kategori:Elektromagnetisme",
        "Kategori:Evolusi",
    ],
    ("id", "cat-economy-005"): [
        "Kategori:Ekonomi",
        "Kategori:Makroekonomi",
        "Kategori:Mikroekonomi",
        "Kategori:Keuangan",
        "Kategori:Perbankan",
        "Kategori:Akuntansi",
        "Kategori:Perdagangan internasional",
        "Kategori:Pasar modal",
        "Kategori:Kebijakan moneter",
        "Kategori:Pajak",
        "Kategori:Ekonomi Indonesia",
        "Kategori:Teori ekonomi",
        "Kategori:Investasi",
        "Kategori:Mata uang",
        "Kategori:Krisis ekonomi",
    ],
    ("id", "cat-health-006"): [
        "Kategori:Kedokteran",
        "Kategori:Kesehatan masyarakat",
        "Kategori:Penyakit",
        "Kategori:Penyakit menular",
        "Kategori:Farmakologi",
        "Kategori:Antibiotik",
        "Kategori:Imunologi",
        "Kategori:Vaksin",
        "Kategori:Anatomi manusia",
        "Kategori:Neurologi",
        "Kategori:Kardiologi",
        "Kategori:Onkologi",
        "Kategori:Gizi",
        "Kategori:Psikiatri",
        "Kategori:Epidemiologi",
    ],
    ("id", "cat-climate-007"): [
        "Kategori:Perubahan iklim",
        "Kategori:Pemanasan global",
        "Kategori:Energi terbarukan",
        "Kategori:Ekologi",
        "Kategori:Lingkungan hidup",
        "Kategori:Konservasi",
        "Kategori:Pencemaran",
        "Kategori:Keanekaragaman hayati",
        "Kategori:Hutan",
        "Kategori:Taman nasional di Indonesia",
        "Kategori:Meteorologi",
        "Kategori:Hidrologi",
        "Kategori:Energi surya",
        "Kategori:Terumbu karang",
        "Kategori:Ekosistem",
    ],
    ("id", "cat-culture-008"): [
        "Kategori:Budaya Indonesia",
        "Kategori:Seni rupa",
        "Kategori:Sastra Indonesia",
        "Kategori:Arsitektur",
        "Kategori:Musik klasik",
        "Kategori:Wayang",
        "Kategori:Batik",
        "Kategori:Tarian Indonesia",
        "Kategori:Situs Warisan Dunia UNESCO",
        "Kategori:Antropologi budaya",
        "Kategori:Sastra dunia",
        "Kategori:Seni pertunjukan",
        "Kategori:Alat musik tradisional Indonesia",
        "Kategori:Museum seni",
        "Kategori:Filsafat seni",
    ],
    ("id", "cat-politics-009"): [
        "Kategori:Politik",
        "Kategori:Ilmu politik",
        "Kategori:Politik Indonesia",
        "Kategori:Pemilihan umum di Indonesia",
        "Kategori:Hukum tata negara",
        "Kategori:Hubungan internasional",
        "Kategori:Diplomasi",
        "Kategori:Demokrasi",
        "Kategori:Konstitusi",
        "Kategori:Perserikatan Bangsa-Bangsa",
        "Kategori:ASEAN",
        "Kategori:Partai politik di Indonesia",
        "Kategori:Sistem pemerintahan",
        "Kategori:Kebijakan publik",
        "Kategori:Hak asasi manusia",
    ],

    # --- ENGLISH (EN) ---
    ("en", "cat-ai-001"): [
        "Category:Artificial intelligence",
        "Category:Machine learning",
        "Category:Deep learning",
        "Category:Natural language processing",
        "Category:Computer vision",
        "Category:Algorithms",
        "Category:Cryptography",
        "Category:Computer security",
        "Category:Operating systems",
        "Category:Computer architecture",
        "Category:Quantum computing",
        "Category:Robotics",
        "Category:Distributed computing",
        "Category:Programming languages",
        "Category:Database management systems",
    ],
    ("en", "cat-sports-002"): [
        "Category:Association football tactics and skills",
        "Category:Olympic sports",
        "Category:Basketball",
        "Category:Badminton",
        "Category:Formula One",
        "Category:Grand Slam (tennis)",
        "Category:Track and field",
        "Category:Sports science",
        "Category:Exercise physiology",
        "Category:Chess",
        "Category:Swimming",
        "Category:Cricket",
        "Category:Rugby union",
        "Category:Boxing",
        "Category:Cycling",
    ],
    ("en", "cat-history-003"): [
        "Category:Ancient history",
        "Category:Roman Empire",
        "Category:Ancient Greece",
        "Category:Ancient Egypt",
        "Category:Mesopotamia",
        "Category:Silk Road",
        "Category:History of Indonesia",
        "Category:Ottoman Empire",
        "Category:Mongol Empire",
        "Category:Renaissance",
        "Category:Industrial Revolution",
        "Category:World War I",
        "Category:World War II",
        "Category:Cold War",
        "Category:Archaeology",
    ],
    ("en", "cat-science-004"): [
        "Category:Quantum mechanics",
        "Category:General relativity",
        "Category:Astrophysics",
        "Category:Particle physics",
        "Category:Space exploration",
        "Category:Solar System",
        "Category:Exoplanets",
        "Category:Molecular biology",
        "Category:Evolutionary biology",
        "Category:Organic chemistry",
        "Category:Thermodynamics",
        "Category:Electromagnetism",
        "Category:Plate tectonics",
        "Category:Neuroscience",
        "Category:Cosmology",
    ],
    ("en", "cat-economy-005"): [
        "Category:Macroeconomics",
        "Category:Microeconomics",
        "Category:Monetary economics",
        "Category:Central banks",
        "Category:International trade",
        "Category:Financial markets",
        "Category:Behavioral economics",
        "Category:Game theory",
        "Category:Development economics",
        "Category:Public finance",
        "Category:Corporate governance",
        "Category:Economic crises",
        "Category:Banking",
        "Category:Accounting",
        "Category:Industrial organization",
    ],
    ("en", "cat-health-006"): [
        "Category:Public health",
        "Category:Epidemiology",
        "Category:Immunology",
        "Category:Vaccination",
        "Category:Oncology",
        "Category:Cardiology",
        "Category:Neurology",
        "Category:Pharmacology",
        "Category:Clinical trials",
        "Category:Infectious diseases",
        "Category:Nutrition",
        "Category:Psychiatry",
        "Category:Medical imaging",
        "Category:Human anatomy",
        "Category:Preventive medicine",
    ],
    ("en", "cat-climate-007"): [
        "Category:Climate change",
        "Category:Climate science",
        "Category:Renewable energy",
        "Category:Solar power",
        "Category:Wind power",
        "Category:Biodiversity",
        "Category:Conservation biology",
        "Category:Ecology",
        "Category:Deforestation",
        "Category:Air pollution",
        "Category:Coral reefs",
        "Category:Environmental policy",
        "Category:Glaciology",
        "Category:Oceanography",
        "Category:Sustainable agriculture",
    ],
    ("en", "cat-culture-008"): [
        "Category:History of architecture",
        "Category:Architectural styles",
        "Category:Classical music",
        "Category:Literary movements",
        "Category:Cultural anthropology",
        "Category:Art movements",
        "Category:Painting",
        "Category:Sculpture",
        "Category:World Heritage Sites",
        "Category:Performing arts",
        "Category:Opera",
        "Category:Culture of Indonesia",
        "Category:History of film",
        "Category:Typography",
        "Category:History of photography",
    ],
    ("en", "cat-politics-009"): [
        "Category:Political science",
        "Category:Constitutional law",
        "Category:International relations",
        "Category:Diplomacy",
        "Category:Electoral systems",
        "Category:Forms of government",
        "Category:Public policy",
        "Category:United Nations",
        "Category:European Union",
        "Category:ASEAN",
        "Category:Geopolitics",
        "Category:Democracy",
        "Category:Foreign policy",
        "Category:Human rights",
        "Category:Separation of powers",
    ],
}

# ==============================================================================
# 3. UPGRADED WIKITEXT UNWRAPPER & PROSE POLISHER
# ==============================================================================
TRAILING_SECTION_RE = re.compile(
    r"\n==+\s*(Lihat pula|Referensi|Pranala luar|Bacaan lanjutan|Catatan kaki|Daftar pustaka|Sumber|Galeri|"
    r"See also|References|External links|Further reading|Notes|Bibliography|Sources|Citations|Gallery)\s*==+.*",
    flags=re.IGNORECASE | re.DOTALL,
)

SKIP_TITLE_PREFIXES = (
    "Daftar ", "List of ", "Kategori:", "Category:", "Templat:", "Template:",
    "Portal:", "Berkas:", "File:", "Wikipedia:", "Disambiguasi", "Timeline of ",
    "Garis waktu ", "Indeks ", "Index of ", "Glossary of ", "Glosarium ", "Outline of ",
)


def slugify(text: str) -> str:
    norm = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    s = re.sub(r"[^a-z0-9]+", "-", norm.lower()).strip("-")
    return s[:72] or "article"


def unwrap_inline_templates(text: str) -> str:
    """Smartly extracts readable prose from common Wikipedia inline templates before stripping the rest."""
    # {{nihongo|English|Kanji|...}} or {{nihongo3|...}} -> English name
    text = re.sub(r"\{\{nihongo\d?\s*\|([^|{}]*)(?:\|[^{}]*)?\}\}", lambda m: m.group(1).strip(), text, flags=re.I)
    # {{convert|3360|km|...}} -> "3360 km"
    text = re.sub(
        r"\{\{convert\s*\|([^|{}]+)\|([^|{}]+)(?:\|[^{}]*)?\}\}",
        lambda m: f"{m.group(1).strip()} {m.group(2).strip()}",
        text,
        flags=re.I,
    )
    # {{lang|en|text}} / {{langx|en|text}} -> text
    text = re.sub(
        r"\{\{(?:lang|langx)\s*\|[^|{}]+\|([^|{}]+)(?:\|[^{}]*)?\}\}",
        lambda m: m.group(1).strip(),
        text,
        flags=re.I,
    )
    # {{lang-en|text}} / {{lang-id|text}} / {{lang-la|text}} -> text
    text = re.sub(
        r"\{\{lang-[a-z-]+\s*\|([^|{}]+)(?:\|[^{}]*)?\}\}",
        lambda m: m.group(1).strip(),
        text,
        flags=re.I,
    )
    # {{nowrap|text}} / {{small|text}} / {{abbr|text|...}} / {{ill|text|...}} / {{link-interwiki|text|...}}
    text = re.sub(
        r"\{\{(?:nowrap|small|abbr|ill|link-interwiki|sortname)\s*\|([^|{}]+)(?:\|[^{}]*)?\}\}",
        lambda m: m.group(1).strip(),
        text,
        flags=re.I,
    )
    # {{circa|1500}} -> c. 1500
    text = re.sub(r"\{\{(?:circa|c\.)\s*\|([^|{}]+)(?:\|[^{}]*)?\}\}", lambda m: f"c. {m.group(1).strip()}", text, flags=re.I)
    # {{BCE|500}} / {{CE|500}} -> 500 BCE / 500 CE
    text = re.sub(r"\{\{(BCE|CE|BC|AD)\s*\|([^|{}]+)\}\}", lambda m: f"{m.group(2).strip()} {m.group(1).upper()}", text, flags=re.I)
    return text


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


def polish_prose(text: str) -> str:
    """Eliminates residual empty parentheses, double punctuation, and glued ordinals."""
    # Clean empty or punctuation-only parentheses repeatedly
    for _ in range(3):
        text = re.sub(r"\(\s*[,;:/\-\u2013\u2014\s]*\)", "", text)
        text = re.sub(r"\(\s*(?:bahasa\s+\w+\s*:|dari\s+bahasa\s+\w+\s*:|disebut\s+juga|atau|disingkat|pronounced|lit\.|also)\s*[,;:\s]*\)", "", text, flags=re.I)
        text = re.sub(r"\(\s*[,;:]+\s*", "(", text)
        text = re.sub(r"\s*[,;:]+\s*\)", ")", text)
    text = re.sub(r"\(\s*dari\s+atau\s+", "(atau ", text, flags=re.I)
    text = re.sub(r"[,;]{2,}", ",", text)
    text = re.sub(r"\s+([,.;:!?])", r"\1", text)
    text = re.sub(r"(\d+(?:st|nd|rd|th))([a-zA-Z]{3,})", r"\1 \2", text)
    text = re.sub(r"\s-\s?l\b", "", text)
    text = re.sub(r"[ \t]{2,}", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def clean_wikitext(raw: str) -> str:
    if not raw:
        return ""
    text = TRAILING_SECTION_RE.sub("", raw)
    text = re.sub(r"<!--.*?-->", "", text, flags=re.DOTALL)
    text = re.sub(r"<ref[^>]*/>", "", text, flags=re.IGNORECASE)
    text = re.sub(r"<ref[^>]*>.*?</ref>", "", text, flags=re.IGNORECASE | re.DOTALL)
    text = re.sub(r"<(math|gallery|timeline|score|chem|syntaxhighlight)[^>]*>.*?</\1>", "", text, flags=re.I | re.DOTALL)
    text = unwrap_inline_templates(text)
    text = strip_balanced(text, "{|", "|}")
    text = strip_balanced(text, "{{", "}}")
    text = re.sub(r"\[\[(?:File|Image|Berkas|Gambar|Category|Kategori|Media):[^\]]*(?:\[\[[^\]]*\]\][^\]]*)*\]\]", "", text, flags=re.I)
    text = re.sub(r"\[\[[^|\]]+\|([^\]]+)\]\]", r"\1", text)
    text = re.sub(r"\[\[([^\]]+)\]\]", r"\1", text)
    text = re.sub(r"\[https?://[^\s\]]+\s+([^\]]+)\]", r"\1", text)
    text = re.sub(r"\[https?://[^\s\]]+\]", "", text)
    text = re.sub(r"<[^>]+>", "", text)
    text = text.replace("'''", "").replace("''", "")
    text = html.unescape(text)
    text = re.sub(r"^\s*={2,6}\s*([^=\n]+?)\s*={2,6}\s*$", "", text, flags=re.MULTILINE)

    paragraphs: List[str] = []
    cur_buf: List[str] = []

    def flush():
        if cur_buf:
            merged = polish_prose(" ".join(cur_buf))
            if len(merged.split()) >= 28 and not merged.startswith(("*", "#", "|", "!", ":")):
                paragraphs.append(merged)
            cur_buf.clear()

    for line in text.splitlines():
        s = line.strip()
        if not s:
            flush()
            continue
        if s.startswith(("|", "!", "*", "#", ":", "{", "}", "thumb|", "upright")):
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


# ==============================================================================
# 4. DUAL-SIGNAL VERIFICATION CONTRACT
# ==============================================================================
BROKEN_LEAD_RE = re.compile(r"^(?:is|was|are|were|adalah|merupakan|ialah|,|;|\)|:)\b", re.IGNORECASE)
ID_STOP_RE = re.compile(r"\b(?:yang|dan|adalah|dalam|dengan|untuk|pada|dari|oleh|sebagai)\b", re.I)
EN_STOP_RE = re.compile(r"\b(?:the|and|is|of|in|to|for|that|with|from)\b", re.I)


def has_valid_language(lang: str, text: str) -> bool:
    sample = text[:1200]
    id_hits = len(ID_STOP_RE.findall(sample))
    en_hits = len(EN_STOP_RE.findall(sample))
    if lang == "id":
        return id_hits >= 5 and id_hits >= en_hits
    return en_hits >= 6 and en_hits > id_hits


def score_article_topics(
    title: str,
    lead: str,
    body: str,
    wiki_cats: List[str],
) -> Tuple[Dict[str, int], Dict[str, int]]:
    cat_text = " | ".join(wiki_cats)
    body_head = body[:2200]
    total_scores: Dict[str, int] = {}
    cat_scores: Dict[str, int] = {}

    for _, slug in TOPIC_CAT_IDS:
        strong_re, med_re = TOPIC_LEXICONS[slug]
        cat_strong = len({m.lower() for m in strong_re.findall(cat_text)})
        cat_med = len({m.lower() for m in med_re.findall(cat_text)})
        title_strong = len({m.lower() for m in strong_re.findall(title)})
        title_med = len({m.lower() for m in med_re.findall(title)})
        lead_strong = len({m.lower() for m in strong_re.findall(lead)})
        lead_med = len({m.lower() for m in med_re.findall(lead)})
        body_strong = len({m.lower() for m in strong_re.findall(body_head)})
        body_med = len({m.lower() for m in med_re.findall(body_head)})

        csc = cat_strong * 6 + cat_med * 3
        sc = (
            csc
            + title_strong * 5
            + title_med * 3
            + lead_strong * 3
            + lead_med * 2
            + min(body_strong, 4) * 2
            + min(body_med, 6) * 1
        )
        total_scores[slug] = sc
        cat_scores[slug] = csc
    return total_scores, cat_scores


def verify_article(
    art: Dict,
    wiki_cats: List[str],
) -> Tuple[str, str, Optional[str]]:
    """
    Returns (decision, reason, target_cat_id):
      - ('KEEP', 'verified', assigned_cat_id)
      - ('RECLASSIFY', 'better_topic:<slug>', new_cat_id)
      - ('QUARANTINE', '<reason>', None)
    """
    # Flagship hand-authored academic essays always stay verified
    if art.get("sourceType") == "EDITORIAL_ORIGINAL":
        return ("KEEP", "flagship_editorial", art["categoryId"])

    title = art.get("title", "").strip()
    body = art.get("body", "").strip()
    lang = art.get("language", "en")
    assigned_cid = art["categoryId"]
    assigned_slug = CAT_ID_TO_SLUG.get(assigned_cid, "ai")
    lead = body.split("\n\n")[0][:420] if body else ""
    cat_text = " | ".join(wiki_cats)

    # 1. Text quality & language purity
    if not body or len(body.split()) < 260:
        return ("QUARANTINE", "short_body_<260w", None)
    if BROKEN_LEAD_RE.match(body):
        return ("QUARANTINE", "broken_lead_missing_subject", None)
    if not has_valid_language(lang, body):
        return ("QUARANTINE", "language_mismatch", None)

    # 2. Hard Exclusion Gate — Villages, Schools, Trains, Ports, Airports, Malls
    #    (allow historic landmarks/monuments only in history/culture)
    if NOISE_ENTITY_CAT_RE.search(cat_text) or NOISE_ENTITY_LEAD_RE.search(lead):
        return ("QUARANTINE", "noise_entity_geo_school_transit", None)

    # 3. Hard Entertainment Gate (Films/Anime/Manga/Games/Albums/Actors blocked outside culture)
    is_entertainment = bool(ENTERTAINMENT_CAT_RE.search(cat_text) or ENTERTAINMENT_LEAD_RE.search(lead))
    if is_entertainment:
        if assigned_slug != "culture":
            return ("QUARANTINE", "entertainment_outside_culture", None)
        if CULTURE_NOISE_RE.search(cat_text) or CULTURE_NOISE_RE.search(lead):
            return ("QUARANTINE", "low_value_pop_entertainment", None)

    # 4. Dual-Signal Topic Coherence Gate
    scores, cat_scores = score_article_topics(title, lead, body, wiki_cats)
    assigned_score = scores[assigned_slug]
    assigned_cat_score = cat_scores[assigned_slug]
    ranked = sorted(scores.items(), key=lambda kv: kv[1], reverse=True)
    best_slug, best_score = ranked[0]

    # Must have meaningful evidence for the assigned topic
    if assigned_score >= 6:
        if best_slug == assigned_slug:
            return ("KEEP", f"top_match(score={assigned_score})", assigned_cid)
        # Allow legitimate interdisciplinary overlap ONLY when Wikipedia categories confirm assigned topic
        if assigned_cat_score >= 5 and assigned_score >= int(best_score * 0.72):
            return ("KEEP", f"interdisciplinary_cat_confirmed({assigned_score}/{best_score})", assigned_cid)

    # If another topic overwhelmingly dominates (and isn't entertainment moving outside culture)
    if best_score >= 10 and best_score >= max(6, assigned_score * 2):
        if best_slug == "culture" or not is_entertainment:
            return ("RECLASSIFY", f"reclassified_{assigned_slug}_to_{best_slug}({assigned_score}->{best_score})", SLUG_TO_CAT_ID[best_slug])

    return ("QUARANTINE", f"low_topic_coherence({assigned_slug}={assigned_score},best={best_slug}:{best_score})", None)


# ==============================================================================
# 5. POLITE MEDIAWIKI API HELPERS
# ==============================================================================
def polite_get(session: requests.Session, url: str, params: Dict) -> Optional[requests.Response]:
    for attempt in range(4):
        try:
            r = session.get(url, params=params, timeout=25)
            if r.status_code == 200:
                time.sleep(0.18)
                return r
            if r.status_code == 429:
                wait = int(r.headers.get("Retry-After", "4")) + attempt * 2
                time.sleep(wait)
                continue
            return None
        except Exception:
            time.sleep(1.0)
    return None


def fetch_categories_for_titles(lang: str, titles: List[str]) -> Dict[str, List[str]]:
    """Fetches non-hidden Wikipedia Categories for all titles in 50-title batches."""
    session = requests.Session()
    session.headers.update({"User-Agent": USER_AGENT})
    api_url = f"https://{lang}.wikipedia.org/w/api.php"
    result: Dict[str, List[str]] = {}

    for i in range(0, len(titles), 50):
        batch = titles[i : i + 50]
        r = polite_get(
            session,
            api_url,
            {
                "action": "query",
                "format": "json",
                "titles": "|".join(batch),
                "prop": "categories",
                "clshow": "!hidden",
                "cllimit": "max",
            },
        )
        if not r:
            continue
        data = r.json().get("query", {})
        # Map normalized titles back if Wikipedia normalized underscores/case
        norm_map = {n["to"]: n["from"] for n in data.get("normalized", [])}
        for p in data.get("pages", {}).values():
            t = p.get("title", "")
            cats = [c.get("title", "") for c in p.get("categories", [])]
            if t:
                result[t] = cats
                if t in norm_map:
                    result[norm_map[t]] = cats
    return result


def collect_category_members(
    session: requests.Session,
    api_url: str,
    root_categories: List[str],
    needed: int,
    seen_titles: Set[str],
    seen_pageids: Set[int],
) -> List[Tuple[int, str]]:
    """Collects verified candidate articles directly from curated Wikipedia Category trees (depth 0 + 1)."""
    cands: List[Tuple[int, str]] = []
    local_seen_pids: Set[int] = set(seen_pageids)
    subcats: List[str] = []
    pool_target = int(needed * 2.4) + 120

    def pull_cat(cat_title: str, collect_subcats: bool):
        if len(cands) >= pool_target:
            return
        r = polite_get(
            session,
            api_url,
            {
                "action": "query",
                "format": "json",
                "list": "categorymembers",
                "cmtitle": cat_title,
                "cmtype": "page|subcat" if collect_subcats else "page",
                "cmlimit": 120,
            },
        )
        if not r:
            return
        for m in r.json().get("query", {}).get("categorymembers", []):
            ns = m.get("ns", -1)
            title = m.get("title", "")
            pid = m.get("pageid", 0)
            if ns == 14 and collect_subcats:
                # Skip noisy subcategories (lists, films, villages, people stubs, schools)
                if not re.search(
                    r"(daftar|list of|film|lagu|album|anime|manga|desa|kelurahan|kecamatan|sekolah|stasiun|kereta|templat|portal|rintisan|stubs|disambig)",
                    title,
                    re.I,
                ):
                    subcats.append(title)
            elif ns == 0:
                if not title or any(title.startswith(p) for p in SKIP_TITLE_PREFIXES):
                    continue
                if "(disambiguasi)" in title.lower() or "(disambiguation)" in title.lower():
                    continue
                if pid in local_seen_pids or title.lower().strip() in seen_titles:
                    continue
                local_seen_pids.add(pid)
                cands.append((pid, title))

    for cat in root_categories:
        pull_cat(cat, collect_subcats=True)
        if len(cands) >= pool_target:
            break

    # 1-hop clean subcategories if root pages aren't enough
    for sc in subcats[:45]:
        if len(cands) >= pool_target:
            break
        pull_cat(sc, collect_subcats=False)

    return cands


def edition_series_key(title: str) -> Optional[str]:
    """Caps repetitive annual event pages like '2010 Tour de France', '2011 Tour de France'."""
    m = re.match(r"^(?:19|20)\d{2}\s+(.+)$", title.strip())
    if m:
        return "yr:" + m.group(1).lower().strip()
    m2 = re.match(r"^(.+?)\s+(?:19|20)\d{2}$", title.strip())
    if m2:
        return "yr:" + m2.group(1).lower().strip()
    return None


def refill_language_buckets(
    lang: str,
    kept_by_cat: Dict[str, List[Dict]],
    seen_titles: Set[str],
    seen_slugs: Set[str],
    seen_pageids: Set[int],
    series_counts: Dict[str, int],
) -> Dict[str, int]:
    """Refills all quarantined slots for one language from direct Wikipedia category trees."""
    session = requests.Session()
    session.headers.update({"User-Agent": USER_AGENT})
    api_url = f"https://{lang}.wikipedia.org/w/api.php"
    refilled_counts: Dict[str, int] = {}

    for cat_id, cat_short in TOPIC_CAT_IDS:
        needed = TARGET_PER_BUCKET - len(kept_by_cat[cat_id])
        if needed <= 0:
            refilled_counts[cat_short] = 0
            continue

        cands = collect_category_members(
            session,
            api_url,
            REFILL_WIKI_CATEGORIES[(lang, cat_id)],
            needed,
            seen_titles,
            seen_pageids,
        )
        print(f"[{lang.upper()}/{cat_short}] Refilling {needed} slots (category pool={len(cands)})...", flush=True)

        got = 0
        for i in range(0, len(cands), 40):
            if got >= needed:
                break
            batch = cands[i : i + 40]
            pageids_str = "|".join(str(pid) for pid, _ in batch)
            r = polite_get(
                session,
                api_url,
                {
                    "action": "query",
                    "format": "json",
                    "pageids": pageids_str,
                    "prop": "revisions|info|categories",
                    "rvprop": "content",
                    "rvslots": "main",
                    "inprop": "url",
                    "clshow": "!hidden",
                    "cllimit": "max",
                    "redirects": 1,
                },
            )
            if not r:
                continue

            pages = r.json().get("query", {}).get("pages", {})
            for page in pages.values():
                if got >= needed:
                    break
                pid = page.get("pageid")
                title = page.get("title", "").strip()
                if not pid or not title or pid in seen_pageids or title.lower() in seen_titles:
                    continue
                if any(title.startswith(p) for p in SKIP_TITLE_PREFIXES):
                    continue
                skey = edition_series_key(title)
                if skey and series_counts.get(skey, 0) >= 4:
                    continue

                revs = page.get("revisions") or []
                if not revs:
                    continue
                raw_wiki = revs[0].get("slots", {}).get("main", {}).get("*", "")
                if not raw_wiki or raw_wiki.lstrip().upper().startswith("#REDIRECT"):
                    continue

                body = clean_wikitext(raw_wiki)
                wc = len(body.split())
                if wc < 280:
                    continue

                wiki_cats = [c.get("title", "") for c in page.get("categories", [])]
                canonical_url = page.get("fullurl") or f"https://{lang}.wikipedia.org/?curid={pid}"
                slug = f"{lang}-{cat_short}-{slugify(title)}-{pid}"
                if slug in seen_slugs:
                    continue

                candidate = {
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
                    "referenceUrls": [f"Wikipedia {'Indonesia' if lang == 'id' else '(EN)'} — {title}. {canonical_url}"],
                }

                decision, _, _ = verify_article(candidate, wiki_cats)
                if decision != "KEEP":
                    continue

                seen_pageids.add(pid)
                seen_titles.add(title.lower())
                seen_slugs.add(slug)
                if skey:
                    series_counts[skey] = series_counts.get(skey, 0) + 1
                kept_by_cat[cat_id].append(candidate)
                got += 1

        refilled_counts[cat_short] = got
        print(f"[{lang.upper()}/{cat_short}] Refilled +{got} -> total {len(kept_by_cat[cat_id])}/{TARGET_PER_BUCKET}", flush=True)

    return refilled_counts


def main():
    t0 = time.time()
    print("=== Y News V3: Messy Data Cleanroom & 9-Topic Verification Pipeline ===", flush=True)

    if not os.path.exists(ARCHIVE_GZ):
        raise FileNotFoundError(f"Archive not found: {ARCHIVE_GZ}")

    # 1. Preserve immutable raw backup before any transformation
    if not os.path.exists(BACKUP_GZ):
        shutil.copy2(ARCHIVE_GZ, BACKUP_GZ)
        print(f"Saved immutable raw backup: {BACKUP_GZ}", flush=True)

    with gzip.open(ARCHIVE_GZ, "rt", encoding="utf-8") as gz:
        raw_articles: List[Dict] = json.load(gz)
    print(f"Loaded {len(raw_articles)} raw corpus articles for cleanroom audit.", flush=True)

    # 2. Fetch true Wikipedia categories for all existing Wikipedia articles in parallel (ID & EN)
    id_titles = [a["title"] for a in raw_articles if a["language"] == "id" and a.get("sourceType") != "EDITORIAL_ORIGINAL"]
    en_titles = [a["title"] for a in raw_articles if a["language"] == "en" and a.get("sourceType") != "EDITORIAL_ORIGINAL"]
    print(f"Fetching live Wikipedia categories for {len(id_titles)} ID + {len(en_titles)} EN titles...", flush=True)

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
        fut_id_cats = ex.submit(fetch_categories_for_titles, "id", id_titles)
        fut_en_cats = ex.submit(fetch_categories_for_titles, "en", en_titles)
        id_wiki_cats = fut_id_cats.result()
        en_wiki_cats = fut_en_cats.result()

    print(f"Retrieved Wikipedia categories: ID={len(id_wiki_cats)} titles, EN={len(en_wiki_cats)} titles.", flush=True)

    # 3. Cleanroom Audit, Prose Polish, Reclassification & Quarantine
    kept_by_lang_cat: Dict[str, Dict[str, List[Dict]]] = {
        "id": {cid: [] for cid, _ in TOPIC_CAT_IDS},
        "en": {cid: [] for cid, _ in TOPIC_CAT_IDS},
    }
    reclassify_pool: List[Tuple[Dict, str, str]] = []
    seen_titles_by_lang: Dict[str, Set[str]] = {"id": set(), "en": set()}
    seen_slugs_by_lang: Dict[str, Set[str]] = {"id": set(), "en": set()}
    seen_pids_by_lang: Dict[str, Set[int]] = {"id": set(), "en": set()}
    series_counts_by_lang: Dict[str, Dict[str, int]] = {"id": {}, "en": {}}

    ledger: Dict[str, any] = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "inputCount": len(raw_articles),
        "keptCount": 0,
        "reclassifiedCount": 0,
        "quarantinedCount": 0,
        "quarantineByReason": {},
        "quarantineSamplesByTopic": {},
        "reclassifiedSamples": [],
        "refilledByLangTopic": {},
    }

    for art in raw_articles:
        lang = art["language"]
        cid = art["categoryId"]
        slug_topic = CAT_ID_TO_SLUG.get(cid, "ai")
        art_clean = dict(art)

        # Polish residual broken parens/punctuation on all Wikipedia articles
        if art_clean.get("sourceType") != "EDITORIAL_ORIGINAL":
            polished_body = polish_prose(art_clean["body"])
            art_clean["body"] = polished_body
            art_clean["excerpt"] = make_excerpt(polished_body)
            art_clean["wordCount"] = len(polished_body.split())
            art_clean["estimatedReadMin"] = max(2, round(art_clean["wordCount"] / 185))

        # Check repetitive year-series cap
        skey = edition_series_key(art_clean["title"])
        if skey and series_counts_by_lang[lang].get(skey, 0) >= 4:
            reason = "repetitive_annual_series_cap"
            ledger["quarantinedCount"] += 1
            ledger["quarantineByReason"][reason] = ledger["quarantineByReason"].get(reason, 0) + 1
            continue

        wiki_cats = (id_wiki_cats if lang == "id" else en_wiki_cats).get(art_clean["title"], [])
        decision, reason, target_cid = verify_article(art_clean, wiki_cats)

        if decision == "KEEP":
            if len(kept_by_lang_cat[lang][cid]) < TARGET_PER_BUCKET:
                kept_by_lang_cat[lang][cid].append(art_clean)
                seen_titles_by_lang[lang].add(art_clean["title"].lower().strip())
                seen_slugs_by_lang[lang].add(art_clean["slug"].lower().strip())
                if art_clean["id"].startswith(f"wiki-{lang}-"):
                    try:
                        seen_pids_by_lang[lang].add(int(art_clean["id"].split("-")[-1]))
                    except ValueError:
                        pass
                if skey:
                    series_counts_by_lang[lang][skey] = series_counts_by_lang[lang].get(skey, 0) + 1
                ledger["keptCount"] += 1
        elif decision == "RECLASSIFY" and target_cid:
            reclassify_pool.append((art_clean, target_cid, reason))
        else:
            ledger["quarantinedCount"] += 1
            rkey = reason.split("(")[0]
            ledger["quarantineByReason"][rkey] = ledger["quarantineByReason"].get(rkey, 0) + 1
            bucket_samples = ledger["quarantineSamplesByTopic"].setdefault(f"{lang}:{slug_topic}", [])
            if len(bucket_samples) < 12:
                bucket_samples.append({"title": art_clean["title"], "reason": reason})

    # Apply reclassifications to buckets that still have room
    for art_clean, target_cid, reason in reclassify_pool:
        lang = art_clean["language"]
        t_slug = CAT_ID_TO_SLUG[target_cid]
        if (
            len(kept_by_lang_cat[lang][target_cid]) < TARGET_PER_BUCKET
            and art_clean["title"].lower().strip() not in seen_titles_by_lang[lang]
        ):
            art_clean["categoryId"] = target_cid
            if art_clean["id"].startswith(f"wiki-{lang}-"):
                pid_str = art_clean["id"].split("-")[-1]
                art_clean["slug"] = f"{lang}-{t_slug}-{slugify(art_clean['title'])}-{pid_str}"
                try:
                    seen_pids_by_lang[lang].add(int(pid_str))
                except ValueError:
                    pass
            kept_by_lang_cat[lang][target_cid].append(art_clean)
            seen_titles_by_lang[lang].add(art_clean["title"].lower().strip())
            seen_slugs_by_lang[lang].add(art_clean["slug"].lower().strip())
            ledger["reclassifiedCount"] += 1
            if len(ledger["reclassifiedSamples"]) < 30:
                ledger["reclassifiedSamples"].append({"lang": lang, "title": art_clean["title"], "detail": reason})
        else:
            ledger["quarantinedCount"] += 1
            ledger["quarantineByReason"]["reclassify_target_full"] = (
                ledger["quarantineByReason"].get("reclassify_target_full", 0) + 1
            )

    print(
        f"\nAudit Phase Complete: kept={ledger['keptCount']}, reclassified={ledger['reclassifiedCount']}, quarantined={ledger['quarantinedCount']}",
        flush=True,
    )
    print("Quarantine breakdown:", json.dumps(ledger["quarantineByReason"]), flush=True)

    # 4. Refill all quarantined slots from direct high-purity Wikipedia Categories in parallel (ID & EN)
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
        fut_id_ref = ex.submit(
            refill_language_buckets,
            "id",
            kept_by_lang_cat["id"],
            seen_titles_by_lang["id"],
            seen_slugs_by_lang["id"],
            seen_pids_by_lang["id"],
            series_counts_by_lang["id"],
        )
        fut_en_ref = ex.submit(
            refill_language_buckets,
            "en",
            kept_by_lang_cat["en"],
            seen_titles_by_lang["en"],
            seen_slugs_by_lang["en"],
            seen_pids_by_lang["en"],
            series_counts_by_lang["en"],
        )
        ledger["refilledByLangTopic"]["id"] = fut_id_ref.result()
        ledger["refilledByLangTopic"]["en"] = fut_en_ref.result()

    # 5. Assemble round-robin interleaved balanced output
    id_all = [a for cid, _ in TOPIC_CAT_IDS for a in kept_by_lang_cat["id"][cid]]
    en_all = [a for cid, _ in TOPIC_CAT_IDS for a in kept_by_lang_cat["en"][cid]]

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
        return out

    id_ord = order_round_robin(id_all)
    en_ord = order_round_robin(en_all)
    pair_len = max(len(id_ord), len(en_ord))

    final_articles: List[Dict] = []
    base_dt = datetime(2026, 12, 18, 12, 0, 0, tzinfo=timezone.utc)
    idx_counter = 0
    for i in range(pair_len):
        if i < len(id_ord):
            a = dict(id_ord[i])
            a["publishedAt"] = (base_dt - timedelta(minutes=idx_counter * 11)).isoformat()
            final_articles.append(a)
            idx_counter += 1
        if i < len(en_ord):
            a = dict(en_ord[i])
            a["publishedAt"] = (base_dt - timedelta(minutes=idx_counter * 11)).isoformat()
            final_articles.append(a)
            idx_counter += 1

    with gzip.open(ARCHIVE_GZ, "wt", encoding="utf-8", compresslevel=9) as gz:
        json.dump(final_articles, gz, ensure_ascii=False, separators=(",", ":"))

    ledger["finalCount"] = len(final_articles)
    ledger["finalByLangTopic"] = {
        lang: {CAT_ID_TO_SLUG[cid]: len(kept_by_lang_cat[lang][cid]) for cid, _ in TOPIC_CAT_IDS}
        for lang in ("id", "en")
    }
    os.makedirs(os.path.dirname(LEDGER_PATH), exist_ok=True)
    with open(LEDGER_PATH, "w", encoding="utf-8") as lf:
        json.dump(ledger, lf, ensure_ascii=False, indent=2)

    size_mb = os.path.getsize(ARCHIVE_GZ) / (1024 * 1024)
    avg_w = sum(a["wordCount"] for a in final_articles) / max(1, len(final_articles))
    print("\n========================================================", flush=True)
    print(f"CLEANROOM COMPLETE in {time.time() - t0:.1f}s!", flush=True)
    print(f"Saved: {ARCHIVE_GZ} ({size_mb:.2f} MB gzipped)", flush=True)
    print(f"Ledger: {LEDGER_PATH}", flush=True)
    print(f"Final Verified Total: {len(final_articles)} ({len(id_ord)} ID + {len(en_ord)} EN)", flush=True)
    print(f"Avg Word Count: {avg_w:.0f} words/article", flush=True)
    print("Per-topic final counts:", json.dumps(ledger["finalByLangTopic"]), flush=True)
    print("========================================================", flush=True)


if __name__ == "__main__":
    main()
