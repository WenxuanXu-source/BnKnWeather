package uk.wenxuanxu.weather;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;

/**
 * Standalone consensus loader for the home-screen widget.
 *
 * <p>The app normally pushes a snapshot through the {@code WeatherNative.onWidgetData} bridge, which
 * already uses the site's real weighted-median logic. This loader exists so the widget can also
 * refresh on its own (30-minute system tick, manual refresh tap, first placement) without opening
 * the app. It requests the same twelve global models from Open-Meteo and reduces them with the same
 * idea: family-weighted median for temperature, weighted votes for the weather code.
 */
final class WidgetDataLoader {

    private static final String ENDPOINT = "https://api.open-meteo.com/v1/forecast";

    /** id, family, prior skill — mirrors site/src/providers.js OPEN_METEO_MODELS. */
    private static final Object[][] MODELS = {
        {"ecmwf_ifs025", "ecmwf", 0.99d},
        {"icon_seamless", "icon", 0.98d},
        {"gfs_seamless", "gfs", 0.96d},
        {"ukmo_seamless", "ukmo", 0.97d},
        {"meteofrance_seamless", "meteofrance", 0.97d},
        {"gem_seamless", "gem", 0.96d},
        {"jma_seamless", "jma", 0.95d},
        {"cma_grapes_global", "cma", 0.93d},
        {"metno_seamless", "metno", 0.94d},
        {"knmi_seamless", "knmi", 0.94d},
        {"dmi_seamless", "dmi", 0.93d},
        {"geosphere_seamless", "geosphere", 0.92d}
    };

    private WidgetDataLoader() {
    }

