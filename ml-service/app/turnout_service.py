from datetime import date
from pathlib import Path
import joblib
import numpy as np

from app.train import MEAL_ENCODING, TURNOUT_MODEL_PATH

DEFAULT_MEAL_BASELINE = {
    "breakfast": 220,
    "lunch": 340,
    "snacks": 180,
    "dinner": 310,
}


class TurnoutPredictor:
    def __init__(self, model_path: Path = TURNOUT_MODEL_PATH):
        self.model_path = model_path
        self._model = None
        self.reload()

    def reload(self) -> None:
        if self.model_path.exists():
            self._model = joblib.load(self.model_path)
        else:
            self._model = None

    @property
    def model_loaded(self) -> bool:
        return self._model is not None

    def predict(
        self,
        mess_id: int,
        meal_type: str,
        target_date: str,
        history: list[dict[str, object]],
    ) -> dict[str, object]:
        sorted_history = sorted(
            [h for h in history if h.get("actual_count") is not None],
            key=lambda item: str(item.get("log_date", "")),
        )
        counts = [float(h["actual_count"]) for h in sorted_history]  # type: ignore[arg-type]

        if not counts:
            baseline = DEFAULT_MEAL_BASELINE.get(meal_type, 250)
            return {
                "predicted_count": int(baseline),
                "method": "fallback_average",
            }

        historical_avg = float(np.mean(counts))

        # Fall back cleanly to historical average if history is short or model is missing
        if len(counts) < 3 or self._model is None:
            return {
                "predicted_count": max(0, int(round(historical_avg))),
                "method": "fallback_average",
            }

        try:
            parsed_date = date.fromisoformat(target_date[:10])
        except ValueError:
            parsed_date = date.today()

        dow = parsed_date.weekday()
        is_weekend = 1.0 if dow in (5, 6) else 0.0
        meal_idx = float(MEAL_ENCODING.get(meal_type, 1))
        rolling_3 = float(np.mean(counts[-3:]))
        rolling_7 = float(np.mean(counts[-7:]))
        last_actual = float(counts[-1])

        features = np.array(
            [
                [
                    float(mess_id),
                    meal_idx,
                    float(dow),
                    is_weekend,
                    rolling_3,
                    rolling_7,
                    last_actual,
                ]
            ]
        )
        raw_pred = float(self._model.predict(features)[0])

        # Guard against out-of-distribution mess scales by anchoring softly to local average
        if historical_avg > 0 and abs(raw_pred - historical_avg) > historical_avg * 0.45:
            blended = 0.65 * rolling_3 + 0.35 * historical_avg
            return {
                "predicted_count": max(0, int(round(blended))),
                "method": "ml_model",
            }

        return {
            "predicted_count": max(0, int(round(raw_pred))),
            "method": "ml_model",
        }
