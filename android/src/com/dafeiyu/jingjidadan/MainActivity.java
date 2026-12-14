package com.dafeiyu.jingjidadan;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Display;
import android.view.WindowManager;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.Charset;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;

import org.json.JSONObject;

public class MainActivity extends Activity {

    private static final String LOCAL_HOST = "dadan.local";
    private static final String API_HOST = "jingji-dadan.go.altare.global";
    private static final String API_BASE_URL = "https://" + API_HOST;
    private static final String START_URL = "https://" + LOCAL_HOST + "/index.html";
    private static final int REQ_PICK_FILE = 1001;
    private static final int REQ_EXPORT_FILE = 1002;
    private static final int REQ_DOWNLOAD_STORAGE = 1003;
    private static final String UPDATE_API = API_BASE_URL + "/api/version";
    private static final String USER_AGENT = "JingjiDadan/1.6.0";

    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private String pendingExportContent;
    private String pendingExportName;
    private String pendingDownloadUrl;
    private String pendingDownloadName;
    private List<Integer> refreshRates = new ArrayList<Integer>();
    private int currentRefreshRate = 0;
    private String performanceMode = "balanced";
    private SharedPreferences nativePrefs;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applySystemBars();
        nativePrefs = getSharedPreferences("jingji_native", MODE_PRIVATE);
        performanceMode = nativePrefs.getString("performance_mode", "balanced");

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#F6F4EE"));
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setTextZoom(100);
        if (Build.VERSION.SDK_INT >= 21) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        }

        webView.addJavascriptInterface(new Bridge(), "__native");
        webView.setWebViewClient(new LocalClient());
        webView.setWebChromeClient(new LocalChromeClient());
        setContentView(webView);
        collectDisplayInfo();
        applyPerformanceMode();
        webView.loadUrl(START_URL);
    }

    private void applySystemBars() {
        Window window = getWindow();
        window.setStatusBarColor(Color.parseColor("#F6F4EE"));
        if (Build.VERSION.SDK_INT >= 26) {
            window.setNavigationBarColor(Color.parseColor("#FFFFFF"));
            window.getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | 0x10);
        } else {
            window.setNavigationBarColor(Color.parseColor("#0B2F28"));
            window.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        }
    }

    private class LocalClient extends WebViewClient {

        @Override
        @SuppressWarnings("deprecation")
        public WebResourceResponse shouldInterceptRequest(WebView view, String url) {
            if (isApiUrl(url)) return null;
            return localResponse(url);
        }

        @Override
        @SuppressWarnings("deprecation")
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return !isLocalUrl(url);
        }

    }

    private boolean isLocalUrl(String url) {
        if (url == null) return false;
        Uri uri = Uri.parse(url);
        return "https".equals(uri.getScheme()) && LOCAL_HOST.equals(uri.getHost());
    }

    private boolean isApiUrl(String url) {
        if (url == null) return false;
        Uri uri = Uri.parse(url);
        return "https".equals(uri.getScheme()) && API_HOST.equals(uri.getHost());
    }

    private WebResourceResponse blockedResponse() {
        byte[] body;
        try {
            body = "Blocked".getBytes("UTF-8");
        } catch (Exception err) {
            body = new byte[0];
        }
        Map<String, String> headers = new HashMap<String, String>();
        headers.put("Cache-Control", "no-store");
        return new WebResourceResponse(
                "text/plain", "utf-8", 403, "Forbidden", headers, new ByteArrayInputStream(body));
    }

    private WebResourceResponse localResponse(String url) {
        if (!isLocalUrl(url)) return blockedResponse();
        Uri uri = Uri.parse(url);
        String path = uri.getPath();
        if (path == null || path.length() == 0 || "/".equals(path)) {
            path = "/index.html";
        }
        if (path.indexOf("..") >= 0) return blockedResponse();
        String assetPath = path.startsWith("/") ? path.substring(1) : path;

        try {
            InputStream stream = getAssets().open(assetPath);
            Map<String, String> headers = new HashMap<String, String>();
            headers.put("Cache-Control", "no-store");
            return new WebResourceResponse(mimeFor(assetPath), "utf-8", 200, "OK", headers, stream);
        } catch (IOException err) {
            byte[] body;
            try {
                body = "Not found".getBytes("UTF-8");
            } catch (Exception e) {
                body = new byte[0];
            }
            Map<String, String> headers = new HashMap<String, String>();
            headers.put("Cache-Control", "no-store");
            return new WebResourceResponse(
                    "text/plain", "utf-8", 404, "Not Found", headers, new ByteArrayInputStream(body));
        }
    }

    private String mimeFor(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".js")) return "application/javascript";
        if (path.endsWith(".json")) return "application/json";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".ico")) return "image/x-icon";
        return "application/octet-stream";
    }

    private class LocalChromeClient extends WebChromeClient {

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (filePathCallback != null) {
                filePathCallback.onReceiveValue(null);
                filePathCallback = null;
            }
            filePathCallback = callback;
            Intent intent = null;
            if (params != null) {
                try {
                    intent = params.createIntent();
                } catch (Exception err) {
                    intent = null;
                }
            }
            if (intent == null) {
                intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("application/json");
            }
            try {
                startActivityForResult(Intent.createChooser(intent, "选择文件"), REQ_PICK_FILE);
                return true;
            } catch (Exception err) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                    filePathCallback = null;
                }
                Toast.makeText(MainActivity.this, "无法打开文件选择器", Toast.LENGTH_SHORT).show();
                return false;
            }
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);

        if (requestCode == REQ_PICK_FILE) {
            Uri[] results = null;
            if (resultCode == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int count = data.getClipData().getItemCount();
                    if (count > 0) {
                        results = new Uri[count];
                        for (int i = 0; i < count; i++) {
                            results[i] = data.getClipData().getItemAt(i).getUri();
                        }
                    }
                } else if (data.getData() != null) {
                    results = new Uri[] { data.getData() };
                }
            }
            if (filePathCallback != null) {
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            }
            return;
        }

        if (requestCode == REQ_EXPORT_FILE) {
            String content = pendingExportContent;
            String name = pendingExportName;
            pendingExportContent = null;
            pendingExportName = null;
            if (resultCode != RESULT_OK || data == null || data.getData() == null) {
                return;
            }
            if (content == null) return;
            OutputStream output = null;
            try {
                output = getContentResolver().openOutputStream(data.getData());
                if (output == null) throw new IOException("Empty output stream");
                output.write(content.getBytes(Charset.forName("UTF-8")));
                output.flush();
                Toast.makeText(this, "备份已保存", Toast.LENGTH_SHORT).show();
            } catch (Exception err) {
                Toast.makeText(this, "保存失败，请检查存储空间", Toast.LENGTH_SHORT).show();
            } finally {
                if (output != null) {
                    try {
                        output.close();
                    } catch (Exception ignored) {
                    }
                }
            }
        }
    }

    private void collectDisplayInfo() {
        try {
            WindowManager wm = (WindowManager) getSystemService(WINDOW_SERVICE);
            if (wm == null) return;
            Display display = wm.getDefaultDisplay();
            Display.Mode current = display.getMode();
            if (current != null) currentRefreshRate = Math.round(current.getRefreshRate());
            TreeSet<Integer> unique = new TreeSet<Integer>();
            Display.Mode[] modes = display.getSupportedModes();
            if (modes != null) {
                for (Display.Mode mode : modes) {
                    int rate = Math.round(mode.getRefreshRate());
                    if (rate >= 30 && rate <= 240) unique.add(rate);
                }
            }
            refreshRates = new ArrayList<Integer>(unique);
        } catch (Exception err) {
            refreshRates = new ArrayList<Integer>();
        }
    }

    private void applyPerformanceMode() {
        try {
            if (Build.VERSION.SDK_INT >= 24) {
                boolean sustained = "performance".equals(performanceMode);
                java.lang.reflect.Method method = getWindow().getClass()
                        .getMethod("setSustainedPerformanceMode", boolean.class);
                method.invoke(getWindow(), Boolean.valueOf(sustained));
            }
        } catch (Exception ignored) {
        }
    }

    private String performanceStateJson() {
        try {
            JSONObject obj = new JSONObject();
            org.json.JSONArray rates = new org.json.JSONArray();
            for (Integer rate : refreshRates) rates.put(rate.intValue());
            obj.put("supported", refreshRates != null && !refreshRates.isEmpty());
            obj.put("rates", rates);
            obj.put("current", currentRefreshRate);
            obj.put("mode", performanceMode);
            return obj.toString();
        } catch (Exception err) {
            return "{\"supported\":false,\"rates\":[],\"current\":0,\"mode\":\"balanced\"}";
        }
    }

    private class Bridge {
        @JavascriptInterface
        public String apiBase() {
            return API_BASE_URL;
        }

        @JavascriptInterface
        public String deviceId() {
            try {
                String raw = Settings.Secure.getString(getContentResolver(), Settings.Secure.ANDROID_ID);
                if (raw == null || raw.length() == 0) raw = "fallback:" + Build.FINGERPRINT + ":" + Build.MODEL;
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                byte[] bytes = digest.digest(("jingji-dadan:" + raw).getBytes("UTF-8"));
                StringBuilder hex = new StringBuilder();
                for (byte item : bytes) hex.append(String.format("%02x", item & 0xff));
                return "and-" + hex.toString();
            } catch (Exception err) {
                return "and-" + Build.FINGERPRINT.replaceAll("[^A-Za-z0-9_.:-]", "_");
            }
        }

        @JavascriptInterface
        public String getPerformanceState() {
            return performanceStateJson();
        }

        @JavascriptInterface
        public String getRefreshRates() {
            return performanceStateJson();
        }

        @JavascriptInterface
        public void setRefreshRate(final int rate) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        WindowManager wm = (WindowManager) getSystemService(WINDOW_SERVICE);
                        if (wm == null) { toast("当前设备不支持修改刷新率"); return; }
                        Display display = wm.getDefaultDisplay();
                        Display.Mode chosen = null;
                        Display.Mode[] modes = display.getSupportedModes();
                        if (modes != null) {
                            for (Display.Mode mode : modes) {
                                if (Math.round(mode.getRefreshRate()) == rate) {
                                    if (chosen == null || mode.getModeId() == display.getMode().getModeId()) chosen = mode;
                                }
                            }
                        }
                        if (chosen == null) { toast("当前设备不支持 " + rate + "Hz"); return; }
                        WindowManager.LayoutParams params = getWindow().getAttributes();
                        params.preferredDisplayModeId = chosen.getModeId();
                        getWindow().setAttributes(params);
                        currentRefreshRate = rate;
                    } catch (Exception err) {
                        toast("修改刷新率失败，请检查系统设置");
                    }
                }
            });
        }

        @JavascriptInterface
        public void setPerformanceMode(final String mode) {
            final String next = "performance".equals(mode) ? "performance" :
                    ("saver".equals(mode) ? "saver" : "balanced");
            performanceMode = next;
            try {
                nativePrefs.edit().putString("performance_mode", next).apply();
            } catch (Exception ignored) {
            }
            runOnUiThread(new Runnable() {
                @Override
                public void run() { applyPerformanceMode(); }
            });
        }

        @JavascriptInterface
        public void shareText(final String text) {
            if (text == null || text.length() == 0) return;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        Intent intent = new Intent(Intent.ACTION_SEND);
                        intent.setType("text/plain");
                        intent.putExtra(Intent.EXTRA_TEXT, text);
                        startActivity(Intent.createChooser(intent, "分享鲸记·打单"));
                    } catch (Exception err) {
                        toast("无法打开分享面板");
                    }
                }
            });
        }

        @JavascriptInterface
        public void exportFile(final String fileName, final String content) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (content == null) return;
                    Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("application/json");
                    intent.putExtra(Intent.EXTRA_TITLE,
                            fileName == null || fileName.length() == 0 ? "鲸记打单-备份.json" : fileName);
                    pendingExportContent = content;
                    pendingExportName = fileName;
                    try {
                        startActivityForResult(intent, REQ_EXPORT_FILE);
                    } catch (Exception err) {
                        pendingExportContent = null;
                        pendingExportName = null;
                        Toast.makeText(MainActivity.this, "无法打开保存位置", Toast.LENGTH_SHORT).show();
                    }
                }
            });
        }

        @JavascriptInterface
        public void openUrl(final String url) {
            if (!isAllowedWebUrl(url)) {
                toast("链接不安全，已阻止打开");
                return;
            }
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    launchExternalBrowser(url);
                }
            });
        }

        @JavascriptInterface
        public void checkUpdate() {
            new Thread(new Runnable() {
                @Override
                public void run() {
                    fetchLatestRelease();
                }
            }, "jingji-update-check").start();
        }

        @JavascriptInterface
        public void downloadApk(final String url, final String fileName) {
            if (!isAllowedApkUrl(url)) {
                toast("下载链接不安全，已阻止");
                return;
            }
            final String safeName = safeApkName(fileName);
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    startApkDownload(url, safeName);
                }
            });
        }
    }

    private void fetchLatestRelease() {
        JSONObject result = new JSONObject();
        HttpURLConnection connection = null;
        try {
            URL url = new URL(UPDATE_API);
            connection = (HttpURLConnection) url.openConnection();
            connection.setRequestMethod("GET");
            connection.setConnectTimeout(10000);
            connection.setReadTimeout(10000);
            connection.setUseCaches(false);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("User-Agent", USER_AGENT);
            int status = connection.getResponseCode();
            InputStream stream = status >= 200 && status < 300
                    ? connection.getInputStream() : connection.getErrorStream();
            String body = readText(stream, 512 * 1024);
            if (status >= 200 && status < 300) {
                result.put("ok", true);
                result.put("status", status);
                result.put("body", body);
            } else {
                result.put("ok", false);
                result.put("status", status);
                if (status == 404) result.put("error", "更新服务暂未发布版本");
                else if (status == 429) result.put("error", "检查太频繁，请稍后再试");
                else result.put("error", "更新服务返回 " + status);
            }
        } catch (Exception err) {
            try {
                result.put("ok", false);
                result.put("error", "检查更新失败，请检查网络后重试");
            } catch (Exception ignored) {
            }
        } finally {
            if (connection != null) connection.disconnect();
        }
        deliverUpdateResult(result);
    }

    private String readText(InputStream stream, int limit) throws IOException {
        if (stream == null) return "";
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        byte[] chunk = new byte[8192];
        int total = 0;
        int count;
        while ((count = stream.read(chunk)) != -1) {
            if (total + count > limit) {
                buffer.write(chunk, 0, Math.max(0, limit - total));
                break;
            }
            buffer.write(chunk, 0, count);
            total += count;
        }
        try {
            stream.close();
        } catch (Exception ignored) {
        }
        return buffer.toString("UTF-8");
    }

    private void deliverUpdateResult(final JSONObject result) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (webView == null) return;
                String js = "window.__onUpdateResult&&window.__onUpdateResult(" +
                        JSONObject.quote(result.toString()) + ")";
                webView.evaluateJavascript(js, null);
            }
        });
    }

    private boolean isAllowedWebUrl(String url) {
        if (url == null) return false;
        try {
            Uri uri = Uri.parse(url);
            if (!"https".equals(uri.getScheme())) return false;
            String host = uri.getHost();
            return API_HOST.equals(host) || "github.com".equals(host) || "www.github.com".equals(host) ||
                    "xihayyy.github.io".equals(host);
        } catch (Exception err) {
            return false;
        }
    }

    private boolean isAllowedApkUrl(String url) {
        if (url == null) return false;
        try {
            Uri uri = Uri.parse(url);
            if (!"https".equals(uri.getScheme())) return false;
            String host = uri.getHost();
            if (host == null) return false;
            return API_HOST.equals(host) || "github.com".equals(host) || host.endsWith(".githubusercontent.com") ||
                    "objects.githubusercontent.com".equals(host);
        } catch (Exception err) {
            return false;
        }
    }

    private String safeApkName(String fileName) {
        String name = fileName == null ? "" : fileName.trim();
        name = name.replaceAll("[\\\\/:*?\"<>|]", "_");
        if (name.length() > 80) name = name.substring(name.length() - 80);
        if (!name.toLowerCase().endsWith(".apk")) name = name + ".apk";
        if (name.length() == 0 || ".apk".equals(name)) name = "jingji-dadan-update.apk";
        return name;
    }

    private void startApkDownload(final String url, final String fileName) {
        if (Build.VERSION.SDK_INT < 29) {
            if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                pendingDownloadUrl = url;
                pendingDownloadName = fileName;
                requestPermissions(new String[] { Manifest.permission.WRITE_EXTERNAL_STORAGE }, REQ_DOWNLOAD_STORAGE);
                return;
            }
        }
        enqueueApkDownload(url, fileName);
    }

    private void enqueueApkDownload(final String url, final String fileName) {
        try {
            DownloadManager manager = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
            if (manager == null) throw new IllegalStateException("DownloadManager unavailable");
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            request.setTitle(fileName);
            request.setDescription("鲸记·打单 更新包");
            request.setMimeType("application/vnd.android.package-archive");
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setAllowedOverMetered(true);
            request.setAllowedOverRoaming(false);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);
            manager.enqueue(request);
        } catch (Exception err) {
            toast("应用内下载失败，改用浏览器下载");
            launchExternalBrowser(url);
        }
    }

    private void launchExternalBrowser(String url) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception err) {
            toast("无法打开浏览器");
        }
    }

    private void toast(String message) {
        Toast.makeText(MainActivity.this, message, Toast.LENGTH_SHORT).show();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != REQ_DOWNLOAD_STORAGE) return;
        String url = pendingDownloadUrl;
        String name = pendingDownloadName;
        pendingDownloadUrl = null;
        pendingDownloadName = null;
        boolean granted = grantResults != null && grantResults.length > 0 &&
                grantResults[0] == PackageManager.PERMISSION_GRANTED;
        if (granted && url != null) {
            enqueueApkDownload(url, name);
        } else if (url != null) {
            toast("未获得存储权限，改用浏览器下载");
            launchExternalBrowser(url);
        }
    }

    @Override
    public void onBackPressed() {
        if (webView == null) {
            finishByBack();
            return;
        }
        webView.evaluateJavascript(
                "(function(){try{return !!(window.__onBack && window.__onBack());}catch(e){return false;}})()",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if (!"true".equals(value)) {
                            finishByBack();
                        }
                    }
                });
    }

    private void finishByBack() {
        super.onBackPressed();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.removeJavascriptInterface("__native");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