    static JSONObject fetch(double latitude, double longitude, String name, String region, String country,
                            String countryCode, String timeZone, String unit, boolean dark, String lang, int days)
            throws IOException, JSONException {
        StringBuilder models = new StringBuilder();
        for (Object[] model : MODELS) {
            if (models.length() > 0) models.append(',');
            models.append(model[0]);
        }
        String url = ENDPOINT
            + "?latitude=" + String.format(Locale.US, "%.4f", latitude)
            + "&longitude=" + String.format(Locale.US, "%.4f", longitude)
            + "&current=temperature_2m,apparent_temperature,weather_code,relative_humidity_2m,wind_speed_10m"
            + "&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max,precipitation_sum"
            + "&models=" + models
            + "&timezone=auto"
            + "&forecast_days=" + Math.max(1, Math.min(7, days));

        JSONObject root = get(url);
        JSONObject daily = root.optJSONObject("daily");
        JSONObject current = root.optJSONObject("current");
        if (daily == null) throw new IOException("Open-Meteo returned no daily block");

        JSONArray times = firstArray(daily, "time");
        int count = Math.min(times != null ? times.length() : 0, days);
        if (count == 0) throw new IOException("Open-Meteo returned no forecast days");
        String resolvedZone = root.optString("timezone", timeZone == null || timeZone.isEmpty() ? "UTC" : timeZone);

        boolean fahrenheit = "F".equalsIgnoreCase(unit);
        String lc = lang == null ? "en" : lang.toLowerCase(Locale.US);
        boolean tw = "tw".equals(lc);
        boolean zh = tw || "zh".equals(lc);
        JSONArray outDays = new JSONArray();
        double day0HighMin = Double.NaN;
        double day0HighMax = Double.NaN;
        double day0High = Double.NaN;
        double day0Low = Double.NaN;
        double day0Rain = 0;
        int day0Code = 3;
        List<String> day0Families = new ArrayList<>();

        for (int d = 0; d < count; d++) {
            List<double[]> highs = new ArrayList<>();
            List<double[]> lows = new ArrayList<>();
            Map<Integer, Double> codeVotes = new HashMap<>();
            double rainMax = 0;
            boolean rainSeen = false;
            List<String> families = new ArrayList<>();

            for (Object[] model : MODELS) {
                String id = (String) model[0];
                String family = (String) model[1];
                double prior = (Double) model[2];
                double weight = Math.pow(prior, 6) * Math.pow(0.985, d);

                Double hi = numberAt(daily, "temperature_2m_max_" + id, d);
                Double lo = numberAt(daily, "temperature_2m_min_" + id, d);
                Double code = numberAt(daily, "weather_code_" + id, d);
                Double rain = numberAt(daily, "precipitation_probability_max_" + id, d);

                if (hi != null) {
                    highs.add(new double[]{hi, weight});
                    if (!families.contains(family)) families.add(family);
                }
                if (lo != null) lows.add(new double[]{lo, weight});
                if (code != null) {
                    int key = (int) Math.round(code);
                    Double prev = codeVotes.get(key);
                    codeVotes.put(key, (prev == null ? 0 : prev) + weight);
                }
                if (rain != null) {
                    rainSeen = true;
                    rainMax = Math.max(rainMax, rain);
                }
            }

            if (highs.isEmpty()) continue;
            double high = weightedMedian(highs);
            double low = lows.isEmpty() ? high - 4 : weightedMedian(lows);
            int code = topCode(codeVotes);
            double rainChance = rainSeen ? rainMax : 0;

            if (d == 0) {
                day0High = high;
                day0Low = low;
                day0Code = code;
                day0Rain = rainChance;
                day0Families = families;
                for (double[] pair : highs) {
                    if (Double.isNaN(day0HighMin) || pair[0] < day0HighMin) day0HighMin = pair[0];
                    if (Double.isNaN(day0HighMax) || pair[0] > day0HighMax) day0HighMax = pair[0];
                }
            }

            JSONObject day = new JSONObject();
            day.put("label", dayLabel(times.optString(d), d, resolvedZone, lc));
            day.put("hi", Math.round(toDisplay(high, fahrenheit)));
            day.put("lo", Math.round(toDisplay(low, fahrenheit)));
            day.put("code", code);
            day.put("rain", Math.round(rainChance));
            outDays.put(day);
        }

        if (outDays.length() == 0) throw new IOException("No model returned usable temperatures");

        Double currentTemp = current != null ? optNumber(current, "temperature_2m") : null;
        Double feels = current != null ? optNumber(current, "apparent_temperature") : null;
        Integer currentCode = current != null && current.opt("weather_code") instanceof Number
            ? (int) Math.round(current.optDouble("weather_code")) : null;

        JSONObject snapshot = new JSONObject();
        snapshot.put("v", 1);
        snapshot.put("name", name == null || name.isEmpty() ? "Weather" : name);
        snapshot.put("region", region == null ? "" : region);
        snapshot.put("country", country == null ? "" : country);
        snapshot.put("countryCode", countryCode == null ? "" : countryCode);
        snapshot.put("latitude", latitude);
        snapshot.put("longitude", longitude);
        snapshot.put("timeZone", resolvedZone);
        snapshot.put("unit", fahrenheit ? "F" : "C");
        snapshot.put("dark", dark);
        snapshot.put("lang", tw ? "tw" : zh ? "zh" : "en");
        snapshot.put("updatedAt", formatNow(resolvedZone));
        snapshot.put("temp", currentTemp != null ? Math.round(toDisplay(currentTemp, fahrenheit)) : JSONObject.NULL);
        snapshot.put("feels", feels != null ? Math.round(toDisplay(feels, fahrenheit))
            : (currentTemp != null ? Math.round(toDisplay(currentTemp, fahrenheit)) : JSONObject.NULL));
        snapshot.put("code", currentCode != null ? currentCode : day0Code);
        int condCode = currentCode != null ? currentCode : day0Code;
        snapshot.put("cond", tw ? describeTw(condCode) : zh ? describeZh(condCode) : describe(condCode));
        snapshot.put("hi", Math.round(toDisplay(day0High, fahrenheit)));
        snapshot.put("lo", Math.round(toDisplay(day0Low, fahrenheit)));
        snapshot.put("hMin", Double.isNaN(day0HighMin) ? JSONObject.NULL : Math.round(toDisplay(day0HighMin, fahrenheit)));
        snapshot.put("hMax", Double.isNaN(day0HighMax) ? JSONObject.NULL : Math.round(toDisplay(day0HighMax, fahrenheit)));
        snapshot.put("rain", Math.round(day0Rain));
        int modelCount = 0;
        for (Object[] model : MODELS) {
            if (numberAt(daily, "temperature_2m_max_" + model[0], 0) != null) modelCount++;
        }
        snapshot.put("agree", agreementLabel(day0Families.size(), modelCount, lc));
        snapshot.put("sources", modelCount);
        snapshot.put("families", day0Families.size());
        snapshot.put("days", outDays);
        return snapshot;
    }

