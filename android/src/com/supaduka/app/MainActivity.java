package com.supaduka.app;

import android.app.Activity;
import android.content.*;
import android.content.pm.*;
import android.graphics.*;
import android.net.*;
import android.os.*;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;

/** Shows the shop app. The page itself keeps the shop and unsent changes on the phone (web/offline.js);
 *  this class adds what a page cannot do in an Android app: save and share PDFs, open WhatsApp, and write unsent changes to a file. */
public class MainActivity extends Activity {
  private String home; private WebView web; private View noNet; private TextView head, words; private boolean failed; private byte[] pdf; private ValueCallback<Uri[]> picture;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    boolean test;
    try {
      ApplicationInfo i = getPackageManager().getApplicationInfo(getPackageName(), PackageManager.GET_META_DATA);
      home = i.metaData.getString("home"); test = (i.flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
    } catch (PackageManager.NameNotFoundException e) { throw new RuntimeException(e); }
    if (test) WebView.setWebContentsDebuggingEnabled(true);
    FrameLayout all = new FrameLayout(this); web = new WebView(this); web.setBackgroundColor(0xFFF4F3F1);
    all.addView(web); all.addView(noNet = noInternet()); setContentView(all);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setTextZoom(100);
    web.addJavascriptInterface(new Phone(), "DukaApp");
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        if (r.getUrl().toString().startsWith(home)) return false;   // only the shop app runs in here
        outside(r.getUrl()); return true;
      }
      @Override public void onPageStarted(WebView v, String u, Bitmap f) { failed = false; }
      @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) { if (r.isForMainFrame()) { failed = true; noNet.setVisibility(View.VISIBLE); } }
      @Override public void onReceivedHttpError(WebView v, WebResourceRequest r, WebResourceResponse e) { if (r.isForMainFrame()) { failed = true; noNet.setVisibility(View.VISIBLE); } }
      @Override public void onPageFinished(WebView v, String u) { if (!failed) noNet.setVisibility(View.GONE); }
      @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { recreate(); return true; }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
        if (picture != null) picture.onReceiveValue(null);
        picture = cb;
        try {
          if (!p.isCaptureEnabled()) { startActivityForResult(p.createIntent(), 2); return true; }
          File f = new File(Receipts.dir(MainActivity.this), "camera.jpg"); f.getParentFile().mkdirs(); f.delete();
          Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, shared("camera.jpg")).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
          i.setClipData(ClipData.newRawUri("", shared("camera.jpg"))); startActivityForResult(i, 3);
        } catch (ActivityNotFoundException e) { picture = null; say("No app on this phone can do that."); return false; }
        return true;
      }
    });
    java.util.regex.Matcher m = java.util.regex.Pattern.compile("Chrome/(\\d+)").matcher(s.getUserAgentString());
    if (m.find() && Integer.parseInt(m.group(1)) < 98) { failed = true; head.setText("Update needed"); words.setText("Open the Play Store, update \"Android System WebView\" and \"Google Chrome\", then open this app again."); noNet.setVisibility(View.VISIBLE); return; }
    web.loadUrl(linkIn(getIntent()));
  }

  /** The private shop link can be opened with this app; anything else opens the shop as usual. */
  private String linkIn(Intent i) { String u = i == null ? null : i.getDataString(); return u != null && u.startsWith(home) ? u : home; }
  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); if (i.getData() != null) web.loadUrl(linkIn(i)); }
  @Override protected void onPause() { super.onPause(); web.onPause(); }
  @Override protected void onResume() { super.onResume(); web.onResume(); }
  @Override protected void onDestroy() { ((ViewGroup) web.getParent()).removeView(web); web.destroy(); super.onDestroy(); }
  @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else moveTaskToBack(true); }

  private View noInternet() {
    int p = (int) (24 * getResources().getDisplayMetrics().density);
    LinearLayout l = new LinearLayout(this); l.setOrientation(LinearLayout.VERTICAL); l.setGravity(Gravity.CENTER); l.setPadding(p, p, p, p); l.setBackgroundColor(0xFFF4F3F1); l.setClickable(true);
    TextView h = head = new TextView(this); h.setText("No internet"); h.setTextSize(24); h.setTypeface(Typeface.DEFAULT_BOLD); h.setTextColor(0xFF211A1C); h.setGravity(Gravity.CENTER);
    TextView t = words = new TextView(this); t.setText("The first time, the app needs internet to load your shop. After that it opens and sells without it."); t.setTextSize(16); t.setTextColor(0xFF211A1C); t.setGravity(Gravity.CENTER); t.setPadding(0, p / 2, 0, p);
    Button b = new Button(this); b.setText("Try again"); b.setAllCaps(false); b.setTextSize(16); b.setMinHeight(2 * p);
    b.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { recreate(); } });
    l.addView(h); l.addView(t); l.addView(b); l.setVisibility(View.GONE); return l;
  }

  private Uri shared(String n) { return new Uri.Builder().scheme("content").authority(getPackageName() + ".receipts").appendPath(n).build(); }
  private void outside(Uri u) {
    String s = String.valueOf(u.getScheme()); if (!s.equals("https") && !s.equals("tel") && !s.equals("mailto")) return;
    try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { say("No app on this phone can open that."); }
  }
  private void say(final String t) { runOnUiThread(new Runnable() { @Override public void run() { Toast.makeText(MainActivity.this, t, Toast.LENGTH_LONG).show(); } }); }
  private static void write(File f, byte[] b) throws IOException {   // whole or not at all
    File t = new File(f.getPath() + ".new");
    try (FileOutputStream o = new FileOutputStream(t)) { o.write(b); o.getFD().sync(); }
    if (!t.renameTo(f)) throw new IOException("rename");
  }

  @Override protected void onActivityResult(int q, int r, Intent d) {
    if (q == 2 || q == 3) {
      if (picture == null) return;
      boolean shot = q == 3 && r == RESULT_OK && new File(Receipts.dir(this), "camera.jpg").length() > 0;
      picture.onReceiveValue(shot ? new Uri[] { shared("camera.jpg") } : q == 2 ? WebChromeClient.FileChooserParams.parseResult(r, d) : null);
      picture = null; return;
    }
    if (q != 1 || r != RESULT_OK || d == null || d.getData() == null || pdf == null) return;
    try (OutputStream o = getContentResolver().openOutputStream(d.getData())) { o.write(pdf); say("Receipt saved"); } catch (Exception e) { say("Could not save the PDF."); }
    pdf = null;
  }

  /** What the page can call, as window.DukaApp. */
  private class Phone {
    private File kept() { return new File(getFilesDir(), "queue.json"); }
    @JavascriptInterface public synchronized boolean keep(String q) { try { write(kept(), q.getBytes("UTF-8")); return true; } catch (IOException e) { return false; } }
    @JavascriptInterface public synchronized String load() {
      File f = kept(); if (!f.exists()) return "";
      try (DataInputStream i = new DataInputStream(new FileInputStream(f))) { byte[] b = new byte[(int) f.length()]; i.readFully(b); return new String(b, "UTF-8"); } catch (IOException e) { return ""; }
    }
    /** Tells the page that this version can open the camera and the gallery. */
    @JavascriptInterface public boolean pictures() { return true; }
    @JavascriptInterface public void open(final String u) { runOnUiThread(new Runnable() { @Override public void run() { outside(Uri.parse(u)); } }); }
    @JavascriptInterface public void savePdf(final String name, String b64) {
      final byte[] b = Base64.decode(b64, Base64.DEFAULT);
      if (Build.VERSION.SDK_INT < 29) {   // older phones: the person picks the folder
        runOnUiThread(new Runnable() { @Override public void run() { pdf = b; try { startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/pdf").putExtra(Intent.EXTRA_TITLE, name), 1); } catch (ActivityNotFoundException e) { say("Could not save. Use Share the PDF."); } } });
        return;
      }
      ContentValues v = new ContentValues(); v.put("_display_name", name); v.put("mime_type", "application/pdf"); v.put("relative_path", "Download/Supa Duka"); v.put("is_pending", 1);
      ContentResolver c = getContentResolver(); Uri u = null;
      try {
        u = c.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
        try (OutputStream o = c.openOutputStream(u)) { o.write(b); }
        v.clear(); v.put("is_pending", 0); c.update(u, v, null, null); say("Saved in Downloads, Supa Duka folder");
      } catch (Exception e) { if (u != null) c.delete(u, null, null); say("Could not save the PDF. The phone may be full."); }
    }
    @JavascriptInterface public void sharePdf(String name, String b64) {
      final String n = name.replaceAll("[^A-Za-z0-9 ._-]", "");
      try {
        File d = Receipts.dir(MainActivity.this); d.mkdirs(); File[] old = d.listFiles();
        if (old != null) for (File f : old) if (f.lastModified() < System.currentTimeMillis() - 86400000L) f.delete();
        write(new File(d, n), Base64.decode(b64, Base64.DEFAULT));
      } catch (IOException e) { say("Could not share the PDF. The phone may be full."); return; }
      runOnUiThread(new Runnable() { @Override public void run() {
        Uri u = shared(n);
        Intent i = new Intent(Intent.ACTION_SEND).setType("application/pdf").putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        i.setClipData(ClipData.newRawUri(n, u)); startActivity(Intent.createChooser(i, "Share the receipt"));
      } });
    }
  }
}
