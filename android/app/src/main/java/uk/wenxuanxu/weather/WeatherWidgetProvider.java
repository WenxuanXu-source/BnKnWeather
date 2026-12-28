package uk.wenxuanxu.weather;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.UnsupportedEncodingException;
import java.net.URLEncoder;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Home-screen weather widget.
 *
 * <p>Two layouts are used: a 4×2 wide view (current consensus on the left, next four days on the
 * right) and a 2×2 compact view, chosen from the launcher's reported widget width. Colours follow
 * the app's theme, so the widget looks identical to the in-app palette.
 *
 * <p>Data normally arrives from the app itself: the web layer pushes a snapshot through
 * {@code WeatherNative.onWidgetData(json)} whenever the location, unit or theme changes. When no
 * fresh snapshot exists (first placement, 30-minute system tick, manual refresh tap) the widget
 * fetches the same twelve global models from Open-Meteo on its own.
 */
public class WeatherWidgetProvider extends AppWidgetProvider {

    static final String PREFS_NAME = "weather_widget_prefs";
    static final String ACTION_REFRESH = "uk.wenxuanxu.weather.WIDGET_REFRESH";
    private static final String KEY_SNAPSHOT = "snapshot";
    private static final String KEY_UPDATED_MS = "updated_ms";
    private static final String KEY_LAT = "lat";
    private static final String KEY_LON = "lon";
    private static final String KEY_NAME = "name";
    private static final String KEY_REGION = "region";
    private static final String KEY_COUNTRY = "country";
    private static final String KEY_CC = "country_code";
    private static final String KEY_TZ = "time_zone";
    private static final String KEY_UNIT = "unit";
    private static final String KEY_DARK = "dark";
    private static final String KEY_LANG = "lang";
    private static final long STALE_MS = 25 * 60 * 1000L;

    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();

    // ---------------- public helpers used by MainActivity ----------------

    /** Stores a snapshot pushed from the web layer and repaints every placed widget. */
    public static void saveSnapshot(Context context, JSONObject snapshot) {
        SharedPreferences.Editor editor = prefs(context).edit();
        editor.putString(KEY_SNAPSHOT, snapshot.toString());
        editor.putLong(KEY_UPDATED_MS, System.currentTimeMillis());
        copyLocationFields(editor, snapshot);
        if (snapshot.has("unit")) editor.putString(KEY_UNIT, snapshot.optString("unit", "C"));
        if (snapshot.has("dark")) editor.putBoolean(KEY_DARK, snapshot.optBoolean("dark", true));
        editor.apply();
        refreshAll(context, false);
    }

    /** Stores the location (and unit/theme) chosen in the app, before any forecast is available. */
    public static void saveLocation(Context context, JSONObject location) {
        SharedPreferences.Editor editor = prefs(context).edit();
        copyLocationFields(editor, location);
        if (location.has("unit")) editor.putString(KEY_UNIT, location.optString("unit", "C"));
        if (location.has("dark")) editor.putBoolean(KEY_DARK, location.optBoolean("dark", true));
        editor.apply();
        refreshAll(context, false);
    }

