from pathlib import Path
import joblib
import numpy as np
from sklearn.ensemble import RandomForestRegressor
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline

from app.preprocessing import normalize_hinglish_text

ARTIFACTS_DIR = Path(__file__).resolve().parent.parent / "artifacts"
SENTIMENT_MODEL_PATH = ARTIFACTS_DIR / "sentiment_pipeline.joblib"
TURNOUT_MODEL_PATH = ARTIFACTS_DIR / "turnout_model.joblib"

MEAL_ENCODING = {
    "breakfast": 0,
    "lunch": 1,
    "snacks": 2,
    "dinner": 3,
}


def build_sentiment_dataset() -> tuple[list[str], list[str]]:
    positive_samples = [
        "paneer butter masala was delicious and fresh",
        "ekdum mast khana tha aaj lunch mein",
        "roti garam aur soft mili very nice",
        "dal tadka and jeera rice tasted awesome",
        "sabzi badhiya thi quantity bhi acchi thi",
        "masala dosa crispy aur sambar swadisht tha",
        "clean dining hall and great taste today",
        "filter coffee kadak thi loved the snacks",
        "chole bhature super tasty and hygienic",
        "raita aur biryani dono lajawab the",
        "aaj ka dinner sahi tha bilkul ghar jaisa",
        "good portion size and warm chapatis",
        "poha fresh tha chai bhi acchi bani",
        "gulab jamun mast tha dessert was amazing",
        "hygiene maintained well and tasty rajma",
        "khana bekar nahi tha actually kaafi accha tha",
    ]
    negative_samples = [
        "sabzi bilkul thandi aur bekar thi",
        "dal mein namak bahut zyada tha worst taste",
        "food was stale and plates were dirty",
        "roti kacchi reh gayi aur paneer bilkul accha nahi tha",
        "chai thandi aur bakwas thi aaj morning",
        "unhygienic counter and bad smell near sink",
        "quantity bahut kam thi students bhookhe reh gaye",
        "rice overcooked and oily gravy",
        "aaj ka lunch bilkul kharab tha not good",
        "samosa soggy tha aur chutney khatti",
        "cold food and poor hygiene in mess hall",
        "taste bilkul bekar hai na masala na swad",
        "dal pani jaisi thi no taste at all",
        "paneer rubber jaisa tha not fresh",
        "plates ganda tha aur spoon bhi clean nahi",
        "portion size very less and food cold",
        "waste of waste",
        "total waste of food and money",
        "complete waste of time",
        "pathetic food quality and horrible taste",
        "disgusting meal completely inedible",
        "terrible dinner tasted like garbage",
        "ekdum ghatiya aur wahiyat khana tha",
        "bilkul kachra banaya hai aaj",
        "tasteless curry and awful chapati",
        "worst meal ever total waste",
    ]
    neutral_samples = [
        "khana theek tha average lunch today",
        "food was okay nothing special",
        "dal rice normal tha as usual",
        "breakfast was decent could be warmer",
        "taste average hai par quantity theek thi",
        "sambar okayish tha dosa thoda soft",
        "regular mess food neither great nor bad",
        "snacks were fine tea was average",
        "dinner standard tha alright overall",
        "roti okay thi sabzi normal",
        "mediocre lunch nothing to complain much",
        "chalega type khana tha aaj",
    ]

    texts = positive_samples + negative_samples + neutral_samples
    labels = (
        ["positive"] * len(positive_samples)
        + ["negative"] * len(negative_samples)
        + ["neutral"] * len(neutral_samples)
    )
    return texts, labels


def train_sentiment_model(output_path: Path = SENTIMENT_MODEL_PATH) -> Path:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    texts, labels = build_sentiment_dataset()

    pipeline = Pipeline(
        [
            (
                "tfidf",
                TfidfVectorizer(
                    preprocessor=normalize_hinglish_text,
                    ngram_range=(1, 2),
                    min_df=1,
                    sublinear_tf=True,
                ),
            ),
            ("clf", LogisticRegression(max_iter=1000, C=2.0, random_state=42)),
        ]
    )
    pipeline.fit(texts, labels)
    joblib.dump(pipeline, output_path)
    return output_path


def train_turnout_model(output_path: Path = TURNOUT_MODEL_PATH) -> Path:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(42)

    base_by_meal = {0: 240.0, 1: 375.0, 2: 200.0, 3: 335.0}
    X_rows: list[list[float]] = []
    y_rows: list[float] = []

    for mess_id in (1, 2, 3):
        mess_scale = {1: 1.0, 2: 0.85, 3: 0.72}[mess_id]
        for meal_idx in (0, 1, 2, 3):
            for dow in range(7):
                is_weekend = 1.0 if dow in (5, 6) else 0.0
                weekend_mult = 0.82 if is_weekend else 1.0
                for _ in range(12):
                    base = base_by_meal[meal_idx] * mess_scale * weekend_mult
                    rolling_3 = base + rng.normal(0, 10)
                    rolling_7 = base + rng.normal(0, 8)
                    last_actual = base + rng.normal(0, 12)
                    target = (
                        0.45 * rolling_3
                        + 0.35 * rolling_7
                        + 0.20 * last_actual
                        + (10.0 if dow == 2 and meal_idx == 1 else 0.0)
                        + (-8.0 if is_weekend else 4.0)
                        + rng.normal(0, 5)
                    )
                    X_rows.append(
                        [
                            float(mess_id),
                            float(meal_idx),
                            float(dow),
                            is_weekend,
                            rolling_3,
                            rolling_7,
                            last_actual,
                        ]
                    )
                    y_rows.append(max(20.0, target))

    model = RandomForestRegressor(n_estimators=80, max_depth=10, random_state=42)
    model.fit(np.array(X_rows), np.array(y_rows))
    joblib.dump(model, output_path)
    return output_path


def main() -> None:
    s_path = train_sentiment_model()
    t_path = train_turnout_model()
    print(f"Trained sentiment model -> {s_path}")
    print(f"Trained turnout model   -> {t_path}")


if __name__ == "__main__":
    main()
