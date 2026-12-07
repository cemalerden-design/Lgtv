package com.bora.iptvplayer;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.widget.TextView;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector;
import androidx.media3.ui.PlayerView;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

/**
 * Filmler ve diziler için yerel oynatıcı (Media3 ExoPlayer).
 * Donanım kod çözücüsünü kullanır; dosyadaki gömülü altyazı ve ses parçaları
 * oynatıcının kendi menüsünden seçilebilir. Uygulamanın bulduğu altyazı (SRT) da eklenir.
 */
public class PlayerActivity extends Activity {
    private ExoPlayer player;
    private PlayerView view;
    private String key;
    private String error;

    @androidx.annotation.OptIn(markerClass = androidx.media3.common.util.UnstableApi.class)
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setContentView(R.layout.activity_player);
        hideSystemBars();

        Intent in = getIntent();
        String url = in.getStringExtra("url");
        String title = in.getStringExtra("title");
        String srt = in.getStringExtra("srt");
        String subLang = in.getStringExtra("subLang");
        String subLabel = in.getStringExtra("subLabel");
        long pos = in.getLongExtra("pos", 0);
        key = in.getStringExtra("key");
        if (subLang == null || subLang.isEmpty()) subLang = "tr";

        view = findViewById(R.id.player_view);
        TextView titleView = findViewById(R.id.title);
        titleView.setText(title);
        view.setControllerVisibilityListener((PlayerView.ControllerVisibilityListener) v -> titleView.setVisibility(v));

        // Tercih edilen altyazı dili (gömülü Türkçe altyazı varsa kendiliğinden seçilir)
        DefaultTrackSelector ts = new DefaultTrackSelector(this);
        ts.setParameters(ts.buildUponParameters()
                .setPreferredTextLanguage(subLang)
                .setSelectUndeterminedTextLanguage(false));

        DefaultRenderersFactory rf = new DefaultRenderersFactory(this)
                .setEnableDecoderFallback(true)
                .setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_PREFER);

        DefaultHttpDataSource.Factory http = new DefaultHttpDataSource.Factory()
                .setUserAgent("Mozilla/5.0 (Linux; Android " + Build.VERSION.RELEASE + ") AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36")
                .setAllowCrossProtocolRedirects(true)
                .setConnectTimeoutMs(15000)
                .setReadTimeoutMs(30000);

        player = new ExoPlayer.Builder(this, rf)
                .setTrackSelector(ts)
                .setMediaSourceFactory(new DefaultMediaSourceFactory(this).setDataSourceFactory(http))
                .build();

        MediaItem.Builder item = new MediaItem.Builder()
                .setUri(url)
                .setMediaMetadata(new MediaMetadata.Builder().setTitle(title).build());

        // Uygulamanın sitelerden bulduğu altyazı
        if (srt != null && !srt.isEmpty()) {
            try {
                File f = new File(getCacheDir(), "altyazi.srt");
                try (FileOutputStream o = new FileOutputStream(f)) { o.write(srt.getBytes(StandardCharsets.UTF_8)); }
                item.setSubtitleConfigurations(Collections.singletonList(
                        new MediaItem.SubtitleConfiguration.Builder(Uri.fromFile(f))
                                .setMimeType(MimeTypes.APPLICATION_SUBRIP)
                                .setLanguage(subLang)
                                .setLabel(subLabel == null || subLabel.isEmpty() ? "Bora altyazı" : subLabel)
                                .setSelectionFlags(C.SELECTION_FLAG_DEFAULT)
                                .build()));
            } catch (Exception ignored) { }
        }

        player.addListener(new Player.Listener() {
            @Override
            public void onPlayerError(@NonNull PlaybackException e) {
                error = e.getErrorCodeName();
                Toast.makeText(PlayerActivity.this, "Oynatılamadı: " + error, Toast.LENGTH_LONG).show();
                finishWithResult();
            }

            @Override
            public void onPlaybackStateChanged(int state) {
                if (state == Player.STATE_ENDED) finishWithResult();
            }
        });

        view.setPlayer(player);
        view.setShowSubtitleButton(true);
        view.setKeepScreenOn(true);
        player.setMediaItem(item.build());
        if (pos > 0) player.seekTo(pos * 1000);
        player.setPlayWhenReady(true);
        player.prepare();
    }

    private void finishWithResult() {
        Intent r = new Intent();
        r.putExtra("key", key);
        if (player != null) {
            r.putExtra("pos", player.getCurrentPosition() / 1000);
            long d = player.getDuration();
            r.putExtra("dur", d == C.TIME_UNSET ? 0 : d / 1000);
        }
        if (error != null) r.putExtra("error", error);
        setResult(RESULT_OK, r);
        finish();
    }

    @Override
    public void onBackPressed() { finishWithResult(); }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        if (e.getKeyCode() == KeyEvent.KEYCODE_BACK) {
            if (e.getAction() == KeyEvent.ACTION_UP) finishWithResult();
            return true;
        }
        // Kumanda: oynatıcı kontrolleri görünmüyorsa herhangi bir tuş önce kontrolleri göstersin
        if (e.getAction() == KeyEvent.ACTION_DOWN && !view.isControllerFullyVisible()
                && e.getKeyCode() != KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE) {
            view.showController();
            if (e.getKeyCode() == KeyEvent.KEYCODE_DPAD_CENTER || e.getKeyCode() == KeyEvent.KEYCODE_ENTER) return true;
        }
        return view.dispatchKeyEvent(e) || super.dispatchKeyEvent(e);
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (player != null) player.pause();
    }

    @Override
    protected void onDestroy() {
        if (player != null) { player.release(); player = null; }
        super.onDestroy();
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
}
