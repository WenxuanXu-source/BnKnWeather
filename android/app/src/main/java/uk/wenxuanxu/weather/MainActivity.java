package uk.wenxuanxu.weather;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.Window;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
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
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

public class MainActivity extends Activity {

    private static final String START_URL = "https://weather.wenxuanxu.uk/";
    private static final String SITE_HOST = "weather.wenxuanxu.uk";
    private static final int REQ_LOCATION = 4101;

    private WebView webView;
    private ProgressBar progressBar;
    private LinearLayout topBar;
    private View topDivider;
    private TextView appTitle;
    private ImageButton btnLocate;
    private ImageButton btnRefresh;
    private ImageButton btnTheme;
    private ImageButton btnExternal;
    private LinearLayout offlinePanel;
    private Button btnRetry;

    private boolean useBundledFallback = false;
    private boolean pageLoadedOnce = false;
    private boolean wasOffline = false;
    private boolean geoRequestInFlight = false;
    private boolean lightTheme = false;
    private String bridgeCssCache = null;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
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
        btnRefresh = findViewById(R.id.btn_refresh);
        btnTheme = findViewById(R.id.btn_theme);
        btnExternal = findViewById(R.id.btn_external);
        progressBar = findViewById(R.id.progress_bar);
        offlinePanel = findViewById(R.id.offline_panel);
        btnRetry = findViewById(R.id.btn_retry);
        webView = findViewById(R.id.web_view);

        applyTheme(false);

        WebSettings settings = webView.getSettings();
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

        webView.setBackgroundColor(Color.parseColor("#0a0a0c"));
        webView.addJavascriptInterface(new WeatherBridge(), "WeatherNative");
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        webView.setWebChromeClient(new WebChromeClient() {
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
                // Weather does not use camera or microphone.
                request.deny();
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, android.os.Message resultMsg) {
                final WebView tempWebView = new WebView(MainActivity.this);
                tempWebView.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                        handleNavigation(view, request.getUrl());
                        v.stopLoading();
                        mainHandler.postDelayed(v::destroy, 500);
                        return true;
                    }

                    @Override
                    public boolean shouldOverrideUrlLoading(WebView v, String url) {
                        handleNavigation(view, Uri.parse(url));
                        v.stopLoading();
                        mainHandler.postDelayed(v::destroy, 500);
                        return true;
                    }
                });
                WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                transport.setWebView(tempWebView);
                resultMsg.sendToTarget();
                mainHandler.postDelayed(tempWebView::destroy, 15000);
                return true;
            }
        });

        webView.setWebViewClient(new WebViewClient() {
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
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                injectBridgeScript();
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
        });

        btnLocate.setOnClickListener(v -> triggerLocate());
        btnRefresh.setOnClickListener(v -> triggerRefresh());
        btnTheme.setOnClickListener(v -> webView.evaluateJavascript(
            "document.getElementById('theme-toggle') && document.getElementById('theme-toggle').click();", null));
        btnExternal.setOnClickListener(v -> {
            String url = webView.getUrl();
            openExternal(Uri.parse(url != null ? url : START_URL));
        });
        btnRetry.setOnClickListener(v -> loadOnlineFresh());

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
        webView.loadUrl(START_URL);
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
            + "var notify=function(){if(window.WeatherNative){window.WeatherNative.onThemeChanged(document.documentElement.getAttribute('data-theme')||'dark');}};"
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

        topBar.setBackgroundColor(bg);
        topDivider.setBackgroundColor(line);
        appTitle.setTextColor(text);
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
        webView.saveState(outState);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (offlinePanel.getVisibility() == View.VISIBLE && pageLoadedOnce) {
            offlinePanel.setVisibility(View.GONE);
            return;
        }
        if (webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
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
    }
}