    /** Same wording the site uses (core.js agreementLabel), derived from model-family coverage. */
    private static String agreementLabel(int families, int sources, String lang) {
        boolean tw = "tw".equals(lang);
        boolean zh = tw || "zh".equals(lang);
        if (sources == 0) return tw ? "一致性低" : zh ? "一致性低" : "Low agreement";
        if (families >= 6) return tw ? "高度一致" : zh ? "高度一致" : "Strong agreement";
        if (families >= 4) return tw ? "較為一致" : zh ? "较为一致" : "Good agreement";
        if (families >= 2) return tw ? "信號分歧" : zh ? "信号分歧" : "Mixed signals";
        return tw ? "一致性低" : zh ? "一致性低" : "Low agreement";
    }

    private static JSONObject get(String url) throws IOException, JSONException {
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        connection.setRequestMethod("GET");
        connection.setConnectTimeout(12000);
        connection.setReadTimeout(20000);
        connection.setRequestProperty("Accept", "application/json");
        connection.setRequestProperty("User-Agent", "WenxuanXuWeatherWidget/1.1");
        int status = connection.getResponseCode();
        InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
        String body = read(stream);
        connection.disconnect();
        if (status >= 400) throw new IOException("Open-Meteo responded " + status);
        return new JSONObject(body);
    }

    private static String read(InputStream stream) throws IOException {
        if (stream == null) return "";
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int n;
        while ((n = stream.read(buffer)) > 0) out.write(buffer, 0, n);
        stream.close();
        return new String(out.toByteArray(), "UTF-8");
    }

