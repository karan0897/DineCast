from pathlib import Path
from fastapi.testclient import TestClient

from app.main import app
from app.preprocessing import normalize_hinglish_text
from app.sentiment_service import SentimentAnalyzer
from app.turnout_service import TurnoutPredictor
from app.train import train_sentiment_model, train_turnout_model


def test_hinglish_preprocessor_negation_and_elongation():
    out = normalize_hinglish_text("Paneer goooood tha par chai accha nahi thi!!!")
    assert "good" in out
    assert "neg_thi" in out or "accha" in out

    neg_out = normalize_hinglish_text("Khana nahi accha tha")
    assert "neg_accha" in neg_out


def test_health_endpoint():
    client = TestClient(app)
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["service"] == "dinecast-ml"


def test_sentiment_fallback_when_model_missing(tmp_path: Path):
    missing = tmp_path / "does_not_exist.joblib"
    analyzer = SentimentAnalyzer(model_path=missing)
    assert analyzer.model_loaded is False

    pos = analyzer.predict("Paneer ekdum mast aur fresh tha", rating=5)
    assert pos["label"] == "positive"
    assert pos["method"] == "fallback_rule"

    neg = analyzer.predict("Sabzi bilkul thandi aur bekar thi", rating=1)
    assert neg["label"] == "negative"


def test_sentiment_trained_model(tmp_path: Path):
    model_file = tmp_path / "sentiment.joblib"
    train_sentiment_model(model_file)
    analyzer = SentimentAnalyzer(model_path=model_file)
    assert analyzer.model_loaded is True

    pos = analyzer.predict("Dal tadka and jeera rice tasted awesome", rating=5)
    assert pos["label"] == "positive"
    assert 0.0 <= float(pos["confidence"]) <= 1.0

    neg = analyzer.predict("Roti kacchi thi aur dal mein namak bahut zyada tha", rating=1)
    assert neg["label"] == "negative"

    waste_neg = analyzer.predict("waste of waste", rating=4)
    assert waste_neg["label"] == "negative"


def test_turnout_short_history_fallback_and_ml_model(tmp_path: Path):
    model_file = tmp_path / "turnout.joblib"
    train_turnout_model(model_file)
    predictor = TurnoutPredictor(model_path=model_file)
    assert predictor.model_loaded is True

    short = predictor.predict(
        mess_id=1,
        meal_type="lunch",
        target_date="2026-12-16",
        history=[
            {"log_date": "2026-12-14", "meal_type": "lunch", "actual_count": 300},
            {"log_date": "2026-12-15", "meal_type": "lunch", "actual_count": 320},
        ],
    )
    assert short["method"] == "fallback_average"
    assert short["predicted_count"] == 310

    rich = predictor.predict(
        mess_id=1,
        meal_type="lunch",
        target_date="2026-12-16",
        history=[
            {"log_date": "2026-12-10", "meal_type": "lunch", "actual_count": 365},
            {"log_date": "2026-12-11", "meal_type": "lunch", "actual_count": 370},
            {"log_date": "2026-12-12", "meal_type": "lunch", "actual_count": 380},
            {"log_date": "2026-12-13", "meal_type": "lunch", "actual_count": 375},
            {"log_date": "2026-12-14", "meal_type": "lunch", "actual_count": 360},
            {"log_date": "2026-12-15", "meal_type": "lunch", "actual_count": 385},
        ],
    )
    assert rich["method"] == "ml_model"
    assert 280 <= int(rich["predicted_count"]) <= 450
