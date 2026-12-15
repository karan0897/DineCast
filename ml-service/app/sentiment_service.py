from pathlib import Path
import joblib

from app.preprocessing import normalize_hinglish_text
from app.train import SENTIMENT_MODEL_PATH

POSITIVE_TOKENS = {
    "good",
    "great",
    "tasty",
    "delicious",
    "fresh",
    "clean",
    "awesome",
    "nice",
    "love",
    "loved",
    "amazing",
    "best",
    "mast",
    "badhiya",
    "swadisht",
    "lajawab",
    "sahi",
    "accha",
    "garam",
    "kadak",
    "crispy",
    "soft",
    "hygienic",
    "neg_bekar",
    "neg_kharab",
}

NEGATIVE_TOKENS = {
    "bad",
    "worst",
    "waste",
    "useless",
    "pathetic",
    "horrible",
    "terrible",
    "disgusting",
    "awful",
    "inedible",
    "trash",
    "garbage",
    "rubbish",
    "tasteless",
    "stale",
    "cold",
    "dirty",
    "unhygienic",
    "bland",
    "salty",
    "oily",
    "raw",
    "less",
    "bekar",
    "bakwas",
    "kharab",
    "ganda",
    "ghatiya",
    "wahiyat",
    "kachra",
    "thanda",
    "kaccha",
    "kacchi",
    "kam",
    "smell",
    "soggy",
    "neg_accha",
    "neg_good",
    "neg_fresh",
    "neg_clean",
    "neg_tasty",
}


class SentimentAnalyzer:
    def __init__(self, model_path: Path = SENTIMENT_MODEL_PATH):
        self.model_path = model_path
        self._pipeline = None
        self.reload()

    def reload(self) -> None:
        if self.model_path.exists():
            self._pipeline = joblib.load(self.model_path)
        else:
            self._pipeline = None

    @property
    def model_loaded(self) -> bool:
        return self._pipeline is not None

    def _fallback_rule(self, text: str, rating: int | None = None) -> tuple[str, float]:
        normalized = normalize_hinglish_text(text)
        tokens = normalized.split()
        score = 0.0
        for tok in tokens:
            if tok in POSITIVE_TOKENS:
                score += 1.5
            elif tok in NEGATIVE_TOKENS:
                score -= 1.5

        if rating is not None:
            if rating >= 4:
                score += 1.0
            elif rating <= 2:
                score -= 1.0

        if score >= 0.75:
            conf = min(0.92, round(0.62 + score * 0.08, 4))
            return "positive", conf
        if score <= -0.75:
            conf = min(0.92, round(0.62 + abs(score) * 0.08, 4))
            return "negative", conf
        return "neutral", 0.60

    def predict(self, text: str, rating: int | None = None) -> dict[str, object]:
        cleaned = (text or "").strip()

        # If review text is empty, rely cleanly on star rating
        if not cleaned:
            if rating is not None:
                if rating >= 4:
                    return {"label": "positive", "confidence": 0.78, "method": "rating_only"}
                if rating <= 2:
                    return {"label": "negative", "confidence": 0.78, "method": "rating_only"}
            return {"label": "neutral", "confidence": 0.65, "method": "rating_only"}

        if self._pipeline is None:
            label, confidence = self._fallback_rule(cleaned, rating)
            return {"label": label, "confidence": confidence, "method": "fallback_rule"}

        probs = self._pipeline.predict_proba([cleaned])[0]
        classes = list(self._pipeline.classes_)
        prob_map = {str(cls): float(prob) for cls, prob in zip(classes, probs)}

        best_label = max(prob_map, key=lambda k: prob_map[k])
        best_conf = prob_map[best_label]

        tokens = set(normalize_hinglish_text(cleaned).split())
        has_pos_cue = bool(tokens & POSITIVE_TOKENS)
        has_neg_cue = bool(tokens & NEGATIVE_TOKENS)

        # If text explicitly carries negative cues without positive cues, never flip to positive via star rating
        if has_neg_cue and not has_pos_cue and best_label != "negative":
            neg_conf = max(0.75, prob_map.get("negative", 0.0))
            return {"label": "negative", "confidence": round(neg_conf, 4), "method": "ml_model"}

        # When ML confidence is low (< 0.55) and text has no conflicting cues, incorporate star rating
        if best_conf < 0.55 and rating is not None:
            if rating >= 4 and not has_neg_cue and prob_map.get("positive", 0.0) >= 0.25:
                return {"label": "positive", "confidence": round(max(0.6, best_conf), 4), "method": "ml_model"}
            if rating <= 2 and not has_pos_cue and prob_map.get("negative", 0.0) >= 0.25:
                return {"label": "negative", "confidence": round(max(0.6, best_conf), 4), "method": "ml_model"}

        return {
            "label": best_label,
            "confidence": round(best_conf, 4),
            "method": "ml_model",
        }