    static void refreshAll(Context context, boolean forceFetch) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;
        int[] ids;
        try {
            ids = manager.getAppWidgetIds(new ComponentName(context, WeatherWidgetProvider.class));
        } catch (RuntimeException e) {
            return;
        }
        if (ids == null || ids.length == 0) return;
        for (int id : ids) applyTo(context, manager, id);
        if (forceFetch || needsFetch(context)) fetchAsync(context, ids);
    }

    private static void copyLocationFields(SharedPreferences.Editor editor, JSONObject source) {
        if (source.has("latitude")) editor.putFloat(KEY_LAT, (float) source.optDouble("latitude"));
        if (source.has("longitude")) editor.putFloat(KEY_LON, (float) source.optDouble("longitude"));
        if (source.has("name")) editor.putString(KEY_NAME, source.optString("name", ""));
        if (source.has("region")) editor.putString(KEY_REGION, source.optString("region", ""));
        if (source.has("country")) editor.putString(KEY_COUNTRY, source.optString("country", ""));
        if (source.has("countryCode")) editor.putString(KEY_CC, source.optString("countryCode", ""));
        if (source.has("timeZone")) editor.putString(KEY_TZ, source.optString("timeZone", ""));
        if (source.has("lang")) editor.putString(KEY_LANG, source.optString("lang", "en"));
    }

    /** The app language last pushed by the web layer ("en", "zh" or "tw"); used for native poster toasts too. */
    public static String currentLang(Context context) {
        return prefs(context).getString(KEY_LANG, "en");
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private static boolean needsFetch(Context context) {
        SharedPreferences p = prefs(context);
        if (!p.contains(KEY_SNAPSHOT)) return true;
        return System.currentTimeMillis() - p.getLong(KEY_UPDATED_MS, 0) > STALE_MS;
    }

    // ---------------- AppWidgetProvider ----------------

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] widgetIds) {
        for (int id : widgetIds) applyTo(context, manager, id);
        if (needsFetch(context)) fetchAsync(context, widgetIds);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int widgetId, Bundle options) {
        applyTo(context, manager, widgetId);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent == null ? null : intent.getAction();
        if (ACTION_REFRESH.equals(action)) {
            int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, -1);
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            if (manager != null) {
                int[] ids = id >= 0
                    ? new int[]{id}
                    : safeIds(context, manager);
                for (int widgetId : ids) applyTo(context, manager, widgetId);
                fetchAsync(context, ids);
            }
            return;
        }
        super.onReceive(context, intent);
    }

    private int[] safeIds(Context context, AppWidgetManager manager) {
        try {
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, WeatherWidgetProvider.class));
            return ids != null ? ids : new int[0];
        } catch (RuntimeException e) {
            return new int[0];
        }
    }

    // ---------------- rendering ----------------

    private static void applyTo(Context context, AppWidgetManager manager, int widgetId) {
        SharedPreferences p = prefs(context);
        JSONObject snapshot = null;
        try {
            String raw = p.getString(KEY_SNAPSHOT, null);
            if (raw != null) snapshot = new JSONObject(raw);
        } catch (Exception ignored) {
            snapshot = null;
        }
        boolean dark = p.contains(KEY_DARK) ? p.getBoolean(KEY_DARK, true)
            : (snapshot != null ? snapshot.optBoolean("dark", true) : true);
        String lang = snapshot != null
            ? snapshot.optString("lang", p.getString(KEY_LANG, "en"))
            : p.getString(KEY_LANG, "en");
        boolean tw = "tw".equals(lang);
        boolean zh = tw || "zh".equals(lang);
        boolean compact = isCompact(context, manager, widgetId);
        RemoteViews views = new RemoteViews(context.getPackageName(),
            compact ? R.layout.widget_weather_small : R.layout.widget_weather);

        Palette palette = dark ? Palette.dark() : Palette.light();
        views.setInt(R.id.widget_root, "setBackgroundResource",
            dark ? R.drawable.widget_bg_dark : R.drawable.widget_bg_light);
        applyPalette(views, palette, compact);

        String place = p.getString(KEY_NAME, "");
        if (snapshot != null && !snapshot.optString("name", "").isEmpty()) place = snapshot.optString("name");
        views.setTextViewText(R.id.widget_city, place == null || place.isEmpty() ? (tw ? "天氣" : zh ? "天气" : "Weather") : place);
        if (!compact) views.setTextViewText(R.id.widget_days_title, tw ? "未來 4 天" : zh ? "未来 4 天" : context.getString(R.string.widget_next_days));

        String subRegion = p.getString(KEY_REGION, "");
        String country = p.getString(KEY_COUNTRY, "");
        if (snapshot != null) {
            if (!snapshot.optString("region", "").isEmpty()) subRegion = snapshot.optString("region");
            if (!snapshot.optString("country", "").isEmpty()) country = snapshot.optString("country");
        }
        String regionLine = subRegion != null && !subRegion.isEmpty() ? subRegion
            : (country != null && !country.isEmpty() ? country : "");

        if (snapshot == null) {
            String hint = hasCoordinates(p)
                ? (tw ? "正在讀取各家模式…" : zh ? "正在读取各家模式…" : context.getString(R.string.widget_placeholder_cond))
                : (tw ? "打開 App 選擇地點" : zh ? "打开 App 选择地点" : context.getString(R.string.widget_no_location));
            views.setTextViewText(R.id.widget_temp, "--°");
            views.setTextViewText(R.id.widget_cond, hint);
            views.setTextViewText(R.id.widget_updated, tw ? "更新於 —" : zh ? "更新于 —" : context.getString(R.string.widget_placeholder_updated));
            views.setImageViewResource(R.id.widget_icon, R.drawable.w_cloudy);
            views.setInt(R.id.widget_icon, "setColorFilter", palette.icon);
            if (!compact) {
                views.setTextViewText(R.id.widget_region, regionLine.isEmpty() ? (tw ? "綜合預報" : zh ? "综合预报" : "Consensus forecast") : regionLine);
                views.setTextViewText(R.id.widget_sub, "");
                for (int i = 0; i < 4; i++) setDayRow(views, i, palette, null, "--", "--", "");
            } else {
                views.setTextViewText(R.id.widget_hilo, context.getString(R.string.widget_placeholder_hilo));
            }
            views.setOnClickPendingIntent(R.id.widget_root, openAppIntent(context, p, widgetId));
            if (!compact) views.setOnClickPendingIntent(R.id.widget_refresh, refreshIntent(context, widgetId));
            manager.updateAppWidget(widgetId, views);
            return;
        }

        String unit = snapshot.optString("unit", p.getString(KEY_UNIT, "C"));
        String degree = "C".equalsIgnoreCase(unit) ? "°C" : "°F";
        Object temp = snapshot.opt("temp");
        views.setTextViewText(R.id.widget_temp, temp instanceof Number
            ? String.format(Locale.US, "%d°", ((Number) temp).intValue()) : "--°");
        views.setTextViewText(R.id.widget_cond, snapshot.optString("cond", ""));
        int code = snapshot.optInt("code", 3);
        views.setImageViewResource(R.id.widget_icon, WidgetDataLoader.iconFor(code));
        views.setInt(R.id.widget_icon, "setColorFilter", palette.gold);

        String updated = snapshot.optString("updatedAt", "");
        String updatedLine = updated.isEmpty() ? degree
            : (tw ? "更新於 " : zh ? "更新于 " : "Updated ") + updated + " · " + degree;
        views.setTextViewText(R.id.widget_updated, updatedLine);

        Object feels = snapshot.opt("feels");
        Object hMin = snapshot.opt("hMin");
        Object hMax = snapshot.opt("hMax");
        StringBuilder sub = new StringBuilder();
        if (feels instanceof Number) sub.append(tw ? "體感 " : zh ? "体感 " : "Feels ").append(((Number) feels).intValue()).append("°");
        if (hMin instanceof Number && hMax instanceof Number) {
            if (sub.length() > 0) sub.append(" · ");
            sub.append(zh ? "各家 " : "Models ").append(((Number) hMin).intValue()).append("–").append(((Number) hMax).intValue()).append("°");
        }
        if (!compact) {
            views.setTextViewText(R.id.widget_region, regionLine.isEmpty() ? snapshot.optString("country", "") : regionLine);
            views.setTextViewText(R.id.widget_sub, sub.toString());
            JSONArray days = snapshot.optJSONArray("days");
            for (int i = 0; i < 4; i++) {
                JSONObject day = days != null && i < days.length() ? days.optJSONObject(i) : null;
                setDayRow(views, i, palette, day,
                    day != null ? day.optString("label", "--") : "--",
                    day != null ? String.format(Locale.US, "%d°", day.optInt("hi")) : "--",
                    day != null ? String.format(Locale.US, "%d%%", day.optInt("rain")) : "");
                if (day != null) {
                    int loId = dayLoId(i);
                    views.setTextViewText(loId, String.format(Locale.US, "%d°", day.optInt("lo")));
                    views.setTextColor(loId, palette.muted);
                    views.setInt(dayIconId(i), "setColorFilter", palette.icon);
                }
            }
            views.setTextColor(R.id.widget_day_hi_0, palette.gold);
        } else {
            views.setTextViewText(R.id.widget_hilo, String.format(Locale.US, "%d° / %d°",
                snapshot.optInt("hi"), snapshot.optInt("lo")));
            views.setTextColor(R.id.widget_hilo, palette.muted);
        }

        views.setOnClickPendingIntent(R.id.widget_root, openAppIntent(context, snapshot, p, widgetId));
        if (!compact) views.setOnClickPendingIntent(R.id.widget_refresh, refreshIntent(context, widgetId));
        manager.updateAppWidget(widgetId, views);
    }

    private static void setDayRow(RemoteViews views, int index, Palette palette, JSONObject day,
                                  String label, String high, String rain) {
        views.setTextViewText(dayLabelId(index), label);
        views.setTextColor(dayLabelId(index), index == 0 ? palette.gold : palette.text);
        views.setTextViewText(dayHiId(index), high);
        views.setTextColor(dayHiId(index), palette.text);
        views.setTextViewText(dayLoId(index), day != null ? "" : "--");
        views.setTextViewText(dayRainId(index), rain);
        views.setTextColor(dayRainId(index), palette.lavender);
        views.setImageViewResource(dayIconId(index), day != null
            ? WidgetDataLoader.iconFor(day.optInt("code", 3)) : R.drawable.w_cloudy);
    }

    private static int dayLabelId(int i) {
        switch (i) {
            case 1: return R.id.widget_day_label_1;
            case 2: return R.id.widget_day_label_2;
            case 3: return R.id.widget_day_label_3;
            default: return R.id.widget_day_label_0;
        }
    }

    private static int dayHiId(int i) {
        switch (i) {
            case 1: return R.id.widget_day_hi_1;
            case 2: return R.id.widget_day_hi_2;
            case 3: return R.id.widget_day_hi_3;
            default: return R.id.widget_day_hi_0;
        }
    }

    private static int dayLoId(int i) {
        switch (i) {
            case 1: return R.id.widget_day_lo_1;
            case 2: return R.id.widget_day_lo_2;
            case 3: return R.id.widget_day_lo_3;
            default: return R.id.widget_day_lo_0;
        }
    }

    private static int dayRainId(int i) {
        switch (i) {
            case 1: return R.id.widget_day_rain_1;
            case 2: return R.id.widget_day_rain_2;
            case 3: return R.id.widget_day_rain_3;
            default: return R.id.widget_day_rain_0;
        }
    }

    private static int dayIconId(int i) {
        switch (i) {
            case 1: return R.id.widget_day_icon_1;
            case 2: return R.id.widget_day_icon_2;
            case 3: return R.id.widget_day_icon_3;
            default: return R.id.widget_day_icon_0;
        }
    }

    private static void applyPalette(RemoteViews views, Palette palette, boolean compact) {
        views.setTextColor(R.id.widget_city, palette.text);
        views.setTextColor(R.id.widget_cond, palette.text);
        views.setTextColor(R.id.widget_temp, palette.gold);
        views.setTextColor(R.id.widget_updated, palette.faint);
        if (compact) return;
        views.setTextColor(R.id.widget_region, palette.muted);
        views.setTextColor(R.id.widget_sub, palette.muted);
        views.setTextColor(R.id.widget_days_title, palette.muted);
        views.setInt(R.id.widget_divider, "setBackgroundColor", palette.divider);
        views.setInt(R.id.widget_refresh, "setColorFilter", palette.muted);
    }

    private static boolean isCompact(Context context, AppWidgetManager manager, int widgetId) {
        try {
            Bundle options = manager.getAppWidgetOptions(widgetId);
            int minWidth = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
            if (minWidth > 0) return minWidth < 180;
        } catch (RuntimeException ignored) {
            // Fall back to density-based sizing below.
        }
        float widthDp = context.getResources().getConfiguration().screenWidthDp;
        return widthDp > 0 && widthDp < 180;
    }

    // ---------------- intents ----------------

    private static PendingIntent openAppIntent(Context context, SharedPreferences p, int widgetId) {
        double lat = p.getFloat(KEY_LAT, Float.NaN);
        double lon = p.getFloat(KEY_LON, Float.NaN);
        if (Double.isNaN(lat) || Double.isNaN(lon)) {
            Intent plain = new Intent(context, MainActivity.class);
            plain.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            return PendingIntent.getActivity(context, widgetId, plain,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        }
        Uri uri = Uri.parse("https://weather.wenxuanxu.uk/?lat=" + String.format(Locale.US, "%.4f", lat)
            + "&lon=" + String.format(Locale.US, "%.4f", lon));
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction(Intent.ACTION_VIEW);
        intent.setData(uri);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(context, widgetId, intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent openAppIntent(Context context, JSONObject snapshot, SharedPreferences p, int widgetId) {
        double lat = snapshot.optDouble("latitude", p.getFloat(KEY_LAT, Float.NaN));
        double lon = snapshot.optDouble("longitude", p.getFloat(KEY_LON, Float.NaN));
        if (Double.isNaN(lat) || Double.isNaN(lon)) return openAppIntent(context, p, widgetId);
        StringBuilder url = new StringBuilder("https://weather.wenxuanxu.uk/?lat=")
            .append(String.format(Locale.US, "%.4f", lat))
            .append("&lon=").append(String.format(Locale.US, "%.4f", lon));
        appendQuery(url, "name", snapshot.optString("name", p.getString(KEY_NAME, "")));
        appendQuery(url, "region", snapshot.optString("region", p.getString(KEY_REGION, "")));
        appendQuery(url, "country", snapshot.optString("country", p.getString(KEY_COUNTRY, "")));
        appendQuery(url, "cc", snapshot.optString("countryCode", p.getString(KEY_CC, "")));
        appendQuery(url, "tz", snapshot.optString("timeZone", p.getString(KEY_TZ, "")));
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction(Intent.ACTION_VIEW);
        intent.setData(Uri.parse(url.toString()));
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(context, widgetId + 100, intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void appendQuery(StringBuilder url, String key, String value) {
        if (value == null || value.isEmpty()) return;
        try {
            url.append('&').append(key).append('=').append(URLEncoder.encode(value, "UTF-8").replace("+", "%20"));
        } catch (UnsupportedEncodingException ignored) {
            // UTF-8 is always available.
        }
    }

    private static PendingIntent refreshIntent(Context context, int widgetId) {
        Intent intent = new Intent(context, WeatherWidgetProvider.class);
        intent.setAction(ACTION_REFRESH);
        intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        return PendingIntent.getBroadcast(context, widgetId + 500, intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    // ---------------- background fetch ----------------

    private static boolean hasCoordinates(SharedPreferences p) {
        float lat = p.getFloat(KEY_LAT, Float.NaN);
        float lon = p.getFloat(KEY_LON, Float.NaN);
        return !Float.isNaN(lat) && !Float.isNaN(lon);
    }

    private static void fetchAsync(Context context, int[] widgetIds) {
        final Context appContext = context.getApplicationContext();
        final SharedPreferences p = prefs(appContext);
        if (!hasCoordinates(p)) return;
        final double lat = p.getFloat(KEY_LAT, 0);
        final double lon = p.getFloat(KEY_LON, 0);
        final String name = p.getString(KEY_NAME, "");
        final String region = p.getString(KEY_REGION, "");
        final String country = p.getString(KEY_COUNTRY, "");
        final String cc = p.getString(KEY_CC, "");
        final String tz = p.getString(KEY_TZ, "");
        final String unit = p.getString(KEY_UNIT, "C");
        final boolean dark = p.getBoolean(KEY_DARK, true);
        final String lang = p.getString(KEY_LANG, "en");
        EXECUTOR.execute(() -> {
            try {
                JSONObject snapshot = WidgetDataLoader.fetch(lat, lon, name, region, country, cc, tz, unit, dark, lang, 4);
                prefs(appContext).edit()
                    .putString(KEY_SNAPSHOT, snapshot.toString())
                    .putLong(KEY_UPDATED_MS, System.currentTimeMillis())
                    .apply();
            } catch (Exception ignored) {
                // Keep the previous snapshot when the network call fails.
            }
            AppWidgetManager manager = AppWidgetManager.getInstance(appContext);
            if (manager == null) return;
            int[] ids = widgetIds != null && widgetIds.length > 0 ? widgetIds : safeIdsStatic(appContext, manager);
            for (int id : ids) applyTo(appContext, manager, id);
        });
    }

    private static int[] safeIdsStatic(Context context, AppWidgetManager manager) {
        try {
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, WeatherWidgetProvider.class));
            return ids != null ? ids : new int[0];
        } catch (RuntimeException e) {
            return new int[0];
        }
    }

    private static final class Palette {
        final int text;
        final int muted;
        final int faint;
        final int gold;
        final int lavender;
        final int divider;
        final int icon;

        private Palette(int text, int muted, int faint, int gold, int lavender, int divider, int icon) {
            this.text = text;
            this.muted = muted;
            this.faint = faint;
            this.gold = gold;
            this.lavender = lavender;
            this.divider = divider;
            this.icon = icon;
        }

        static Palette dark() {
            return new Palette(0xfff2eefb, 0xffa9a3b8, 0xff7c7689, 0xffe9c46a, 0xffc3a8ff, 0xff2b263d, 0xffc3a8ff);
        }

        static Palette light() {
            return new Palette(0xff1b1723, 0xff6c6578, 0xff8a8394, 0xffb57a10, 0xff7541d8, 0xffe0d9cd, 0xff7541d8);
        }
    }
}
