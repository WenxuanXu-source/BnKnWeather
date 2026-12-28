package uk.wenxuanxu.weather;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.text.TextUtils;
import android.util.Base64;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.UnsupportedEncodingException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {

    private static final String START_URL = "https://weather.wenxuanxu.uk/";
    private static final String SITE_HOST = "weather.wenxuanxu.uk";
    private static final int REQ_LOCATION = 4101;
    private static final String PREFS_NAME = "weather_app_prefs";
    private static final String KEY_FAVORITES = "favorite_locations_v1";

    private static final String CURRENT_LOCATION_JS =
        "(function(){"
        + "try{"
        + "var s=JSON.parse(localStorage.getItem('wx-last-location')||'null');"
        + "if(s&&typeof s.latitude==='number'&&typeof s.longitude==='number'&&isFinite(s.latitude)&&isFinite(s.longitude)){"
        + "return {name:s.name||'',region:s.region||'',country:s.country||'',countryCode:s.countryCode||'',latitude:Number(s.latitude),longitude:Number(s.longitude),timeZone:s.timeZone||''};}"
        + "}catch(e){}"
        + "try{"
        + "var p=new URLSearchParams(location.search);"
        + "var la=parseFloat(p.get('lat')),lo=parseFloat(p.get('lon'));"
        + "if(isFinite(la)&&isFinite(lo)){return {name:p.get('name')||'',region:p.get('region')||'',country:p.get('country')||'',countryCode:p.get('cc')||'',latitude:la,longitude:lo,timeZone:p.get('tz')||''};}"
        + "}catch(e){}"
        + "return null;"
        + "})()";

    private WebView webView;
    private ProgressBar progressBar;
    private LinearLayout topBar;
    private View topDivider;
    private TextView appTitle;
    private ImageButton btnLocate;
    private ImageButton btnFavorites;
    private ImageButton btnRefresh;
    private ImageButton btnTheme;
    private ImageButton btnExternal;
    private LinearLayout offlinePanel;
    private Button btnRetry;
    private LinearLayout favoritesPanel;
    private TextView favoritesTitle;
    private LinearLayout favoritesList;
    private ScrollView favoritesScroll;
    private Button btnSaveFavorite;

    private boolean useBundledFallback = false;
    private boolean pageLoadedOnce = false;
    private boolean wasOffline = false;
    private boolean geoRequestInFlight = false;
    private boolean lightTheme = false;
    private boolean favoritesOpen = false;
    private String bridgeCssCache = null;

    private final ArrayList<JSONObject> favorites = new ArrayList<>();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private static final ExecutorService EXECUTOR_POSTER = Executors.newSingleThreadExecutor();
    private final List<GeolocationPermissions.Callback> pendingGeoCallbacks = new ArrayList<>();
    private final List<String> pendingGeoOrigins = new ArrayList<>();
    private ConnectivityManager.NetworkCallback networkCallback;

    @SuppressLint({"SetJavaScriptEnabled", "JavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        topBar = findViewById(R.id.top_bar);
        topDivider = findViewById(R.id.top_divider);
        appTitle = findViewById(R.id.app_title);
        btnLocate = findViewById(R.id.btn_locate);
        btnFavorites = findViewById(R.id.btn_favorites);
        btnRefresh = findViewById(R.id.btn_refresh);
        btnTheme = findViewById(R.id.btn_theme);
        btnExternal = findViewById(R.id.btn_external);
        progressBar = findViewById(R.id.progress_bar);
        offlinePanel = findViewById(R.id.offline_panel);
        btnRetry = findViewById(R.id.btn_retry);
        webView = findViewById(R.id.web_view);
        favoritesPanel = findViewById(R.id.favorites_panel);
        favoritesTitle = findViewById(R.id.favorites_title);
        favoritesList = findViewById(R.id.favorites_list);
        favoritesScroll = findViewById(R.id.favorites_scroll);
        btnSaveFavorite = findViewById(R.id.btn_save_favorite);

        applyTheme(false);
        loadFavorites();

        // The v1.1 web page draws its own top bar and bottom navigation, so the native chrome stays
        // hidden. Its buttons keep their ids and listeners: the web layer calls them through the bridge.
        topBar.setVisibility(View.GONE);
        topDivider.setVisibility(View.GONE);

        try {
            configureWebView(webView);
        } catch (RuntimeException e) {
            offlinePanel.setVisibility(View.VISIBLE);
        }

        // The WebView HTTP cache can hold the previous version's index.html (module ?v= busting
        // does not cover the document itself). Drop it once per app upgrade so the new shell loads.
        if (webView != null) {
            SharedPreferences upgradePrefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
            int lastCode = upgradePrefs.getInt("wx_app_version_code", 0);
            int nowCode;
            try {
                nowCode = getPackageManager().getPackageInfo(getPackageName(), 0).versionCode;
            } catch (Exception e) {
                nowCode = lastCode;
            }
            if (lastCode != nowCode) {
                webView.clearCache(true);
                upgradePrefs.edit().putInt("wx_app_version_code", nowCode).apply();
            }
        }

        btnLocate.setOnClickListener(v -> triggerLocate());
        btnFavorites.setOnClickListener(v -> toggleFavoritesPanel(!favoritesOpen));
        btnRefresh.setOnClickListener(v -> triggerRefresh());
        btnTheme.setOnClickListener(v -> webView.evaluateJavascript(
            "document.getElementById('theme-toggle') && document.getElementById('theme-toggle').click();", null));
        btnExternal.setOnClickListener(v -> {
            String url = webView.getUrl();
            openExternal(Uri.parse(url != null ? url : START_URL));
        });
        btnRetry.setOnClickListener(v -> loadOnlineFresh());
        btnSaveFavorite.setOnClickListener(v -> saveCurrentFavorite());
        findViewById(R.id.btn_close_favorites).setOnClickListener(v -> toggleFavoritesPanel(false));

        registerConnectivityMonitor();

        String initialUrl = extractDeepLink(getIntent());
        if (initialUrl != null) {
            webView.loadUrl(initialUrl);
        } else if (savedInstanceState != null && webView.restoreState(savedInstanceState) != null) {
            // Restored after process recreation.
        } else {
            webView.loadUrl(START_URL);
        }
    }

    @SuppressLint({"SetJavaScriptEnabled", "JavascriptInterface"})
    private void configureWebView(WebView target) {
        WebSettings settings = target.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setGeolocationEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setSupportZoom(true);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        target.setBackgroundColor(Color.parseColor("#0a0a0c"));
        target.addJavascriptInterface(new WeatherBridge(), "WeatherNative");
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        target.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                if (newProgress >= 100) {
                    progressBar.setVisibility(View.GONE);
                } else {
                    progressBar.setVisibility(View.VISIBLE);
                    progressBar.setProgress(newProgress);
                }
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                handleGeolocationPrompt(origin, callback);
            }

            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                // Camera/microphone are not used; PermissionRequest callbacks may arrive off main thread.
                mainHandler.post(request::deny);
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, android.os.Message resultMsg) {
                final WebView tempWebView = new WebView(MainActivity.this);
                final boolean[] cleaned = {false};
                final Runnable cleanup = () -> {
                    if (cleaned[0]) return;
                    cleaned[0] = true;
                    try { tempWebView.stopLoading(); } catch (RuntimeException ignored) {}
                    try { tempWebView.destroy(); } catch (RuntimeException ignored) {}
                };
                tempWebView.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                        handleNavigation(view, request.getUrl());
                        mainHandler.postDelayed(cleanup, 300);
                        return true;
                    }

                    @Override
                    public boolean shouldOverrideUrlLoading(WebView v, String url) {
                        handleNavigation(view, Uri.parse(url));
                        mainHandler.postDelayed(cleanup, 300);
                        return true;
                    }
                });
                WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                transport.setWebView(tempWebView);
                resultMsg.sendToTarget();
                mainHandler.postDelayed(cleanup, 15000);
                return true;
            }
        });

        target.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleNavigation(view, request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleNavigation(view, Uri.parse(url));
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!"https".equalsIgnoreCase(uri.getScheme()) || !SITE_HOST.equalsIgnoreCase(uri.getHost())) {
                    return null;
                }
                String path = uri.getPath();
                if (path == null || path.isEmpty() || "/".equals(path)) {
                    path = "index.html";
                } else {
                    path = path.replaceFirst("^/+", "");
                }
                if (useBundledFallback || path.startsWith("favicon/") || !isNetworkUsable()) {
                    return serveBundled(path);
                }
                return null;
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                progressBar.setVisibility(View.VISIBLE);
                offlinePanel.setVisibility(View.GONE);
                injectBridgeScript();
                refreshStarTint();
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                injectBridgeScript();
                refreshStarTint();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame() && !useBundledFallback) {
                    switchToBundledShell();
                }
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
                if (request.isForMainFrame() && errorResponse.getStatusCode() >= 400 && !useBundledFallback) {
                    switchToBundledShell();
                }
            }
                    @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                mainHandler.post(() -> recreateWebView());
                return true;
            }
        });

    }

    private void recreateWebView() {
        try {
            android.view.ViewGroup parent = (android.view.ViewGroup) webView.getParent();
            String currentUrl = webView.getUrl();
            if (parent != null) parent.removeView(webView);
            try { webView.destroy(); } catch (RuntimeException ignored) {}
            WebView fresh = new WebView(this);
            fresh.setId(R.id.web_view);
            webView = fresh;
            if (parent instanceof FrameLayout) {
                FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT);
                ((FrameLayout) parent).addView(fresh, 0, lp);
            }
            configureWebView(webView);
            applyTheme(lightTheme);
            webView.loadUrl(currentUrl != null && currentUrl.startsWith("http") ? currentUrl : START_URL);
        } catch (RuntimeException e) {
            offlinePanel.setVisibility(View.VISIBLE);
        }
    }

    // ---------------- Favorites ----------------

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void loadFavorites() {
        favorites.clear();
        try {
            SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
            String raw = prefs.getString(KEY_FAVORITES, "[]");
            JSONArray arr = new JSONArray(raw != null ? raw : "[]");
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o != null && isValidLatLon(o.optDouble("latitude", Double.NaN), o.optDouble("longitude", Double.NaN))) {
                    favorites.add(o);
                }
            }
        } catch (RuntimeException | JSONException e) {
            favorites.clear();
        }
        renderFavoritesList();
        refreshStarTint();
    }

    private void persistFavorites() {
        try {
            JSONArray arr = new JSONArray();
            for (JSONObject o : favorites) arr.put(o);
            getSharedPreferences(PREFS_NAME, MODE_PRIVATE).edit().putString(KEY_FAVORITES, arr.toString()).apply();
        } catch (RuntimeException ignored) {
            // Storage is best-effort.
        }
        notifyWebFavoritesChanged();
    }

    private boolean isValidLatLon(double lat, double lon) {
        return !Double.isNaN(lat) && !Double.isNaN(lon) && !Double.isInfinite(lat) && !Double.isInfinite(lon)
            && Math.abs(lat) <= 90.0 && Math.abs(lon) <= 180.0;
    }

    private void toggleFavoritesPanel(boolean show) {
        favoritesOpen = show;
        favoritesPanel.setVisibility(show ? View.VISIBLE : View.GONE);
        if (show) {
            renderFavoritesList();
        }
        refreshStarTint();
        notifyWebFavoritesChanged();
    }

    private void renderFavoritesList() {
        favoritesList.removeAllViews();
        final int accent = Color.parseColor(lightTheme ? "#b57a10" : "#e9c46a");
        final int primary = Color.parseColor(lightTheme ? "#1b1723" : "#ece9e4");
        final int muted = Color.parseColor(lightTheme ? "#6c6578" : "#a09caa");
        final int lavender = Color.parseColor(lightTheme ? "#7541d8" : "#c3a8ff");
        final int dividerColor = Color.parseColor(lightTheme ? "#e6dfd4" : "#23202f");
        if (favorites.isEmpty()) {
            TextView empty = new TextView(this);
            empty.setText(R.string.favorites_empty);
            empty.setTextColor(muted);
            empty.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
            empty.setGravity(Gravity.CENTER);
            empty.setPadding(dp(24), dp(22), dp(24), dp(26));
            favoritesList.addView(empty);
            setFavoritesScrollHeight(dp(118));
            return;
        }

        TypedValue outValue = new TypedValue();
        getTheme().resolveAttribute(android.R.attr.selectableItemBackground, outValue, true);
        Drawable ripple = getResources().getDrawable(outValue.resourceId, getTheme());

        for (int i = 0; i < favorites.size(); i++) {
            final int index = i;
            JSONObject fav = favorites.get(i);
            String name = fav.optString("name", "").trim();
            if (name.isEmpty()) name = String.format(Locale.US, "%.2f, %.2f", fav.optDouble("latitude"), fav.optDouble("longitude"));
            boolean active = isFavoriteCoordinatesCurrent(fav);

            LinearLayout row = new LinearLayout(this);
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.setBackground(ripple.getConstantState() != null ? ripple.getConstantState().newDrawable().mutate() : ripple);
            row.setMinimumHeight(dp(62));
            row.setClickable(true);
            row.setFocusable(true);

            LinearLayout texts = new LinearLayout(this);
            texts.setOrientation(LinearLayout.VERTICAL);
            texts.setPadding(dp(16), dp(9), dp(8), dp(9));
            LinearLayout.LayoutParams tp = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
            texts.setLayoutParams(tp);

            TextView title = new TextView(this);
            title.setText(name);
            title.setSingleLine(true);
            title.setEllipsize(TextUtils.TruncateAt.END);
            title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
            title.setTypeface(Typeface.SERIF, active ? Typeface.BOLD : Typeface.NORMAL);
            title.setTextColor(active ? accent : primary);
            texts.addView(title);

            StringBuilder sub = new StringBuilder();
            String region = fav.optString("region", "").trim();
            String country = fav.optString("country", "").trim();
            if (!region.isEmpty() && !country.isEmpty() && !region.contains(country)) {
                sub.append(region).append(" · ").append(country);
            } else if (!region.isEmpty()) {
                sub.append(region);
            } else {
                sub.append(country);
            }
            if (sub.length() > 0) sub.append("   ");
            sub.append(String.format(Locale.US, "%.3f°, %.3f°", fav.optDouble("latitude"), fav.optDouble("longitude")));
            if (active) sub.append(getString(R.string.favorites_current));

            TextView subtitle = new TextView(this);
            subtitle.setText(sub.toString());
            subtitle.setSingleLine(true);
            subtitle.setEllipsize(TextUtils.TruncateAt.END);
            subtitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
            subtitle.setTextColor(active ? lavender : muted);
            subtitle.setPadding(0, dp(2), 0, 0);
            texts.addView(subtitle);

            ImageButton del = new ImageButton(this);
            del.setImageResource(R.drawable.ic_close);
            del.setColorFilter(muted);
            del.setBackground(null);
            del.setPadding(dp(9), dp(9), dp(9), dp(9));
            LinearLayout.LayoutParams dpBtnParams = new LinearLayout.LayoutParams(dp(40), dp(40));
            dpBtnParams.setMarginEnd(dp(10));
            del.setLayoutParams(dpBtnParams);
            del.setContentDescription(getString(R.string.favorites_removed));
            del.setOnClickListener(v -> removeFavoriteAt(index));

            row.addView(texts);
            row.addView(del);
            row.setOnClickListener(v -> openFavorite(favorites.get(index)));
            favoritesList.addView(row);

            if (i < favorites.size() - 1) {
                View divider = new View(this);
                divider.setLayoutParams(new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(1)));
                divider.setBackgroundColor(dividerColor);
                favoritesList.addView(divider);
            }
        }
        int desired = favorites.size() * (dp(62) + dp(1)) + dp(8);
        setFavoritesScrollHeight(Math.min(desired, dp(320)));
    }

    private void setFavoritesScrollHeight(int heightPx) {
        android.view.ViewGroup.LayoutParams lp = favoritesScroll.getLayoutParams();
        lp.height = heightPx;
        favoritesScroll.setLayoutParams(lp);
    }

    private void saveCurrentFavorite() {
        webView.evaluateJavascript(CURRENT_LOCATION_JS, raw -> {
            JSONObject place = parseJsObject(raw);
            if (place == null) {
                Toast.makeText(this, R.string.favorites_unavailable, Toast.LENGTH_SHORT).show();
                return;
            }
            double lat = place.optDouble("latitude", Double.NaN);
            double lon = place.optDouble("longitude", Double.NaN);
            if (!isValidLatLon(lat, lon)) {
                Toast.makeText(this, R.string.favorites_unavailable, Toast.LENGTH_SHORT).show();
                return;
            }
            for (JSONObject existing : favorites) {
                if (Math.abs(existing.optDouble("latitude") - lat) < 0.02
                        && Math.abs(existing.optDouble("longitude") - lon) < 0.02) {
                    Toast.makeText(this, R.string.favorites_exists, Toast.LENGTH_SHORT).show();
                    if (!favoritesOpen) toggleFavoritesPanel(true);
                    refreshStarTint();
                    return;
                }
            }
            String name = place.optString("name", "").trim();
            if (name.isEmpty()) name = String.format(Locale.US, "Lat %.2f", lat);
            String region = place.optString("region", "").trim();
            String country = place.optString("country", "").trim();
            String tz = place.optString("timeZone", "").trim();
            String cc = place.optString("countryCode", "").trim();
            try {
                JSONObject item = new JSONObject();
                item.put("id", String.format(Locale.US, "%.3f,%.3f", lat, lon));
                item.put("name", name);
                item.put("region", region);
                item.put("country", country);
                if (!cc.isEmpty()) item.put("countryCode", cc);
                item.put("latitude", lat);
                item.put("longitude", lon);
                if (!tz.isEmpty()) item.put("timeZone", tz);
                favorites.add(0, item);
            } catch (JSONException e) {
                return;
            }
            persistFavorites();
            renderFavoritesList();
            if (!favoritesOpen) toggleFavoritesPanel(true);
            refreshStarTint();
            Toast.makeText(this, getString(R.string.favorites_saved) + " · " + name, Toast.LENGTH_SHORT).show();
        });
    }

    private JSONObject parseJsObject(String raw) {
        if (raw == null || raw.isEmpty() || "null".equals(raw)) return null;
        try {
            Object v = new JSONTokener(raw).nextValue();
            if (v instanceof JSONObject) return (JSONObject) v;
            if (v instanceof String) {
                Object inner = new JSONTokener((String) v).nextValue();
                if (inner instanceof JSONObject) return (JSONObject) inner;
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private void removeFavoriteAt(int index) {
        if (index < 0 || index >= favorites.size()) return;
        favorites.remove(index);
        persistFavorites();
        renderFavoritesList();
        refreshStarTint();
        Toast.makeText(this, R.string.favorites_removed, Toast.LENGTH_SHORT).show();
    }

    private void openFavorite(JSONObject fav) {
        String name = fav.optString("name", "Selected location");
        double lat = fav.optDouble("latitude", 0);
        double lon = fav.optDouble("longitude", 0);
        StringBuilder url = new StringBuilder(START_URL);
        url.append("?lat=").append(String.format(Locale.US, "%.4f", lat))
           .append("&lon=").append(String.format(Locale.US, "%.4f", lon))
           .append("&name=").append(urlEncode(name));
        String region = fav.optString("region", "");
        String country = fav.optString("country", "");
        String cc = fav.optString("countryCode", "");
        String tz = fav.optString("timeZone", "");
        if (!region.isEmpty()) url.append("&region=").append(urlEncode(region));
        if (!country.isEmpty()) url.append("&country=").append(urlEncode(country));
        if (!cc.isEmpty()) url.append("&cc=").append(urlEncode(cc));
        if (!tz.isEmpty()) url.append("&tz=").append(urlEncode(tz));

        toggleFavoritesPanel(false);
        webView.loadUrl(url.toString());
        Toast.makeText(this, getString(R.string.favorites_switch_to) + " · " + name, Toast.LENGTH_SHORT).show();
    }

    private String urlEncode(String value) {
        try {
            return URLEncoder.encode(value, "UTF-8").replace("+", "%20");
        } catch (UnsupportedEncodingException e) {
            return value;
        }
    }

    private boolean isFavoriteCoordinatesCurrent(JSONObject fav) {
        double lat = fav.optDouble("latitude", Double.NaN);
        double lon = fav.optDouble("longitude", Double.NaN);
        String curUrl = webView.getUrl();
        if (curUrl == null) return false;
        try {
            Uri u = Uri.parse(curUrl);
            String la = u.getQueryParameter("lat");
            String lo = u.getQueryParameter("lon");
            if (la != null && lo != null) {
                double clat = Double.parseDouble(la);
                double clon = Double.parseDouble(lo);
                return Math.abs(clat - lat) < 0.02 && Math.abs(clon - lon) < 0.02;
            }
        } catch (Exception ignored) {
        }
        return false;
    }

    private void refreshStarTint() {
        if (btnFavorites == null) return;
        if (favoritesOpen) {
            btnFavorites.setImageResource(R.drawable.ic_star_filled);
            btnFavorites.setColorFilter(Color.parseColor("#e9c46a"));
            return;
        }
        btnFavorites.setImageResource(R.drawable.ic_star);
        btnFavorites.setColorFilter(Color.parseColor(lightTheme ? "#7541d8" : "#c3a8ff"));
    }

    // ---------------- Navigation, location, theme ----------------

    private String extractDeepLink(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction()) || intent.getData() == null) {
            return null;
        }
        Uri uri = intent.getData();
        if ("https".equals(uri.getScheme()) && SITE_HOST.equals(uri.getHost())) {
            return uri.toString();
        }
        return null;
    }

    private boolean handleNavigation(WebView view, Uri uri) {
        String scheme = uri.getScheme();
        if (scheme == null) return false;
        if ("about".equalsIgnoreCase(scheme) || "data".equalsIgnoreCase(scheme) || "blob".equalsIgnoreCase(scheme)) {
            return false;
        }
        if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) {
            if (SITE_HOST.equalsIgnoreCase(uri.getHost())) {
                return false;
            }
            openExternal(uri);
            return true;
        }
        openExternal(uri);
        return true;
    }

    private void openExternal(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "No app available to open this link", Toast.LENGTH_SHORT).show();
        }
    }

    private void switchToBundledShell() {
        if (useBundledFallback) return;
        useBundledFallback = true;
        String query = null;
        String current = webView.getUrl();
        if (current != null) query = Uri.parse(current).getQuery();
        webView.loadUrl(START_URL + (query != null ? "?" + query : ""));
    }

    private void loadOnlineFresh() {
        offlinePanel.setVisibility(View.GONE);
        useBundledFallback = false;
        webView.loadUrl(START_URL);
    }

    private void triggerRefresh() {
        if (useBundledFallback || !isNetworkUsable()) {
            loadOnlineFresh();
            return;
        }
        webView.evaluateJavascript(
            "(function(){var b=document.getElementById('refresh-button');if(b){b.click();}else{location.reload();}})();",
            null
        );
    }

    private void triggerLocate() {
        if (!hasLocationPermission()) {
            requestPermissions(
                new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION},
                REQ_LOCATION
            );
        }
        webView.evaluateJavascript(
            "document.getElementById('locate-button') && document.getElementById('locate-button').click();",
            null
        );
    }

    private void handleGeolocationPrompt(final String origin, final GeolocationPermissions.Callback callback) {
        if (origin == null || !origin.startsWith("https://" + SITE_HOST)) {
            callback.invoke(origin, false, false);
            return;
        }
        if (hasLocationPermission()) {
            callback.invoke(origin, true, false);
            return;
        }
        synchronized (pendingGeoCallbacks) {
            pendingGeoCallbacks.add(callback);
            pendingGeoOrigins.add(origin);
        }
        if (!geoRequestInFlight) {
            geoRequestInFlight = true;
            requestPermissions(
                new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION},
                REQ_LOCATION
            );
        }
    }

    private boolean hasLocationPermission() {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_LOCATION) {
            boolean granted = hasLocationPermission();
            geoRequestInFlight = false;
            synchronized (pendingGeoCallbacks) {
                for (int i = 0; i < pendingGeoCallbacks.size(); i++) {
                    pendingGeoCallbacks.get(i).invoke(pendingGeoOrigins.get(i), granted, false);
                }
                pendingGeoCallbacks.clear();
                pendingGeoOrigins.clear();
            }
        }
    }

    private boolean isNetworkUsable() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return true;
        Network active = cm.getActiveNetwork();
        if (active == null) return false;
        NetworkCapabilities caps = cm.getNetworkCapabilities(active);
        return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    private void registerConnectivityMonitor() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return;
        wasOffline = !isNetworkUsable();
        networkCallback = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(Network network) {
                mainHandler.post(() -> {
                    if (wasOffline) {
                        wasOffline = false;
                        if (useBundledFallback && webView != null) {
                            loadOnlineFresh();
                        }
                    }
                });
            }

            @Override
            public void onLost(Network network) {
                mainHandler.post(() -> { wasOffline = true; });
            }
        };
        try {
            cm.registerNetworkCallback(new NetworkRequest.Builder()
                .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).build(), networkCallback);
        } catch (RuntimeException ignored) {
            // Connectivity monitoring is an enhancement only.
        }
    }

    private void injectBridgeScript() {
        String css = readBridgeCss();
        String escaped = css
            .replace("\\", "\\\\")
            .replace("\"", "\\\"")
            .replace("\n", "\\n")
            .replace("\r", "");
        String js = "(function(){"
            + "var apply=function(){"
            + "  if(!document.documentElement)return;"
            + "  document.documentElement.classList.add('weather-native');"
            + "  if(!document.querySelector('style[data-weather-native]')){"
            + "    var st=document.createElement('style');st.setAttribute('data-weather-native','1');st.textContent=\"" + escaped + "\";"
            + "    (document.head||document.documentElement).appendChild(st);"
            + "  }"
            + "};"
            + "var notify=function(){if(window.WeatherNative&&document.documentElement){window.WeatherNative.onThemeChanged(document.documentElement.getAttribute('data-theme')||'dark');}};"
            + "var start=function(){apply();notify();"
            + "  if(!window.__weatherThemeObserver){window.__weatherThemeObserver=new MutationObserver(notify);"
            + "    window.__weatherThemeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});}"
            + "};"
            + "if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',start,{once:true});apply();notify();}else{start();}"
            + "if(window.WeatherNative){window.WeatherNative.onAppReady();}"
            + "})();";
        webView.evaluateJavascript(js, null);
    }

    private String readBridgeCss() {
        if (bridgeCssCache != null) return bridgeCssCache;
        try (InputStream in = getAssets().open("app-bridge.css")) {
            byte[] buf = new byte[in.available()];
            int read = 0;
            while (read < buf.length) {
                int n = in.read(buf, read, buf.length - read);
                if (n < 0) break;
                read += n;
            }
            bridgeCssCache = new String(buf, 0, read, StandardCharsets.UTF_8);
        } catch (IOException e) {
            bridgeCssCache = "";
        }
        return bridgeCssCache;
    }

    private WebResourceResponse serveBundled(String path) {
        String clean = path == null || path.isEmpty() ? "index.html" : path;
        if (clean.contains("..")) return emptyResponse(403, "Forbidden");
        String assetPath = "site/" + clean;
        try {
            InputStream in = getAssets().open(assetPath);
            String mime = mimeFor(clean);
            Map<String, String> headers = new HashMap<>();
            headers.put("Access-Control-Allow-Origin", "*");
            headers.put("Cache-Control", "no-cache");
            String encoding = (mime.startsWith("text/") || mime.contains("json") || mime.contains("javascript")) ? "UTF-8" : null;
            return new WebResourceResponse(mime, encoding, 200, "OK", headers, in);
        } catch (IOException e) {
            return emptyResponse(404, "Not Found");
        }
    }

    private WebResourceResponse emptyResponse(int code, String reason) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Content-Type", "text/plain");
        return new WebResourceResponse("text/plain", "UTF-8", code, reason, headers,
            new ByteArrayInputStream(new byte[0]));
    }

    private String mimeFor(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html")) return "text/html";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
        if (lower.endsWith(".json") || lower.endsWith(".webmanifest")) return "application/json";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".xml")) return "application/xml";
        return "application/octet-stream";
    }

    @SuppressWarnings("deprecation")
    private void applyTheme(boolean light) {
        lightTheme = light;
        int bg = Color.parseColor(light ? "#f4f1eb" : "#0a0a0c");
        int text = Color.parseColor(light ? "#37323d" : "#ece9e4");
        int line = Color.parseColor(light ? "#d8d1c7" : "#1d1c26");
        int iconTint = Color.parseColor(light ? "#7541d8" : "#c3a8ff");

        topBar.setVisibility(View.GONE);
        topDivider.setVisibility(View.GONE);
        applyFavoritesTheme();
        findViewById(R.id.root_layout).setBackgroundColor(bg);
        offlinePanel.setBackgroundColor(bg);
        TextView offlineTitle = findViewById(R.id.offline_title);
        TextView offlineBody = findViewById(R.id.offline_body);
        if (offlineTitle != null) offlineTitle.setTextColor(text);
        if (offlineBody != null) offlineBody.setTextColor(light ? Color.parseColor("#69616f") : Color.parseColor("#a09caa"));
        btnLocate.setColorFilter(iconTint);
        btnRefresh.setColorFilter(iconTint);
        btnTheme.setColorFilter(iconTint);
        btnExternal.setColorFilter(iconTint);
        refreshStarTint();
        if (webView != null) webView.setBackgroundColor(bg);

        Window window = getWindow();
        window.setStatusBarColor(bg);
        window.setNavigationBarColor(bg);
        int flags = View.SYSTEM_UI_FLAG_LAYOUT_STABLE;
        if (light) {
            flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        window.getDecorView().setSystemUiVisibility(flags);
        if (Build.VERSION.SDK_INT >= 29) {
            window.setNavigationBarContrastEnforced(false);
            window.setStatusBarContrastEnforced(false);
        }
    }

    /** The favorites panel is native chrome, so it follows the app theme too. */
    private void applyFavoritesTheme() {
        if (favoritesPanel == null) return;
        int panelBg = Color.parseColor(lightTheme ? "#faf8f4" : "#14141a");
        int text = Color.parseColor(lightTheme ? "#1b1723" : "#ece9e4");
        int muted = Color.parseColor(lightTheme ? "#6c6578" : "#a09caa");
        int divider = Color.parseColor(lightTheme ? "#e0d9cd" : "#2b263d");
        favoritesPanel.setBackgroundColor(panelBg);
        if (favoritesTitle != null) favoritesTitle.setTextColor(text);
        View topDivider = findViewById(R.id.favorites_divider_top);
        if (topDivider != null) topDivider.setBackgroundColor(divider);
        ImageButton close = findViewById(R.id.btn_close_favorites);
        if (close != null) close.setColorFilter(muted);
        // The home-screen widget mirrors the app theme even while the app is closed.
        getSharedPreferences(WeatherWidgetProvider.PREFS_NAME, MODE_PRIVATE).edit()
            .putBoolean("dark", !lightTheme).apply();
        WeatherWidgetProvider.refreshAll(this, false);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String url = extractDeepLink(intent);
        if (url != null) webView.loadUrl(url);
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) webView.saveState(outState);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (favoritesOpen) {
            toggleFavoritesPanel(false);
            return;
        }
        if (offlinePanel.getVisibility() == View.VISIBLE && pageLoadedOnce) {
            offlinePanel.setVisibility(View.GONE);
            return;
        }
        // Let the page close its own sheets or leave the current tab first.
        if (webView != null) {
            webView.evaluateJavascript(
                "(function(){try{return window.__wxHandleBack?!!window.__wxHandleBack():false;}catch(e){return false;}})()",
                value -> {
                    if (!"true".equals(value)) performNativeBack();
                });
            return;
        }
        performNativeBack();
    }

    private void performNativeBack() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        finish();
    }

    @Override
    protected void onDestroy() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm != null && networkCallback != null) {
            try { cm.unregisterNetworkCallback(networkCallback); } catch (RuntimeException ignored) {}
        }
        if (webView != null) {
            webView.removeJavascriptInterface("WeatherNative");
            webView.destroy();
        }
        super.onDestroy();
    }

    // ---------------- Home-screen widget ----------------

    private void pinWidget() {
        AppWidgetManager manager = AppWidgetManager.getInstance(this);
        ComponentName provider = new ComponentName(this, WeatherWidgetProvider.class);
        if (manager == null || !manager.isRequestPinAppWidgetSupported()) {
            Toast.makeText(this, R.string.widget_pin_unsupported, Toast.LENGTH_LONG).show();
            return;
        }
        Intent callback = new Intent(this, WeatherWidgetProvider.class);
        callback.setAction(WeatherWidgetProvider.ACTION_REFRESH);
        PendingIntent success = PendingIntent.getBroadcast(this, 9001, callback,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        boolean requested;
        try {
            requested = manager.requestPinAppWidget(provider, null, success);
        } catch (RuntimeException e) {
            requested = false;
        }
        Toast.makeText(this, requested ? R.string.widget_pin_requested : R.string.widget_pin_unsupported,
            requested ? Toast.LENGTH_SHORT : Toast.LENGTH_LONG).show();
        // Give the new widget data right away instead of waiting for the next app push.
        WeatherWidgetProvider.refreshAll(this, true);
    }

    private void handleWidgetLocation(String json) {
        JSONObject location = parseJsObject(json);
        if (location == null) return;
        if (!isValidLatLon(location.optDouble("latitude", Double.NaN), location.optDouble("longitude", Double.NaN))) {
            return;
        }
        WeatherWidgetProvider.saveLocation(this, location);
    }

    private void handleWidgetSnapshot(String json) {
        JSONObject snapshot = parseJsObject(json);
        if (snapshot == null) return;
        WeatherWidgetProvider.saveSnapshot(this, snapshot);
    }

    /** Tells the page to re-read the native saved-places list (star button state). */
    private void notifyWebFavoritesChanged() {
        if (webView == null) return;
        webView.evaluateJavascript("(window.__wxSyncStar && window.__wxSyncStar());", null);
    }

    // ---------------- v1.3 share posters ----------------

    private static String sanitizePosterName(String name) {
        String base = name == null ? "" : name.trim();
        if (base.toLowerCase(Locale.US).endsWith(".png")) base = base.substring(0, base.length() - 4);
        base = base.replaceAll("[^a-zA-Z0-9\\u4e00-\\u9fff._-]", "_");
        if (base.isEmpty()) base = "weather-poster";
        if (base.length() > 80) base = base.substring(0, 80);
        return base + ".png";
    }

    private static byte[] decodePoster(String dataUrl) {
        if (dataUrl == null) return null;
        int comma = dataUrl.indexOf(',');
        if (comma < 0 || !dataUrl.startsWith("data:image/")) return null;
        try {
            byte[] bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT);
            return bytes != null && bytes.length > 0 ? bytes : null;
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private boolean posterZh() {
        String lang = WeatherWidgetProvider.currentLang(this);
        return "zh".equals(lang) || "tw".equals(lang);
    }

    private boolean posterTw() {
        return "tw".equals(WeatherWidgetProvider.currentLang(this));
    }

    /** Writes the poster into the cache and fires the system share sheet (FileProvider URI). */
    private void sharePosterBytes(byte[] bytes, String filename) {
        EXECUTOR_POSTER.execute(() -> {
            boolean zh = posterZh();
            boolean tw = posterTw();
            try {
                File dir = new File(getCacheDir(), "posters");
                if (!dir.exists() && !dir.mkdirs()) throw new IOException("cannot create poster cache");
                File file = new File(dir, filename);
                try (OutputStream out = new FileOutputStream(file)) {
                    out.write(bytes);
                }
                Uri uri = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", file);
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("image/png");
                send.putExtra(Intent.EXTRA_STREAM, uri);
                send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                String title = tw ? "分享天氣海報" : zh ? "分享天气海报" : "Share weather poster";
                mainHandler.post(() -> {
                    try {
                        startActivity(Intent.createChooser(send, title));
                    } catch (Exception e) {
                        Toast.makeText(this, tw ? "海報分享失敗，請重試。" : zh ? "海报分享失败，请重试。" : "Could not share the poster. Please try again.",
                            Toast.LENGTH_SHORT).show();
                    }
                });
            } catch (Exception e) {
                mainHandler.post(() -> Toast.makeText(this,
                    tw ? "海報分享失敗，請重試。" : zh ? "海报分享失败，请重试。" : "Could not share the poster. Please try again.",
                    Toast.LENGTH_SHORT).show());
            }
        });
    }

    /** Saves the poster into the system gallery (Pictures/Weather). Runs on EXECUTOR_POSTER. */
    private void savePosterBytes(byte[] bytes, String filename) {
        boolean zh = posterZh();
        boolean tw = posterTw();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Images.Media.DISPLAY_NAME, filename);
                values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
                values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Weather");
                values.put(MediaStore.Images.Media.IS_PENDING, 1);
                Uri uri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                if (uri == null) throw new IOException("MediaStore insert returned null");
                try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                    if (out == null) throw new IOException("no output stream");
                    out.write(bytes);
                }
                values.clear();
                values.put(MediaStore.Images.Media.IS_PENDING, 0);
                getContentResolver().update(uri, values, null, null);
            } else {
                Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
                if (bitmap == null) throw new IOException("poster decode failed");
                String inserted = MediaStore.Images.Media.insertImage(
                    getContentResolver(), bitmap, filename, "Wenxuan Xu Weather poster");
                if (inserted == null) throw new IOException("insertImage returned null");
            }
            mainHandler.post(() -> Toast.makeText(this,
                tw ? "海報已儲存到相簿" : zh ? "海报已保存到相册" : "Poster saved to your gallery", Toast.LENGTH_SHORT).show());
        } catch (Exception e) {
            mainHandler.post(() -> Toast.makeText(this,
                tw ? "海報儲存失敗，請重試。" : zh ? "海报保存失败，请重试。" : "Could not save the poster. Please try again.",
                Toast.LENGTH_SHORT).show());
        }
    }

    public final class WeatherBridge {
        @JavascriptInterface
        public void onThemeChanged(final String theme) {
            mainHandler.post(() -> applyTheme("light".equalsIgnoreCase(theme)));
        }

        @JavascriptInterface
        public void onAppReady() {
            mainHandler.post(() -> {
                pageLoadedOnce = true;
                offlinePanel.setVisibility(View.GONE);
            });
        }

        /** The web star button opens the native saved-places panel. */
        @JavascriptInterface
        public void toggleFavorites() {
            mainHandler.post(() -> toggleFavoritesPanel(!favoritesOpen));
        }

        @JavascriptInterface
        public void closeFavorites() {
            mainHandler.post(() -> toggleFavoritesPanel(false));
        }

        /** Synchronous check used by the page to tint its own star button. */
        @JavascriptInterface
        public boolean isFavorite(double latitude, double longitude) {
            if (!isValidLatLon(latitude, longitude)) return false;
            List<JSONObject> copy;
            try {
                copy = new ArrayList<>(favorites);
            } catch (RuntimeException e) {
                return false;
            }
            for (JSONObject fav : copy) {
                if (Math.abs(fav.optDouble("latitude") - latitude) < 0.02
                        && Math.abs(fav.optDouble("longitude") - longitude) < 0.02) {
                    return true;
                }
            }
            return false;
        }

        /** The page pushes the location it settled on so the widget can work standalone. */
        @JavascriptInterface
        public void onLocationChanged(final String json) {
            mainHandler.post(() -> handleWidgetLocation(json));
        }

        /** The page pushes a ready-made consensus snapshot for the widget. */
        @JavascriptInterface
        public void onWidgetData(final String json) {
            mainHandler.post(() -> handleWidgetSnapshot(json));
        }

        /** The page's “Add widget to home screen” button. */
        @JavascriptInterface
        public void requestPinWidget() {
            mainHandler.post(MainActivity.this::pinWidget);
        }

        /** v1.3 sidebar: the full saved-places list as a JSON array string. */
        @JavascriptInterface
        public String getFavorites() {
            List<JSONObject> copy;
            try {
                copy = new ArrayList<>(favorites);
            } catch (RuntimeException e) {
                return "[]";
            }
            JSONArray arr = new JSONArray();
            for (JSONObject fav : copy) arr.put(fav);
            return arr.toString();
        }

        /** v1.3 sidebar: save the current place from the web layer. */
        @JavascriptInterface
        public void addFavorite(final String json) {
            final JSONObject place = parseJsObject(json);
            if (place == null) return;
            mainHandler.post(() -> {
                double lat = place.optDouble("latitude", Double.NaN);
                double lon = place.optDouble("longitude", Double.NaN);
                if (!isValidLatLon(lat, lon)) return;
                for (JSONObject existing : favorites) {
                    if (Math.abs(existing.optDouble("latitude") - lat) < 0.02
                            && Math.abs(existing.optDouble("longitude") - lon) < 0.02) {
                        refreshStarTint();
                        notifyWebFavoritesChanged();
                        return;
                    }
                }
                favorites.add(0, place);
                persistFavorites();
                renderFavoritesList();
                refreshStarTint();
            });
        }

        /** v1.3 sidebar: remove a saved place by coordinates. */
        @JavascriptInterface
        public void removeFavorite(final double latitude, final double longitude) {
            if (!isValidLatLon(latitude, longitude)) return;
            mainHandler.post(() -> {
                for (int i = 0; i < favorites.size(); i++) {
                    JSONObject fav = favorites.get(i);
                    if (Math.abs(fav.optDouble("latitude") - latitude) < 0.02
                            && Math.abs(fav.optDouble("longitude") - longitude) < 0.02) {
                        favorites.remove(i);
                        persistFavorites();
                        renderFavoritesList();
                        refreshStarTint();
                        return;
                    }
                }
            });
        }

        /** v1.3 share: hand the rendered poster PNG to the system share sheet. */
        @JavascriptInterface
        public void sharePoster(final String dataUrl, final String name) {
            final byte[] bytes = decodePoster(dataUrl);
            if (bytes == null) {
                mainHandler.post(() -> Toast.makeText(MainActivity.this,
                    posterTw() ? "海報資料無效。" : posterZh() ? "海报数据无效。" : "Poster data was invalid.", Toast.LENGTH_SHORT).show());
                return;
            }
            final String filename = sanitizePosterName(name);
            sharePosterBytes(bytes, filename);
        }

        /** v1.3 save: write the rendered poster PNG into the gallery. */
        @JavascriptInterface
        public void savePoster(final String dataUrl, final String name) {
            final byte[] bytes = decodePoster(dataUrl);
            if (bytes == null) {
                mainHandler.post(() -> Toast.makeText(MainActivity.this,
                    posterTw() ? "海報資料無效。" : posterZh() ? "海报数据无效。" : "Poster data was invalid.", Toast.LENGTH_SHORT).show());
                return;
            }
            final String filename = sanitizePosterName(name);
            EXECUTOR_POSTER.execute(() -> savePosterBytes(bytes, filename));
        }
    }
}
