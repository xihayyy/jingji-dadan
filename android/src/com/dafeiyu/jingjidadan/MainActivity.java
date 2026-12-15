package com.dafeiyu.jingjidadan;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.pm.PackageManager;
import android.content.pm.PackageInfo;
import android.content.pm.Signature;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Display;
import android.view.Gravity;
import android.view.ViewGroup;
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
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.reflect.Method;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.Charset;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.util.Map;
import java.util.TimeZone;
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
    private static final int REQ_NOTIFICATION = 1004;
    private static final String ORDER_CHANNEL_ID = "orders";
    private static final String UPDATE_API = API_BASE_URL + "/api/version";
    private static final String APP_CHALLENGE_API = API_BASE_URL + "/api/app/challenge";
    private static final String APP_VERIFY_API = API_BASE_URL + "/api/app/verify";
    private static final String APP_APPEAL_API = API_BASE_URL + "/api/app/appeal";
    private static final String OFFICIAL_OPEN_URL = API_BASE_URL + "/open";
    private static final String USER_AGENT = "JingjiDadan/2.4";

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
    private FrameLayout appRoot;
    private ScrollView verifyScroll;
    private LinearLayout verifyRoot;
    private TextView verifyStatusView;
    private TextView verifyBanView;
    private TextView verifyAppealStateView;
    private EditText verifyContactInput;
    private EditText verifyNoteInput;
    private Button verifyAppealButton;
    private Button verifyRetryButton;
    private Button verifyDownloadButton;
    private volatile String appToken = "";
    private volatile String appRequestKey = "";
    private volatile boolean appVerified = false;
    private volatile boolean verificationRunning = false;
    private String officialDownloadUrl = OFFICIAL_OPEN_URL;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applySystemBars();
        nativePrefs = getSharedPreferences("jingji_native", MODE_PRIVATE);
        performanceMode = nativePrefs.getString("performance_mode", "balanced");
        ensureOrderNotificationChannel();

        collectDisplayInfo();
        applyPerformanceMode();
        appRoot = new FrameLayout(this);
        appRoot.setBackgroundColor(Color.parseColor("#F6F1E7"));
        setContentView(appRoot);
        buildVerificationView();
        appRoot.addView(verifyScroll);
        startAppVerification();
    }

    private void buildVerificationView() {
        verifyScroll = new ScrollView(this);
        verifyScroll.setFillViewport(true);
        verifyScroll.setVerticalScrollBarEnabled(false);
        verifyScroll.setOverScrollMode(View.OVER_SCROLL_NEVER);
        verifyScroll.setBackgroundColor(Color.parseColor("#F6F1E7"));

        verifyRoot = new LinearLayout(this);
        verifyRoot.setOrientation(LinearLayout.VERTICAL);
        verifyRoot.setGravity(Gravity.CENTER);
        verifyRoot.setBackgroundColor(Color.parseColor("#F6F1E7"));
        int pad = dp(24);
        verifyRoot.setPadding(pad, pad, pad, pad);
        verifyScroll.addView(verifyRoot, new ScrollView.LayoutParams(
                ScrollView.LayoutParams.MATCH_PARENT, ScrollView.LayoutParams.WRAP_CONTENT));

        TextView brand = new TextView(this);
        brand.setText("玉城");
        brand.setTextColor(Color.parseColor("#17352C"));
        brand.setTextSize(24);
        brand.setTypeface(Typeface.DEFAULT_BOLD);
        brand.setGravity(Gravity.CENTER);
        verifyRoot.addView(brand);

        TextView subtitle = new TextView(this);
        subtitle.setText("官方完整性校验");
        subtitle.setTextColor(Color.parseColor("#6B8076"));
        subtitle.setTextSize(13);
        subtitle.setGravity(Gravity.CENTER);
        subtitle.setPadding(0, dp(6), 0, dp(26));
        verifyRoot.addView(subtitle);

        verifyStatusView = new TextView(this);
        verifyStatusView.setText("正在验证官方版本…");
        verifyStatusView.setTextColor(Color.parseColor("#17352C"));
        verifyStatusView.setTextSize(15);
        verifyStatusView.setGravity(Gravity.CENTER);
        verifyStatusView.setLineSpacing(dp(4), 1f);
        verifyRoot.addView(verifyStatusView);

        verifyBanView = new TextView(this);
        verifyBanView.setTextColor(Color.parseColor("#8A2F2A"));
        verifyBanView.setTextSize(14);
        verifyBanView.setGravity(Gravity.CENTER);
        verifyBanView.setLineSpacing(dp(4), 1f);
        verifyBanView.setVisibility(View.GONE);
        LinearLayout.LayoutParams banParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        banParams.topMargin = dp(18);
        verifyRoot.addView(verifyBanView, banParams);

        verifyAppealStateView = new TextView(this);
        verifyAppealStateView.setTextColor(Color.parseColor("#536B62"));
        verifyAppealStateView.setTextSize(13);
        verifyAppealStateView.setGravity(Gravity.CENTER);
        verifyAppealStateView.setVisibility(View.GONE);
        LinearLayout.LayoutParams appealStateParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        appealStateParams.topMargin = dp(10);
        verifyRoot.addView(verifyAppealStateView, appealStateParams);

        verifyContactInput = new EditText(this);
        verifyContactInput.setHint("微信号 / 手机号 / 邮箱");
        verifyContactInput.setSingleLine(true);
        verifyContactInput.setTextSize(14);
        verifyContactInput.setTextColor(Color.parseColor("#17352C"));
        verifyContactInput.setHintTextColor(Color.parseColor("#93A59D"));
        verifyContactInput.setBackgroundColor(Color.WHITE);
        verifyContactInput.setPadding(dp(12), dp(10), dp(12), dp(10));
        verifyContactInput.setVisibility(View.GONE);
        LinearLayout.LayoutParams contactParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        contactParams.topMargin = dp(14);
        verifyRoot.addView(verifyContactInput, contactParams);

        verifyNoteInput = new EditText(this);
        verifyNoteInput.setHint("请说明需要解除的原因（至少 5 个字）");
        verifyNoteInput.setTextSize(14);
        verifyNoteInput.setMaxLines(3);
        verifyNoteInput.setTextColor(Color.parseColor("#17352C"));
        verifyNoteInput.setHintTextColor(Color.parseColor("#93A59D"));
        verifyNoteInput.setBackgroundColor(Color.WHITE);
        verifyNoteInput.setPadding(dp(12), dp(10), dp(12), dp(10));
        verifyNoteInput.setVisibility(View.GONE);
        LinearLayout.LayoutParams noteParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, dp(76));
        noteParams.topMargin = dp(8);
        verifyRoot.addView(verifyNoteInput, noteParams);

        verifyAppealButton = new Button(this);
        verifyAppealButton.setText("提交解除申请");
        verifyAppealButton.setAllCaps(false);
        verifyAppealButton.setTextColor(Color.WHITE);
        verifyAppealButton.setBackgroundColor(Color.parseColor("#8A2F2A"));
        verifyAppealButton.setMinHeight(dp(44));
        verifyAppealButton.setEnabled(false);
        verifyAppealButton.setVisibility(View.GONE);
        verifyAppealButton.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View view) {
                submitAppeal();
            }
        });
        LinearLayout.LayoutParams appealParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        appealParams.topMargin = dp(12);
        verifyRoot.addView(verifyAppealButton, appealParams);

        verifyRetryButton = new Button(this);
        verifyRetryButton.setText("重新验证");
        verifyRetryButton.setAllCaps(false);
        verifyRetryButton.setTextColor(Color.WHITE);
        verifyRetryButton.setBackgroundColor(Color.parseColor("#1F5C4A"));
        verifyRetryButton.setMinHeight(dp(46));
        verifyRetryButton.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View view) {
                startAppVerification();
            }
        });
        LinearLayout.LayoutParams retryParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        retryParams.topMargin = dp(18);
        verifyRoot.addView(verifyRetryButton, retryParams);

        verifyDownloadButton = new Button(this);
        verifyDownloadButton.setText("下载官方版本");
        verifyDownloadButton.setAllCaps(false);
        verifyDownloadButton.setTextColor(Color.parseColor("#1F5C4A"));
        verifyDownloadButton.setBackgroundColor(Color.TRANSPARENT);
        verifyDownloadButton.setMinHeight(dp(44));
        verifyDownloadButton.setVisibility(View.GONE);
        verifyDownloadButton.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View view) {
                launchExternalBrowser(officialDownloadUrl);
            }
        });
        LinearLayout.LayoutParams downloadParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        downloadParams.topMargin = dp(8);
        verifyRoot.addView(verifyDownloadButton, downloadParams);

        TextView footer = new TextView(this);
        footer.setText("校验失败时不能继续使用");
        footer.setTextColor(Color.parseColor("#8A9A91"));
        footer.setTextSize(11);
        footer.setGravity(Gravity.CENTER);
        footer.setPadding(0, dp(18), 0, 0);
        verifyRoot.addView(footer);
    }

    private int dp(int value) {
        return Math.round(getResources().getDisplayMetrics().density * value);
    }

    private void discardWebView() {
        if (webView == null) return;
        ViewGroup parent = (ViewGroup) webView.getParent();
        if (parent != null) parent.removeView(webView);
        try {
            webView.removeJavascriptInterface("__native");
            webView.stopLoading();
            webView.destroy();
        } catch (Exception ignored) {
        }
        webView = null;
    }

    private void showWebView() {
        discardWebView();
        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#F6F4EE"));
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebView.setWebContentsDebuggingEnabled(false);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setSaveFormData(false);
        settings.setGeolocationEnabled(false);
        settings.setTextZoom(100);
        settings.setUserAgentString(USER_AGENT);
        if (Build.VERSION.SDK_INT >= 21) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        }

        webView.addJavascriptInterface(new Bridge(), "__native");
        webView.setWebViewClient(new LocalClient());
        webView.setWebChromeClient(new LocalChromeClient());
        appRoot.removeAllViews();
        appRoot.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        webView.loadUrl(START_URL);
    }

    private void startAppVerification() {
        if (appRoot == null || verificationRunning) return;
        verificationRunning = true;
        appVerified = false;
        appToken = "";
        appRequestKey = "";
        officialDownloadUrl = OFFICIAL_OPEN_URL;
        discardWebView();
        appRoot.removeAllViews();
        appRoot.addView(verifyScroll);
        verifyStatusView.setText("正在验证官方版本…");
        hideBanUi();
        verifyRetryButton.setEnabled(false);
        verifyDownloadButton.setVisibility(View.GONE);
        Thread thread = new Thread(new Runnable() {
            @Override
            public void run() {
                verifyOnServer();
            }
        }, "jingji-app-verify");
        thread.start();
    }

    private void hideBanUi() {
        if (verifyBanView != null) verifyBanView.setVisibility(View.GONE);
        if (verifyAppealStateView != null) verifyAppealStateView.setVisibility(View.GONE);
        if (verifyContactInput != null) verifyContactInput.setVisibility(View.GONE);
        if (verifyNoteInput != null) verifyNoteInput.setVisibility(View.GONE);
        if (verifyAppealButton != null) {
            verifyAppealButton.setVisibility(View.GONE);
            verifyAppealButton.setEnabled(false);
            verifyAppealButton.setText("提交解除申请");
        }
    }

    private void showBanUi(final JSONObject ban, final String appealNotice) {
        if (verifyBanView == null) return;
        String until = formatUtcTime(ban.optString("bannedUntil", ""));
        String reason = ban.optString("banReason", "");
        StringBuilder details = new StringBuilder();
        details.append("该设备已被封禁 24 小时");
        if (until.length() > 0) details.append("\n结束时间：").append(until);
        if (reason.length() > 0) details.append("\n原因：").append(reason);
        verifyBanView.setText(details.toString());
        verifyBanView.setVisibility(View.VISIBLE);
        verifyAppealStateView.setVisibility(View.VISIBLE);
        if (appealNotice != null && appealNotice.length() > 0) {
            verifyAppealStateView.setText(appealNotice);
        } else {
            String status = ban.optString("appealStatus", "none");
            if ("pending".equals(status)) verifyAppealStateView.setText("解除申请已提交，等待管理员处理。");
            else if ("rejected".equals(status)) verifyAppealStateView.setText("解除申请未通过，可补充说明后重新提交。");
            else verifyAppealStateView.setText("如为误判，可填写联系方式后提交解除申请。");
        }
        verifyContactInput.setVisibility(View.VISIBLE);
        verifyNoteInput.setVisibility(View.VISIBLE);
        verifyAppealButton.setVisibility(View.VISIBLE);
        verifyAppealButton.setEnabled(true);
    }

    private String formatUtcTime(String iso) {
        if (iso == null || iso.length() == 0) return "";
        try {
            java.text.SimpleDateFormat parser = new java.text.SimpleDateFormat(
                    "yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US);
            parser.setTimeZone(TimeZone.getTimeZone("UTC"));
            Date date = parser.parse(iso);
            java.text.SimpleDateFormat out = new java.text.SimpleDateFormat(
                    "yyyy-MM-dd HH:mm", Locale.CHINA);
            out.setTimeZone(TimeZone.getDefault());
            return date == null ? iso : out.format(date);
        } catch (Exception err) {
            return iso;
        }
    }

    private void submitAppeal() {
        final String contact = verifyContactInput == null ? "" : verifyContactInput.getText().toString().trim();
        final String note = verifyNoteInput == null ? "" : verifyNoteInput.getText().toString().trim();
        if (contact.length() < 3) {
            Toast.makeText(this, "请填写有效的联系方式", Toast.LENGTH_SHORT).show();
            return;
        }
        if (note.length() < 5) {
            Toast.makeText(this, "请说明需要解除的原因", Toast.LENGTH_SHORT).show();
            return;
        }
        if (verifyAppealButton != null) {
            verifyAppealButton.setEnabled(false);
            verifyAppealButton.setText("正在提交…");
        }
        if (verifyAppealStateView != null) {
            verifyAppealStateView.setVisibility(View.VISIBLE);
            verifyAppealStateView.setText("正在提交解除申请…");
        }
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    JSONObject body = new JSONObject();
                    body.put("deviceId", deviceIdValue());
                    body.put("contact", contact);
                    body.put("note", note);
                    HttpResult response = httpJson(APP_APPEAL_API, "POST", body, 15000);
                    JSONObject payload = parseJsonObject(response.body);
                    if (response.status < 200 || response.status >= 300) {
                        throw new Exception(payload.optString("error", "提交失败，请稍后重试"));
                    }
                    final String submittedAt = formatUtcTime(payload.optString("submittedAt", ""));
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            if (verifyAppealButton != null) {
                                verifyAppealButton.setEnabled(true);
                                verifyAppealButton.setText("重新提交解除申请");
                            }
                            if (verifyAppealStateView != null) {
                                verifyAppealStateView.setText("已提交，等待管理员处理" +
                                        (submittedAt.length() > 0 ? "（" + submittedAt + "）" : ""));
                            }
                            Toast.makeText(MainActivity.this, "解除申请已提交", Toast.LENGTH_SHORT).show();
                        }
                    });
                } catch (final Exception err) {
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            if (verifyAppealButton != null) {
                                verifyAppealButton.setEnabled(true);
                                verifyAppealButton.setText("提交解除申请");
                            }
                            if (verifyAppealStateView != null) {
                                verifyAppealStateView.setText(err.getMessage() == null ?
                                        "提交失败，请稍后重试" : err.getMessage());
                            }
                        }
                    });
                }
            }
        }, "jingji-app-appeal").start();
    }

    private void verifyOnServer() {
        try {
            String deviceId = deviceIdValue();
            JSONObject challengeBody = new JSONObject();
            challengeBody.put("deviceId", deviceId);
            HttpResult challengeResponse = httpJson(APP_CHALLENGE_API, "POST", challengeBody, 15000);
            if (challengeResponse.status < 200 || challengeResponse.status >= 300) {
                JSONObject payload = parseJsonObject(challengeResponse.body);
                throw new GuardFailure(
                        payload.optString("error", "官方校验服务暂不可用，请稍后重试"),
                        payload.optString("code", ""),
                        payload.optJSONObject("appRelease"),
                        payload.optJSONObject("appBan"));
            }
            JSONObject challenge = new JSONObject(challengeResponse.body);
            String challengeId = challenge.optString("challengeId", "");
            String challengeValue = challenge.optString("challenge", "");
            JSONObject release = challenge.optJSONObject("appRelease");
            if (challengeId.length() == 0 || challengeValue.length() == 0) {
                throw new GuardFailure("官方校验响应不完整，请稍后重试", "", release);
            }

            PackageInfo packageInfo = getPackageManager().getPackageInfo(
                    getPackageName(), PackageManager.GET_SIGNATURES);
            Signature[] signatures = packageInfo.signatures;
            if (signatures == null || signatures.length == 0) {
                throw new GuardFailure("无法读取安装包签名，请重新安装官方版本", "app_native_unavailable", release);
            }
            String certSha256 = sha256Hex(signatures[0].toByteArray());
            int versionCode = packageInfo.versionCode;
            String apkPath = getApplicationInfo().sourceDir;
            String nativeResult;
            try {
                nativeResult = AppGuard.nativeProof(
                        apkPath, challengeId, challengeValue, deviceId,
                        getPackageName(), versionCode, certSha256);
            } catch (Throwable err) {
                throw new GuardFailure("原生完整性校验不可用，请重新安装官方版本", "app_native_unavailable", release);
            }
            if (nativeResult == null || nativeResult.length() != 129 || nativeResult.charAt(64) != '|') {
                throw new GuardFailure("安装包完整性校验失败，已拒绝进入", "app_integrity_failed", release);
            }
            String apkSha256 = nativeResult.substring(0, 64);
            String proof = nativeResult.substring(65);

            JSONObject verifyBody = new JSONObject();
            verifyBody.put("challengeId", challengeId);
            verifyBody.put("challenge", challengeValue);
            verifyBody.put("packageName", getPackageName());
            verifyBody.put("versionCode", versionCode);
            verifyBody.put("apkSha256", apkSha256);
            verifyBody.put("certSha256", certSha256);
            verifyBody.put("deviceId", deviceId);
            verifyBody.put("proof", proof);
            HttpResult verifyResponse = httpJson(APP_VERIFY_API, "POST", verifyBody, 20000);
            if (verifyResponse.status < 200 || verifyResponse.status >= 300) {
                JSONObject payload = parseJsonObject(verifyResponse.body);
                throw new GuardFailure(
                        payload.optString("error", "官方版本校验失败，请重新安装官方版本"),
                        payload.optString("code", ""),
                        payload.optJSONObject("appRelease"),
                        payload.optJSONObject("appBan"));
            }
            JSONObject result = new JSONObject(verifyResponse.body);
            String token = result.optString("token", "");
            if (token.length() < 32) {
                throw new GuardFailure("官方校验响应不完整，请稍后重试", "", release);
            }
            appToken = token;
            appRequestKey = result.optString("requestKey", "");
            appVerified = true;
            verificationRunning = false;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (isFinishing() || isDestroyed()) return;
                    showWebView();
                }
            });
        } catch (GuardFailure err) {
            finishVerificationFailure(err.getMessage(), err.release, err.appBan);
        } catch (Throwable err) {
            finishVerificationFailure("无法连接官方验证服务器，请检查网络后重试", null, null);
        }
    }

    private void finishVerificationFailure(String message, JSONObject release, JSONObject ban) {
        verificationRunning = false;
        appVerified = false;
        appToken = "";
        appRequestKey = "";
        final String safeMessage = message == null || message.length() == 0
                ? "官方版本校验失败，请重新安装官方版本" : message;
        final String downloadUrl = releaseDownloadUrl(release);
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (verifyStatusView == null) return;
                officialDownloadUrl = downloadUrl;
                if (ban != null) {
                    verifyStatusView.setText(safeMessage);
                    showBanUi(ban, "");
                } else {
                    hideBanUi();
                    verifyStatusView.setText("校验未通过，无法继续使用。\n" + safeMessage);
                }
                verifyRetryButton.setEnabled(true);
                verifyDownloadButton.setVisibility(View.VISIBLE);
            }
        });
    }

    private String releaseDownloadUrl(JSONObject release) {
        String url = release == null ? "" : release.optString("apkUrl", "").trim();
        if (url.startsWith("/")) url = API_BASE_URL + url;
        if (url.startsWith("https://") && isAllowedApkUrl(url)) return url;
        return OFFICIAL_OPEN_URL;
    }

    private JSONObject parseJsonObject(String text) {
        try {
            return text == null || text.length() == 0 ? new JSONObject() : new JSONObject(text);
        } catch (Exception err) {
            return new JSONObject();
        }
    }

    private String sha256Hex(byte[] data) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        byte[] raw = digest.digest(data);
        StringBuilder builder = new StringBuilder();
        for (byte item : raw) builder.append(String.format("%02x", item & 0xff));
        return builder.toString();
    }

    private String hmacHex(String key, String text) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(key.getBytes("UTF-8"), "HmacSHA256"));
        byte[] raw = mac.doFinal(text.getBytes("UTF-8"));
        StringBuilder builder = new StringBuilder();
        for (byte item : raw) builder.append(String.format("%02x", item & 0xff));
        return builder.toString();
    }

    private HttpResult httpJson(String endpoint, String method, JSONObject body, int readTimeout) throws Exception {
        HttpURLConnection connection = null;
        try {
            URL url = new URL(endpoint);
            connection = (HttpURLConnection) url.openConnection();
            connection.setRequestMethod(method);
            connection.setConnectTimeout(12000);
            connection.setReadTimeout(readTimeout);
            connection.setUseCaches(false);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("User-Agent", USER_AGENT);
            if (body != null) {
                byte[] bytes = body.toString().getBytes("UTF-8");
                connection.setDoOutput(true);
                connection.setFixedLengthStreamingMode(bytes.length);
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                OutputStream output = connection.getOutputStream();
                try {
                    output.write(bytes);
                    output.flush();
                } finally {
                    output.close();
                }
            }
            int status = connection.getResponseCode();
            InputStream stream = status >= 200 && status < 300
                    ? connection.getInputStream() : connection.getErrorStream();
            return new HttpResult(status, readText(stream, 512 * 1024));
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private String deviceIdValue() {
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

    private static class HttpResult {
        final int status;
        final String body;

        HttpResult(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    private static class GuardFailure extends Exception {
        final String code;
        final JSONObject release;
        final JSONObject appBan;

        GuardFailure(String message, String code, JSONObject release) {
            this(message, code, release, null);
        }

        GuardFailure(String message, String code, JSONObject release, JSONObject appBan) {
            super(message);
            this.code = code;
            this.release = release;
            this.appBan = appBan;
        }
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
            if (!nativePrefs.getBoolean("notification_permission_asked", false)) {
                nativePrefs.edit().putBoolean("notification_permission_asked", true).apply();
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
                    .setContentTitle(title == null || title.length() == 0 ? "玉城" : title)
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
        public String apiBase() {
            return API_BASE_URL;
        }

        @JavascriptInterface
        public String deviceId() {
            return deviceIdValue();
        }

        @JavascriptInterface
        public String appToken() {
            return appVerified ? appToken : "";
        }

        @JavascriptInterface
        public String signRequest(String method, String url, String body) {
            if (!appVerified || appToken == null || appToken.length() < 32 ||
                    appRequestKey == null || appRequestKey.length() < 64) {
                return "";
            }
            try {
                long timestamp = System.currentTimeMillis() / 1000L;
                byte[] nonceBytes = new byte[16];
                new SecureRandom().nextBytes(nonceBytes);
                StringBuilder nonce = new StringBuilder();
                for (byte item : nonceBytes) nonce.append(String.format("%02x", item & 0xff));
                String bodyText = body == null ? "" : body;
                String canonical = String.valueOf(method).toUpperCase(Locale.US) + "\n" +
                        String.valueOf(url) + "\n" +
                        sha256Hex(bodyText.getBytes("UTF-8")) + "\n" +
                        timestamp + "\n" + nonce;
                return appToken + "|" + timestamp + "|" + nonce + "|" +
                        hmacHex(appRequestKey, canonical);
            } catch (Exception err) {
                return "";
            }
        }

        @JavascriptInterface
        public void retryAppVerify() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    startAppVerification();
                }
            });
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
                        startActivity(Intent.createChooser(intent, "分享玉城"));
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
                            fileName == null || fileName.length() == 0 ? "玉城-备份.json" : fileName);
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
            request.setDescription("玉城 更新包");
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
        if (requestCode == REQ_NOTIFICATION) {
            boolean granted = grantResults != null && grantResults.length > 0 &&
                    grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (!granted) toast("未开启通知权限，可在系统设置中开启");
            return;
        }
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
