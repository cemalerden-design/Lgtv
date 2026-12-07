package com.bora.iptvplayer;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.UiModeManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

/**
 * Ortak web uygulamasını (assets/index.html) tam ekran bir WebView'da açar.
 * Kumanda tuşlarını uygulamanın beklediği tuş kodlarına çevirir ve
 * filmleri/dizileri yerel oynatıcıya (PlayerActivity, ExoPlayer) yönlendirir.
 */
public class MainActivity extends Activity {
    static final int REQ_PLAY = 1;
    private WebView web;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#070A14"));
        setContentView(web);
        hideSystemBars();

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(true);
        // IPTV sunucuları CORS başlığı göndermiyor: TV'deki gibi doğrudan erişim
        s.setAllowFileAccessFromFileURLs(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setTextZoom(100);
        // Bazı sunucular WebView kimliğini ("; wv") reddediyor: normal Chrome kimliği kullan
        s.setUserAgentString(s.getUserAgentString().replace("; wv", ""));

        WebView.setWebContentsDebuggingEnabled(true);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient());
        web.addJavascriptInterface(new Bridge(), "BoraAndroid");
        web.setFocusable(true);
        web.setFocusableInTouchMode(true);
        web.requestFocus();

        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        else web.loadUrl("file:///android_asset/index.html");
    }

    /** Web uygulamasının çağırdığı Android işlevleri */
    class Bridge {
        @JavascriptInterface
        public boolean isTv() {
            UiModeManager ui = (UiModeManager) getSystemService(UI_MODE_SERVICE);
            return (ui != null && ui.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION)
                    || getPackageManager().hasSystemFeature(PackageManager.FEATURE_LEANBACK);
        }

        @JavascriptInterface
        public void exit() { runOnUiThread(MainActivity.this::finish); }

        @JavascriptInterface
        public void playVod(String json) {
            runOnUiThread(() -> {
                try {
                    JSONObject o = new JSONObject(json);
                    Intent i = new Intent(MainActivity.this, PlayerActivity.class);
                    i.putExtra("url", o.getString("url"));
                    i.putExtra("title", o.optString("title"));
                    i.putExtra("key", o.optString("key"));
                    i.putExtra("pos", o.optLong("pos", 0));
                    i.putExtra("srt", o.optString("srt"));
                    i.putExtra("subLang", o.optString("subLang", "tr"));
                    i.putExtra("subLabel", o.optString("subLabel"));
                    startActivityForResult(i, REQ_PLAY);
                } catch (Exception e) {
                    js("window.BoraNativeDone && BoraNativeDone('', 0, 0, " + JSONObject.quote(String.valueOf(e.getMessage())) + ")");
                }
            });
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_PLAY || data == null) return;
        String key = data.getStringExtra("key");
        long pos = data.getLongExtra("pos", 0), dur = data.getLongExtra("dur", 0);
        String err = data.getStringExtra("error");
        js("window.BoraNativeDone && BoraNativeDone(" + JSONObject.quote(key == null ? "" : key) + "," + pos + "," + dur + ","
                + (err == null ? "null" : JSONObject.quote(err)) + ")");
    }

    private void js(String code) { web.evaluateJavascript(code, null); }

    private void sendKey(int code) {
        js("document.dispatchEvent(new KeyboardEvent('keydown',{keyCode:" + code + ",bubbles:true}))");
    }

    /** Android kumanda tuşu → uygulamanın beklediği (LG ile aynı) tuş kodu */
    private static int mapKey(int k) {
        switch (k) {
            case KeyEvent.KEYCODE_BACK: return 461;
            case KeyEvent.KEYCODE_DPAD_CENTER: return 13;
            case KeyEvent.KEYCODE_PROG_RED: return 403;
            case KeyEvent.KEYCODE_PROG_GREEN: return 404;
            case KeyEvent.KEYCODE_PROG_YELLOW: return 405;
            case KeyEvent.KEYCODE_PROG_BLUE: return 406;
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE: return 10252;
            case KeyEvent.KEYCODE_MEDIA_PLAY: return 415;
            case KeyEvent.KEYCODE_MEDIA_PAUSE: return 19;
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD: return 417;
            case KeyEvent.KEYCODE_MEDIA_REWIND: return 412;
            case KeyEvent.KEYCODE_CHANNEL_UP: return 33;
            case KeyEvent.KEYCODE_CHANNEL_DOWN: return 34;
            case KeyEvent.KEYCODE_INFO: return 457;
            case KeyEvent.KEYCODE_GUIDE: return 406;
            default: return 0;
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int m = mapKey(e.getKeyCode());
        if (m != 0) {
            if (e.getAction() == KeyEvent.ACTION_DOWN) sendKey(m);
            return true;
        }
        return super.dispatchKeyEvent(e);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }

    @SuppressWarnings("deprecation")
    private void hideSystemBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) {
                c.hide(WindowInsets.Type.systemBars());
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onPause() {
        super.onPause();
        web.onPause();   // canlı yayın arkada çalmaya devam etmesin
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
