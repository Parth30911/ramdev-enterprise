package com.ramdev.enterprise;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.provider.MediaStore;
import android.webkit.WebResourceError;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.widget.Toast;
import java.io.OutputStream;
import android.print.PrintManager;
import android.util.Base64;
import android.content.Context;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

// The app is the website inside a full-screen window, so every update
// to the website shows in the app at once, with no new APK needed.
public class MainActivity extends Activity {
    static final String APP_URL = "https://parth30911.github.io/ramdev-enterprise/";
    static final String APP_HOST = "parth30911.github.io";
    private WebView web;
    private ValueCallback<Uri[]> fileCallback;
    private String pendingText;
    private byte[] pendingBytes;
    private Uri cameraUri;

    // Lets the web page save a file (Excel/CSV report): the phone asks where to save it.
    public class Bridge {
        @JavascriptInterface
        public void saveFileBase64(String name, String mime, String b64) {
            pendingBytes = Base64.decode(b64, Base64.DEFAULT);
            pendingText = null;
            ask(name, mime);
        }
        @JavascriptInterface
        public void print() {
            runOnUiThread(() -> {
                PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                pm.print("Ramdev report", web.createPrintDocumentAdapter("Ramdev report"), null);
            });
        }
        @JavascriptInterface
        public void saveFile(String name, String mime, String text) {
            pendingText = text;
            pendingBytes = null;
            ask(name, mime);
        }
        private void ask(String name, String mime) {
            Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType(mime);
            i.putExtra(Intent.EXTRA_TITLE, name);
            runOnUiThread(() -> startActivityForResult(i, 8));
        }
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        web.addJavascriptInterface(new Bridge(), "AndroidApp");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (APP_HOST.equals(u.getHost())) return false;
                // WhatsApp and other links open in their own app
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { }
                return true;
            }
            @Override
            public void onReceivedError(WebView v, WebResourceRequest req, WebResourceError err) {
                if (req.isForMainFrame()) v.loadDataWithBaseURL(null,
                    "<html><body style='font-family:sans-serif;padding:40px;text-align:center;background:#F7F5F0'>"
                    + "<h2 style='color:#0F5C55'>Ramdev Enterprise</h2><p>Internet nahi hai.<br>Internet chalu karke dobara try karein.</p>"
                    + "<p><a href='" + APP_URL + "' style='display:inline-block;padding:14px 28px;background:#0F5C55;color:#fff;border-radius:12px;text-decoration:none'>Dobara try karein</a></p></body></html>",
                    "text/html", "UTF-8", null);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                // Offer the camera and the gallery together
                Intent pick = p.createIntent();
                Intent chooser = Intent.createChooser(pick, "Photo");
                cameraUri = null;
                try {
                    ContentValues cv = new ContentValues();
                    cv.put(MediaStore.Images.Media.DISPLAY_NAME, "ramdev_" + System.currentTimeMillis() + ".jpg");
                    cv.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
                    cameraUri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, cv);
                    if (cameraUri != null) {
                        Intent cam = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                        cam.putExtra(MediaStore.EXTRA_OUTPUT, cameraUri);
                        cam.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                        chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[]{cam});
                    }
                } catch (Exception e) { cameraUri = null; }
                try { startActivityForResult(chooser, 7); } catch (Exception e) { fileCallback = null; return false; }
                return true;
            }
        });
        if (state != null) web.restoreState(state); else web.loadUrl(APP_URL);
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code == 7 && fileCallback != null) {
            Uri[] res = WebChromeClient.FileChooserParams.parseResult(result, data);
            if (res == null && result == RESULT_OK && cameraUri != null) res = new Uri[]{cameraUri};
            fileCallback.onReceiveValue(res);
            fileCallback = null;
        }
        if (code == 8 && result == RESULT_OK && data != null && data.getData() != null && (pendingText != null || pendingBytes != null)) {
            try (OutputStream os = getContentResolver().openOutputStream(data.getData())) {
                os.write(pendingBytes != null ? pendingBytes : pendingText.getBytes("UTF-8"));
                Toast.makeText(this, "Saved", Toast.LENGTH_SHORT).show();
            } catch (Exception e) {
                Toast.makeText(this, "Could not save", Toast.LENGTH_SHORT).show();
            }
            pendingText = null;
            pendingBytes = null;
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }

    @Override
    public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
}
