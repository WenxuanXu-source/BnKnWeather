import argparse
from collections import defaultdict
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import re
import statistics
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "site" / "data" / "calibration.json"
USER_AGENT = "WenxuanXuWeather-Calibration/1.0 (+https://weather.wenxuanxu.uk)"
PREVIOUS_RUNS = "https://previous-runs-api.open-meteo.com/v1/forecast"
ARCHIVE = "https://archive-api.open-meteo.com/v1/archive"

CITIES = [
    ("London", 51.5072, -0.1276, "Europe/London"),
    ("New York", 40.7128, -74.0060, "America/New_York"),
    ("Tokyo", 35.6762, 139.6503, "Asia/Tokyo"),
    ("Beijing", 39.9042, 116.4074, "Asia/Shanghai"),
    ("Sydney", -33.8688, 151.2093, "Australia/Sydney"),
    ("Paris", 48.8566, 2.3522, "Europe/Paris"),
    ("Toronto", 43.6532, -79.3832, "America/Toronto"),
    ("Singapore", 1.3521, 103.8198, "Asia/Singapore"),
    ("Oslo", 59.9139, 10.7522, "Europe/Oslo"),
    ("Amsterdam", 52.3676, 4.9041, "Europe/Amsterdam"),
    ("Copenhagen", 55.6761, 12.5683, "Europe/Copenhagen"),
    ("Vienna", 48.2082, 16.3738, "Europe/Vienna"),
    ("Hong Kong", 22.3193, 114.1694, "Asia/Hong_Kong"),
]