    private static JSONArray firstArray(JSONObject daily, String prefix) {
        JSONArray plain = daily.optJSONArray(prefix);
        if (plain != null) return plain;
        java.util.Iterator<String> keys = daily.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            if (key.startsWith(prefix)) {
                JSONArray arr = daily.optJSONArray(key);
                if (arr != null) return arr;
            }
        }
        return null;
    }

    private static Double numberAt(JSONObject daily, String key, int index) {
        JSONArray arr = daily.optJSONArray(key);
        if (arr == null || index >= arr.length()) return null;
        Object value = arr.opt(index);
        return value instanceof Number ? ((Number) value).doubleValue() : null;
    }

    private static Double optNumber(JSONObject obj, String key) {
        Object value = obj.opt(key);
        return value instanceof Number ? ((Number) value).doubleValue() : null;
    }

    private static double weightedMedian(List<double[]> pairs) {
        List<double[]> sorted = new ArrayList<>(pairs);
        sorted.sort((a, b) -> Double.compare(a[0], b[0]));
        double total = 0;
        for (double[] pair : sorted) total += pair[1];
        double half = total / 2;
        double cumulative = 0;
        for (double[] pair : sorted) {
            cumulative += pair[1];
            if (cumulative >= half) return pair[0];
        }
        return sorted.get(sorted.size() - 1)[0];
    }

    private static int topCode(Map<Integer, Double> votes) {
        int best = 3;
        double bestWeight = -1;
        for (Map.Entry<Integer, Double> entry : votes.entrySet()) {
            if (entry.getValue() > bestWeight) {
                bestWeight = entry.getValue();
                best = entry.getKey();
            }
        }
        return best;
    }

    private static double toDisplay(double celsius, boolean fahrenheit) {
        return fahrenheit ? celsius * 9 / 5 + 32 : celsius;
    }

    private static final String[] WEEKDAYS_ZH = {"周日", "周一", "周二", "周三", "周四", "周五", "周六"};
    private static final String[] WEEKDAYS_TW = {"週日", "週一", "週二", "週三", "週四", "週五", "週六"};

    private static String dayLabel(String isoDate, int index, String zone, String lang) {
        boolean tw = "tw".equals(lang);
        boolean zh = tw || "zh".equals(lang);
        if (index == 0) return tw ? "今日" : zh ? "今日" : "Today";
        if (isoDate == null || isoDate.length() < 10) return (zh ? "第" : "Day ") + (index + 1) + (zh ? "天" : "");
        try {
            SimpleDateFormat parse = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            parse.setTimeZone(TimeZone.getTimeZone("UTC"));
            Date date = parse.parse(isoDate.substring(0, 10));
            if (zh) {
                java.util.Calendar calendar = java.util.Calendar.getInstance(TimeZone.getTimeZone("UTC"));
                calendar.setTime(date);
                return (tw ? WEEKDAYS_TW : WEEKDAYS_ZH)[calendar.get(java.util.Calendar.DAY_OF_WEEK) - 1];
            }
            SimpleDateFormat out = new SimpleDateFormat("EEE", Locale.US);
            out.setTimeZone(TimeZone.getTimeZone(zone));
            return out.format(date);
        } catch (Exception e) {
            return (zh ? "第" : "Day ") + (index + 1) + (zh ? "天" : "");
        }
    }

    private static String formatNow(String zone) {
        SimpleDateFormat format = new SimpleDateFormat("HH:mm", Locale.US);
        format.setTimeZone(TimeZone.getTimeZone(zone == null || zone.isEmpty() ? "UTC" : zone));
        return format.format(new Date());
    }

    static String describe(int code) {
        if (code == 0) return "Clear sky";
        if (code == 1) return "Mainly clear";
        if (code == 2) return "Partly cloudy";
        if (code == 3) return "Overcast";
        if (code == 45 || code == 48) return "Fog";
        if (code >= 51 && code <= 57) return "Drizzle";
        if (code >= 61 && code <= 65) return "Rain";
        if (code == 66 || code == 67) return "Freezing rain";
        if (code >= 71 && code <= 77) return "Snow";
        if (code >= 80 && code <= 82) return "Rain showers";
        if (code == 85 || code == 86) return "Snow showers";
        if (code >= 95) return "Thunderstorm";
        return "Cloudy";
    }

    /** Simplified-Chinese condition wording, mirroring describe(). */
    static String describeZh(int code) {
        if (code == 0) return "晴";
        if (code == 1) return "大致晴";
        if (code == 2) return "局部多云";
        if (code == 3) return "阴";
        if (code == 45 || code == 48) return "雾";
        if (code >= 51 && code <= 57) return "毛毛雨";
        if (code >= 61 && code <= 65) return "雨";
        if (code == 66 || code == 67) return "冻雨";
        if (code >= 71 && code <= 77) return "雪";
        if (code >= 80 && code <= 82) return "阵雨";
        if (code == 85 || code == 86) return "阵雪";
        if (code >= 95) return "雷暴";
        return "多云";
    }

    /** Traditional-Chinese condition wording, mirroring describe(). */
    static String describeTw(int code) {
        if (code == 0) return "晴";
        if (code == 1) return "大致晴";
        if (code == 2) return "局部多雲";
        if (code == 3) return "陰";
        if (code == 45 || code == 48) return "霧";
        if (code >= 51 && code <= 57) return "毛毛雨";
        if (code >= 61 && code <= 65) return "雨";
        if (code == 66 || code == 67) return "凍雨";
        if (code >= 71 && code <= 77) return "雪";
        if (code >= 80 && code <= 82) return "陣雨";
        if (code == 85 || code == 86) return "陣雪";
        if (code >= 95) return "雷暴";
        return "多雲";
    }

    static int iconFor(int code) {
        if (code == 0 || code == 1) return R.drawable.w_sunny;
        if (code == 2) return R.drawable.w_partly;
        if (code == 3) return R.drawable.w_cloudy;
        if (code == 45 || code == 48) return R.drawable.w_fog;
        if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return R.drawable.w_rain;
        if ((code >= 71 && code <= 77) || code == 85 || code == 86) return R.drawable.w_snow;
        if (code >= 95) return R.drawable.w_storm;
        return R.drawable.w_cloudy;
    }
}
