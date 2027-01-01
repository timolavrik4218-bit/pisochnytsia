package com.pisochnytsia.game;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.view.Display;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Collections;

// Гра лежить усередині застосунку, але відкривається під адресою сайту:
// тоді сервер кімнат пускає гравця, а посилання-запрошення ведуть на справжній сайт.
public class MainActivity extends Activity {
  static final String SITE = "pisochnytsia.onrender.com";

  // Закриває відкрите вікно гри. Повертає true, якщо було що закривати.
  static final String BACK =
      "(function(){var s=document.querySelector('.sheet.on');if(!s)return false;"
          + "dispatchEvent(new KeyboardEvent('keydown',{code:'Escape',key:'Escape',bubbles:true}));"
          + "if(s.classList.contains('on')){var b=s.querySelector('.x,[data-x],[id$=Close]');if(b)b.click();}return true})()";

  static final int OPEN = 1, SAVE = 2;

  WebView web;
  ValueCallback<Uri[]> chosen; // гра чекає на файли
  byte[] bytes; // файл, який гра просить зберегти

  // Сторінка бачить цей об'єкт як pisApp (src/core/files.js).
  class Bridge {
    @JavascriptInterface
    public void save(final String name, final String type, final String data) {
      runOnUiThread(new Runnable() {
        @Override
        public void run() {
          try {
            bytes = Base64.decode(data, Base64.DEFAULT);
            startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType(type.split(";")[0])
                .putExtra(Intent.EXTRA_TITLE, name), SAVE);
          } catch (Exception e) {
            failed();
          }
        }
      });
    }
  }

  void failed() {
    bytes = null;
    Toast.makeText(this, "Не вдалося зберегти файл", Toast.LENGTH_LONG).show();
  }

  // Найвища частота екрана за тієї самої чіткості: інакше багато телефонів на 90–144 Гц показують гру на 60.
  static Display.Mode fastest(Display.Mode now, Display.Mode[] all) {
    Display.Mode best = now;
    for (Display.Mode m : all)
      if (m.getPhysicalWidth() == now.getPhysicalWidth() && m.getPhysicalHeight() == now.getPhysicalHeight()
          && m.getRefreshRate() > best.getRefreshRate()) best = m;
    return best;
  }

  static String mime(String f) {
    if (f.endsWith(".html")) return "text/html";
    if (f.endsWith(".js")) return "text/javascript";
    if (f.endsWith(".css")) return "text/css";
    if (f.endsWith(".jpg")) return "image/jpeg";
    if (f.endsWith(".png")) return "image/png";
    if (f.endsWith(".mp3")) return "audio/mpeg";
    if (f.endsWith(".svg")) return "image/svg+xml";
    if (f.endsWith(".json")) return "application/json";
    if (f.endsWith(".woff2")) return "font/woff2";
    return "application/octet-stream";
  }

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    Display d = getWindowManager().getDefaultDisplay();
    WindowManager.LayoutParams p = getWindow().getAttributes();
    p.preferredDisplayModeId = fastest(d.getMode(), d.getSupportedModes()).getModeId();
    getWindow().setAttributes(p);
    web = new WebView(this);
    web.setBackgroundColor(0xff1b2430);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setTextZoom(100);
    web.addJavascriptInterface(new Bridge(), "pisApp");
    web.setWebChromeClient(new WebChromeClient() {
      @Override
      public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) {
        if (chosen != null) chosen.onReceiveValue(null);
        chosen = done;
        try {
          startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT)
              .addCategory(Intent.CATEGORY_OPENABLE)
              .setType("*/*")
              .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE), OPEN);
          return true;
        } catch (Exception e) {
          chosen = null; // немає програми, яка показує файли
          return false;
        }
      }
    });
    web.setWebViewClient(new WebViewClient() {
      @Override
      public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl();
        if (!SITE.equals(u.getHost())) return null;
        String p = u.getPath();
        String f = p == null || p.length() < 2 ? "index.html" : p.substring(1);
        try {
          String m = mime(f);
          boolean text = m.startsWith("text/") || m.endsWith("json") || m.endsWith("xml");
          return new WebResourceResponse(m, text ? "utf-8" : null, getAssets().open("game/" + f));
        } catch (IOException e) {
          return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
              Collections.<String, String>emptyMap(), new ByteArrayInputStream(new byte[0]));
        }
      }

      @Override
      public boolean shouldOverrideUrlLoading(WebView v, String url) {
        Uri u = Uri.parse(url);
        if (SITE.equals(u.getHost())) return false;
        if ("https".equals(u.getScheme()) || "http".equals(u.getScheme())) {
          try {
            startActivity(new Intent(Intent.ACTION_VIEW, u));
          } catch (Exception e) {
            // немає браузера
          }
        }
        return true;
      }
    });
    setContentView(web);
    web.loadUrl("https://" + SITE + "/");
  }

  @Override
  protected void onActivityResult(int code, int result, Intent d) {
    boolean ok = result == RESULT_OK && d != null;
    if (code == OPEN && chosen != null) {
      Uri[] got = null;
      ClipData c = ok ? d.getClipData() : null;
      if (c != null) {
        got = new Uri[c.getItemCount()];
        for (int i = 0; i < got.length; i++) got[i] = c.getItemAt(i).getUri();
      } else if (ok && d.getData() != null) got = new Uri[] {d.getData()};
      chosen.onReceiveValue(got);
      chosen = null;
    }
    if (code == SAVE) {
      if (ok && d.getData() != null && bytes != null) {
        try (OutputStream o = getContentResolver().openOutputStream(d.getData())) {
          o.write(bytes);
        } catch (Exception e) {
          failed();
        }
      }
      bytes = null;
    }
  }

  @Override
  public void onWindowFocusChanged(boolean has) {
    super.onWindowFocusChanged(has);
    if (has)
      getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
          | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
          | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
          | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
  }

  @Override
  public void onBackPressed() {
    web.evaluateJavascript(BACK, new ValueCallback<String>() {
      @Override
      public void onReceiveValue(String r) {
        if (!"true".equals(r)) moveTaskToBack(true);
      }
    });
  }

  @Override
  protected void onPause() {
    super.onPause();
    web.onPause();
    web.pauseTimers();
  }

  @Override
  protected void onResume() {
    super.onResume();
    web.resumeTimers();
    web.onResume();
  }

  @Override
  protected void onDestroy() {
    web.destroy();
    super.onDestroy();
  }
}