def request_json(url, params):
    target = f"{url}?{urlencode(params)}"
    last_error = None
    for attempt in range(3):
        try:
            request = Request(target, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
            with urlopen(request, timeout=90) as response:
                return json.load(response)
        except (HTTPError, URLError, TimeoutError, json.JSONDecodeError) as error:
            last_error = error
            if attempt < 2:
                time.sleep(1.5 * (attempt + 1))
    raise last_error


def model_ids():
    source = (ROOT / "site" / "src" / "providers.js").read_text(encoding="utf-8")
    return re.findall(r"model\('([^']+)'", source)


def category(code):
    if code is None:
        return None
    if code <= 1:
        return "clear"
    if code == 2:
        return "partly"
    if code in (3, 45, 48):
        return "cloudy"
    if 51 <= code <= 67 or 80 <= code <= 82:
        return "rain"
    if 71 <= code <= 77 or 85 <= code <= 86:
        return "snow"
    if code >= 95:
        return "storm"
    return "cloudy"


def aggregate(values, times):
    groups = defaultdict(list)
    for timestamp, value in zip(times, values):
        if value is not None:
            groups[timestamp[:10]].append(value)
    days = {}
    for date, points in groups.items():
        if len(points) >= 18:
            days[date] = {
                "high": max(points),
                "low": min(points),
                "precipitation": sum(point for point in points if point >= 0),
            }
    return days


def verify_city(city, models, days):
    name, latitude, longitude, timezone_name = city
    end = datetime.now(timezone.utc).date() - timedelta(days=2)
    start = end - timedelta(days=days - 1)
    hourly_variables = []
    for lead in range(1, 8):
        for variable in ("temperature_2m", "precipitation", "weather_code"):
            hourly_variables.append(f"{variable}_previous_day{lead}")
    forecast = request_json(PREVIOUS_RUNS, {
        "latitude": latitude,
        "longitude": longitude,
        "hourly": ",".join(hourly_variables),
        "models": ",".join(models),
        "past_days": days + 1,
        "forecast_days": 1,
        "timezone": timezone_name,
    })
    actual = request_json(ARCHIVE, {
        "latitude": latitude,
        "longitude": longitude,
        "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum",
        "start_date": start.isoformat(),
        "end_date": end.isoformat(),
        "timezone": timezone_name,
    })
    actual_daily = actual.get("daily", {})
    actual_by_date = {
        date: {
            "high": actual_daily["temperature_2m_max"][index],
            "low": actual_daily["temperature_2m_min"][index],
            "precipitation": actual_daily["precipitation_sum"][index],
            "category": category(actual_daily["weather_code"][index]),
        }
        for index, date in enumerate(actual_daily.get("time", []))
    }
    times = forecast.get("hourly", {}).get("time", [])
    output = defaultdict(list)
    for model in models:
        for lead in range(1, 8):
            temperatures = aggregate(forecast["hourly"].get(f"temperature_2m_previous_day{lead}_{model}", []), times)
            precipitation = aggregate(forecast["hourly"].get(f"precipitation_previous_day{lead}_{model}", []), times)
            codes = aggregate(forecast["hourly"].get(f"weather_code_previous_day{lead}_{model}", []), times)
            for date, temperature in temperatures.items():
                observed = actual_by_date.get(date)
                if observed is None or date not in precipitation:
                    continue
                forecast_wet = precipitation[date]["precipitation"] >= 0.1
                observed_wet = (observed["precipitation"] or 0) >= 0.1
                predicted_category = max(codes.get(date, {}).get("high", 3), key=lambda code: 1 if category(code) in ("storm", "snow", "rain") else 0)
                output[model].append({
                    "lead": lead,
                    "date": date,
                    "temperature_error": (abs(temperature["high"] - observed["high"]) + abs(temperature["low"] - observed["low"])) / 2,
                    "wet_brier": (float(forecast_wet) - float(observed_wet)) ** 2,
                    "condition_correct": float(category(predicted_category) == observed["category"]),
                })
    return output


def build_calibration(results, models, days):
    medians = {}
    for lead in range(1, 8):
        errors = [row["temperature_error"] for model in models for row in results.get(model, []) if row["lead"] == lead]
        medians[lead] = statistics.median(errors) if errors else 4.0
    reliabilities = {}
    horizon = {}
    details = {}
    total_samples = 0
    for model in models:
        rows = results.get(model, [])
        if not rows:
            continue
        total_samples += len(rows)
        scores = []
        model_horizon = []
        model_details = []
        for lead in range(1, 8):
            lead_rows = [row for row in rows if row["lead"] == lead]
            if not lead_rows:
                model_horizon.append(None)
                continue
            mae = statistics.mean(row["temperature_error"] for row in lead_rows)
            brier = statistics.mean(row["wet_brier"] for row in lead_rows)
            accuracy = statistics.mean(row["condition_correct"] for row in lead_rows)
            temperature_skill = max(0.5, min(1.2, 1 - mae / max(0.5, medians[lead])))
            precipitation_skill = max(0.4, min(1.2, 1 - brier / 0.25))
            condition_skill = max(0.5, min(1.2, accuracy / 0.5))
            score = 0.55 * temperature_skill + 0.3 * precipitation_skill + 0.15 * condition_skill
            shrink = len(lead_rows) / (len(lead_rows) + 200)
            reliability = max(0.65, min(1.25, 1 + shrink * (score - 1)))
            scores.append(score)
            model_horizon.append(round(reliability, 4))
            model_details.append({"leadDays": lead, "samples": len(lead_rows), "temperatureMae": round(mae, 3), "wetBrierScore": round(brier, 4), "conditionAccuracy": round(accuracy, 4), "reliability": round(reliability, 4)})
        reliabilities[model] = round(statistics.mean(model_horizon[value] for value in model_horizon if value is not None), 4)
        horizon[model] = model_horizon
        details[model] = model_details
    return {
        "version": 2,
        "generatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "method": "previous-runs-vs-archive",
        "verified": total_samples >= 100,
        "sampleCount": total_samples,
        "description": "Measured 1–7 day skill across representative cities, compared with Open-Meteo reanalysis. Reliability is shrunk toward 1 and is not an accuracy percentage. Days 8–16 retain prior weights.",
        "cities": [city[0] for city in CITIES],
        "windowDays": days,
        "sources": [PREVIOUS_RUNS, ARCHIVE],
        "reliabilities": reliabilities,
        "horizonReliabilities": horizon,
        "details": details,
    }


def main():
    parser = argparse.ArgumentParser(description="Calibrate consensus weights against archived weather.")
    parser.add_argument("--days", type=int, default=14, choices=range(7, 32))
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    models = model_ids()
    if not models:
        raise SystemExit("No Open-Meteo models found in the provider registry.")
    results = defaultdict(list)
    completed = 0
    for city in CITIES:
        try:
            city_results = verify_city(city, models, args.days)
        except Exception as error:
            print(f"Skipping {city[0]}: {error}", flush=True)
            continue
        for model, rows in city_results.items():
            results[model].extend(rows)
        completed += 1
        print(f"Verified {city[0]} ({completed}/{len(CITIES)})", flush=True)
    if completed < 3:
        raise SystemExit("Fewer than three cities could be verified; existing weights were not changed.")
    calibration = build_calibration(results, models, args.days)
    if calibration["sampleCount"] < 100:
        raise SystemExit("Too few matched forecast days; existing weights were not changed.")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(calibration, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {args.output} with {calibration['sampleCount']} verified forecast days.")


if __name__ == "__main__":
    main()
