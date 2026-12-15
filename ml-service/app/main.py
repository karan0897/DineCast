from typing import Literal
from fastapi import FastAPI
from pydantic import BaseModel, Field

from app.sentiment_service import SentimentAnalyzer
from app.turnout_service import TurnoutPredictor

app = FastAPI(
    title="DineCast ML Microservice",
    version="1.0.0",
    description="Hinglish/English sentiment analysis and campus meal turnout forecasting.",
)

sentiment_analyzer = SentimentAnalyzer()
turnout_predictor = TurnoutPredictor()


class SentimentRequest(BaseModel):
    text: str = Field(default="", max_length=2000)
    rating: int | None = Field(default=None, ge=1, le=5)


class SentimentResponse(BaseModel):
    label: Literal["positive", "neutral", "negative"]
    confidence: float = Field(ge=0.0, le=1.0)


class AttendanceHistoryItem(BaseModel):
    log_date: str
    meal_type: Literal["breakfast", "lunch", "snacks", "dinner"]
    actual_count: int = Field(ge=0)


class TurnoutRequest(BaseModel):
    mess_id: int = Field(ge=1)
    meal_type: Literal["breakfast", "lunch", "snacks", "dinner"]
    target_date: str
    history: list[AttendanceHistoryItem] = Field(default_factory=list)


class TurnoutResponse(BaseModel):
    predicted_count: int = Field(ge=0)
    method: Literal["ml_model", "fallback_average"]


@app.get("/health")
def health() -> dict[str, object]:
    return {
        "status": "ok",
        "service": "dinecast-ml",
        "models": {
            "sentiment_loaded": sentiment_analyzer.model_loaded,
            "turnout_loaded": turnout_predictor.model_loaded,
        },
    }


@app.post("/predict/sentiment", response_model=SentimentResponse)
def predict_sentiment(payload: SentimentRequest) -> SentimentResponse:
    result = sentiment_analyzer.predict(payload.text, payload.rating)
    return SentimentResponse(
        label=str(result["label"]),  # type: ignore[arg-type]
        confidence=float(result["confidence"]),  # type: ignore[arg-type]
    )


@app.post("/predict/turnout", response_model=TurnoutResponse)
def predict_turnout(payload: TurnoutRequest) -> TurnoutResponse:
    result = turnout_predictor.predict(
        mess_id=payload.mess_id,
        meal_type=payload.meal_type,
        target_date=payload.target_date,
        history=[item.model_dump() for item in payload.history],
    )
    return TurnoutResponse(
        predicted_count=int(result["predicted_count"]),  # type: ignore[arg-type]
        method=str(result["method"]),  # type: ignore[arg-type]
    )
