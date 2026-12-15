package com.dafeiyu.jingjidadan.admin;

import android.Manifest;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.telephony.TelephonyManager;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.Toast;

import org.json.JSONObject;

import java.lang.reflect.Method;

public class MainActivity extends Activity {

    private static final String ADMIN_URL = "https://jingji-dadan.go.altare.global/admin/";
    private static final String ADMIN_HOST = "jingji-dadan.go.altare.global";

    private WebView webView;
    private ProgressBar progressBar;
    private ValueCallback<Uri[]> filePathCallback;
    private SharedPreferences prefs;
    private static final int PHONE_PERMISSION_REQUEST = 731;
    private static final int REQ_PICK_FILE = 1001;
    private static final int REQ_NOTIFICATION = 1004;
    private static final String ORDER_CHANNEL_ID = "orders";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applySystemBars();
        prefs = getSharedPreferences("admin_device", MODE_PRIVATE);
        ensureOrderNotificationChannel();

        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(Color.parseColor("#F6F4EE"));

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
        settings.setAllowContentAccess(true);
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
        try {
            settings.setUserAgentString(settings.getUserAgentString() + " JingjiDadanAdmin/1.06");
        } catch (Exception ignored) {
        }

        webView.addJavascriptInterface(new Bridge(), "__native");
        webView.setWebViewClient(new AdminClient());
        webView.setWebChromeClient(new AdminChromeClient());

