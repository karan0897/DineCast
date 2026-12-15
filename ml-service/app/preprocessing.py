import re

SLANG_MAP = {
    "acha": "accha",
    "achha": "accha",
    "acchha": "accha",
    "badiya": "badhiya",
    "badia": "badhiya",
    "bdhiya": "badhiya",
    "bkwas": "bakwas",
    "bakwaas": "bakwas",
    "thnda": "thanda",
    "thandaa": "thanda",
    "kharaab": "kharab",
    "khrab": "kharab",
    "bekaar": "bekar",
    "bkar": "bekar",
    "gndaa": "ganda",
    "gnda": "ganda",
    "nhi": "nahi",
    "naa": "na",
    "mst": "mast",
    "maast": "mast",
    "swad": "swadisht",
    "tasty": "tasty",
    "yummy": "tasty",
    "awsm": "awesome",
    "awsome": "awesome",
}

NEGATION_WORDS = {"not", "no", "never", "nahi", "mat", "na"}


def normalize_hinglish_text(text: str) -> str:
    """
    Preprocess Hinglish/English meal reviews:
    1. Lowercase and strip extra punctuation
    2. Collapse elongated repeated characters (e.g., 'goooood' -> 'good')
    3. Normalize common Hinglish slang spellings
    4. Join negation cues with the following token (e.g., 'nahi accha' -> 'neg_accha')
    """
    if not text:
        return ""

    cleaned = text.lower()
    cleaned = re.sub(r"([a-z])\1{2,}", r"\1\1", cleaned)
    # Collapse double-o/a variants in common words like goood -> good, baaad -> bad
    cleaned = re.sub(r"[^a-z0-9\s]", " ", cleaned)
    raw_tokens = [t for t in cleaned.split() if t]

    normalized_tokens: list[str] = []
    for tok in raw_tokens:
        mapped = SLANG_MAP.get(tok, tok)
        normalized_tokens.append(mapped)

    output_tokens: list[str] = []
    i = 0
    while i < len(normalized_tokens):
        tok = normalized_tokens[i]
        if tok in NEGATION_WORDS and i + 1 < len(normalized_tokens):
            next_tok = normalized_tokens[i + 1]
            output_tokens.append(f"neg_{next_tok}")
            i += 2
            continue
        output_tokens.append(tok)
        i += 1

    return " ".join(output_tokens)