        frame.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(100);
        progressBar.setVisibility(View.GONE);
        FrameLayout.LayoutParams progressParams = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, dpToPx(3), Gravity.TOP);
        frame.addView(progressBar, progressParams);

        setContentView(frame);
        webView.loadUrl(ADMIN_URL);
        requestPhonePermissionOnce();
    }

    private void requestPhonePermissionOnce() {
        if (Build.VERSION.SDK_INT < 23) return;
        if (checkSelfPermission(Manifest.permission.READ_PHONE_STATE)
                == PackageManager.PERMISSION_GRANTED) {
            return;
        }
        SharedPreferences prefs = getSharedPreferences("admin_device", MODE_PRIVATE);
        if (prefs.getBoolean("phone_permission_asked", false)) return;
        prefs.edit().putBoolean("phone_permission_asked", true).apply();
        requestPermissions(new String[]{Manifest.permission.READ_PHONE_STATE},
                PHONE_PERMISSION_REQUEST);
    }

    private String readImei(TelephonyManager manager, int slot) {
        if (manager == null) return "";
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                Method method = manager.getClass().getMethod("getImei", int.class);
                Object value = method.invoke(manager, slot);
                return value == null ? "" : String.valueOf(value);
            }
            if (slot == 0 && Build.VERSION.SDK_INT < 26) {
                String value = manager.getDeviceId();
                return value == null ? "" : value;
            }
        } catch (Exception ignored) {
        }
        return "";
    }

    private void injectDeviceIdentity() {
        if (webView == null) return;
        try {
            TelephonyManager manager = (TelephonyManager) getSystemService(Context.TELEPHONY_SERVICE);
            JSONObject device = new JSONObject();
            device.put("imei1", readImei(manager, 0));
            device.put("imei2", readImei(manager, 1));
            String model = Build.MODEL == null ? "" : Build.MODEL;
            device.put("model", model);
            webView.evaluateJavascript("window.__adminDevice=" + device.toString() + ";", null);
        } catch (Exception ignored) {
        }
    }

    private int dpToPx(int dp) {
        return Math.round(dp * getResources().getDisplayMetrics().density);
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

    private boolean isAllowedUrl(String url) {
        if (url == null) return false;
        try {
            Uri uri = Uri.parse(url);
            return "https".equals(uri.getScheme()) && ADMIN_HOST.equals(uri.getHost());
        } catch (Exception err) {
            return false;
        }
    }

    private class AdminClient extends WebViewClient {

        @Override
        @SuppressWarnings("deprecation")
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            if (isAllowedUrl(url)) return false;
            Toast.makeText(MainActivity.this, "管理端只允许访问管理后台页面", Toast.LENGTH_SHORT).show();
            return true;
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request != null && request.isForMainFrame()) {
                String detail = error != null && error.getDescription() != null
                        ? String.valueOf(error.getDescription()) : "网络请求失败";
                showErrorPage(detail);
            }
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
            if (request != null && request.isForMainFrame() && response != null &&
                    response.getStatusCode() >= 400) {
                showErrorPage("管理服务返回 HTTP " + response.getStatusCode());
            }
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            injectDeviceIdentity();
        }
    }

    private class AdminChromeClient extends WebChromeClient {
        @Override
        public void onProgressChanged(WebView view, int newProgress) {
            if (progressBar == null) return;
            progressBar.setProgress(newProgress);
            progressBar.setVisibility(newProgress >= 100 ? View.GONE : View.VISIBLE);
        }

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
                intent.setType("image/*");
            }
            try {
                startActivityForResult(Intent.createChooser(intent, "选择图片"), REQ_PICK_FILE);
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

    private void ensureOrderNotificationChannel() {
        if (Build.VERSION.SDK_INT < 26) return;
        try {
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) return;
            Class<?> channelClass = Class.forName("android.app.NotificationChannel");
            Object channel = channelClass.getConstructor(String.class, CharSequence.class, int.class)
                    .newInstance(ORDER_CHANNEL_ID, "订单通知", 3);
            Method createChannel = manager.getClass().getMethod("createNotificationChannel", channelClass);
            createChannel.invoke(manager, channel);
        } catch (Exception ignored) {
        }
    }

    private boolean notificationsEnabled() {
        if (Build.VERSION.SDK_INT >= 33) {
            return checkSelfPermission("android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    private void requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 && !notificationsEnabled()) {
            if (!prefs.getBoolean("notification_permission_asked", false)) {
                prefs.edit().putBoolean("notification_permission_asked", true).apply();
                requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, REQ_NOTIFICATION);
            }
            return;
        }
        ensureOrderNotificationChannel();
    }

    private void deliverLocalNotification(final String title, final String body, final String tag) {
        if (!notificationsEnabled()) return;
        try {
            ensureOrderNotificationChannel();
            Intent launch = new Intent(MainActivity.this, MainActivity.class);
            launch.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent pending = PendingIntent.getActivity(
                    MainActivity.this, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT);
            Notification.Builder builder = new Notification.Builder(MainActivity.this);
            builder.setSmallIcon(android.R.drawable.ic_dialog_info)
                    .setContentTitle(title == null || title.length() == 0 ? "鲸记·打单管理端" : title)
                    .setContentText(body == null ? "" : body)
                    .setStyle(new Notification.BigTextStyle().bigText(body == null ? "" : body))
                    .setAutoCancel(true)
                    .setContentIntent(pending);
            if (Build.VERSION.SDK_INT >= 26) {
                Method setChannelId = builder.getClass().getMethod("setChannelId", String.class);
                setChannelId.invoke(builder, ORDER_CHANNEL_ID);
            }
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) return;
            String safeTag = tag == null || tag.length() == 0 ? "order" : tag;
            manager.notify(safeTag, 1001, builder.build());
        } catch (Exception ignored) {
        }
    }

    private class Bridge {
        @JavascriptInterface
        public boolean notificationsEnabled() {
            return MainActivity.this.notificationsEnabled();
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    MainActivity.this.requestNotificationPermission();
                }
            });
        }

        @JavascriptInterface
        public void notifyUser(final String title, final String body, final String tag) {
            if (!notificationsEnabled()) return;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    deliverLocalNotification(title, body, tag);
                }
            });
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_PICK_FILE) return;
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
    }

    private void showErrorPage(String detail) {
        if (webView == null) return;
        if (progressBar != null) progressBar.setVisibility(View.GONE);
        String html = "<!doctype html><html lang=\"zh-CN\"><head><meta charset=\"utf-8\">" +
                "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1,viewport-fit=cover\">" +
                "<title>暂时连不上管理服务</title>" +
                "<style>" +
                "html,body{height:100%;margin:0}" +
                "body{display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;" +
                "background:#f6f4ee;color:#17211f;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif}" +
                ".card{width:100%;max-width:420px;padding:28px 22px;border:1px solid #e7e2d5;border-radius:24px;background:#fff;" +
                "box-shadow:0 18px 48px rgba(10,61,51,.1);text-align:center}" +
                ".mark{display:inline-grid;place-items:center;width:52px;height:52px;border-radius:17px;" +
                "background:linear-gradient(145deg,#d69b38,#b9822a);color:#fff;font-size:22px;font-weight:800}" +
                "h1{margin:16px 0 8px;font-size:21px}" +
                "p{margin:0 0 8px;color:#56605c;font-size:13px;line-height:1.7;overflow-wrap:anywhere}" +
                ".tip{color:#8c938d;font-size:11.5px}" +
                ".btn{display:inline-flex;align-items:center;justify-content:center;min-height:46px;margin-top:14px;padding:0 28px;" +
                "border-radius:14px;background:linear-gradient(145deg,#137965,#0a3d33);color:#fff;font-size:14px;font-weight:650;" +
                "text-decoration:none;box-shadow:0 8px 18px rgba(15,107,90,.2)}" +
                "</style></head><body><div class=\"card\">" +
                "<div class=\"mark\">管</div>" +
                "<h1>暂时连不上管理服务</h1>" +
                "<p>" + escapeHtml(detail) + "</p>" +
                "<p class=\"tip\">请检查网络，或稍后再试。</p>" +
                "<a class=\"btn\" href=\"" + ADMIN_URL + "\">重新加载</a>" +
                "</div></body></html>";
        webView.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
    }

    private String escapeHtml(String text) {
        if (text == null) return "";
        return text.replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;")
                .replace("'", "&#39;");
    }

    @Override
    public void onBackPressed() {
        if (webView == null) {
            finish();
            return;
        }
        webView.evaluateJavascript(
                "(function(){try{return !!(window.__adminBack && window.__adminBack());}catch(e){return false;}})()",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if ("true".equals(value)) return;
                        if (webView != null && webView.canGoBack()) {
                            webView.goBack();
                        } else {
                            finish();
                        }
                    }
                });
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == PHONE_PERMISSION_REQUEST) {
            injectDeviceIdentity();
        } else if (requestCode == REQ_NOTIFICATION) {
            boolean granted = grantResults != null && grantResults.length > 0 &&
                    grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (!granted) Toast.makeText(this, "未开启通知权限，可在系统设置中开启", Toast.LENGTH_SHORT).show();
        }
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
