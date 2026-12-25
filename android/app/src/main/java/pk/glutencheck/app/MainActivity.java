package pk.glutencheck.app;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.view.MotionEvent;
import android.view.inputmethod.InputMethodManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebChromeClient;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;

import androidx.webkit.WebViewAssetLoader;

/**
 * A deliberately tiny shell: it shows the bundled web app from the APK's own assets (works offline from the first launch)
 * and nothing else. No JavaScript bridge, no file access, no cleartext traffic, no navigation to other sites inside the app.
 */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START_URL = "https://" + HOST + "/assets/www/index.html";

    private WebView web;
    private static final int FILE_CHOOSER_REQUEST_CODE = 41;
    private static final int CAMERA_PERMISSION_REQUEST_CODE = 42;
    private ValueCallback<Uri[]> fileChooserCallback;
    private WebChromeClient.FileChooserParams pendingFileChooserParams;
    private PermissionRequest pendingCameraRequest;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .setDomain(HOST)
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        web = new WebView(this);
        setContentView(web);

        // Allow the Android soft keyboard to resize the page and ensure WebView can receive focus.
        getWindow().setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        web.setFocusable(true);
        web.setFocusableInTouchMode(true);
        web.requestFocus();
        web.setOnTouchListener((view, event) -> {
            // Let Chromium deliver touch focus to the actual HTML input. Requesting focus
            // on the WebView here steals focus from the input and can scroll the page.
            if (event.getAction() == MotionEvent.ACTION_UP) {
                // Some Android WebView builds do not request the IME reliably on the first tap.
                web.postDelayed(() -> web.evaluateJavascript(
                        "(() => { const e = document.activeElement; return !!e && (e.tagName === 'INPUT' || e.tagName === 'TEXTAREA') && !e.readOnly && !e.disabled; })()",
                        value -> {
                            if ("true".equals(value)) {
                                InputMethodManager imm = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
                                if (imm != null) {
                                    imm.showSoftInput(web, InputMethodManager.SHOW_IMPLICIT);
                                }
                            }
                        }), 120);
            }
            return false;
        });

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);          // required by the app
        s.setDomStorageEnabled(true);          // IndexedDB / saved data
        s.setAllowFileAccess(false);
        // WebView must be allowed to read the content:// URI returned by Android's image picker.
        // File-system access remains disabled.
        s.setAllowContentAccess(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setUserAgentString(s.getUserAgentString() + " GlutenFreePakistanAndroid/1");

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                // Only our bundled app origin may request camera access, and only for video capture.
                Uri origin = request.getOrigin();
                String[] resources = request.getResources();
                if (origin == null
                        || !"https".equals(origin.getScheme())
                        || !HOST.equals(origin.getHost())
                        || resources == null
                        || resources.length != 1
                        || !PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resources[0])) {
                    request.deny();
                    return;
                }

                if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                    return;
                }

                if (pendingCameraRequest != null) {
                    pendingCameraRequest.deny();
                }
                pendingCameraRequest = request;
                requestPermissions(new String[]{Manifest.permission.CAMERA}, CAMERA_PERMISSION_REQUEST_CODE);
            }

            @Override
            public void onPermissionRequestCanceled(PermissionRequest request) {
                if (pendingCameraRequest == request) {
                    pendingCameraRequest = null;
                }
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileChooserCallback != null) fileChooserCallback.onReceiveValue(null);
                fileChooserCallback = callback;
                pendingFileChooserParams = params;
                try {
                    Intent picker = params.createIntent();
                    picker.addCategory(Intent.CATEGORY_OPENABLE);
                    picker.setType("image/*");
                    picker.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivityForResult(Intent.createChooser(picker, "Choose label photo"), FILE_CHOOSER_REQUEST_CODE);
                    return true;
                } catch (ActivityNotFoundException | RuntimeException ignored) {
                    fileChooserCallback = null;
                    pendingFileChooserParams = null;
                    callback.onReceiveValue(null);
                    return false;
                }
            }
        });

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (HOST.equals(uri.getHost())) {
                    return false;               // our own pages stay inside the app
                }
                String scheme = uri.getScheme();
                if ("https".equals(scheme) || "mailto".equals(scheme)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));   // evidence links and the report e-mail open outside
                    } catch (ActivityNotFoundException ignored) {
                        // no app can handle it: do nothing
                    }
                }
                return true;                    // everything else is blocked
            }
        });

        // Android 15 draws apps edge-to-edge: keep the page clear of the system bars.
        web.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });

        if (savedInstanceState != null) {
            web.restoreState(savedInstanceState);
        } else {
            web.loadUrl(START_URL);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != CAMERA_PERMISSION_REQUEST_CODE) return;

        PermissionRequest pending = pendingCameraRequest;
        pendingCameraRequest = null;
        if (pending == null) return;

        Uri origin = pending.getOrigin();
        boolean trustedOrigin = origin != null
                && "https".equals(origin.getScheme())
                && HOST.equals(origin.getHost());
        boolean granted = grantResults.length > 0
                && grantResults[0] == PackageManager.PERMISSION_GRANTED
                && checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;

        if (trustedOrigin && granted) {
            pending.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
        } else {
            pending.deny();
        }
    }

    @Override
    protected void onDestroy() {
        if (pendingCameraRequest != null) {
            pendingCameraRequest.deny();
            pendingCameraRequest = null;
        }
        super.onDestroy();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != FILE_CHOOSER_REQUEST_CODE) return;
        Uri[] selected = null;
        if (resultCode == RESULT_OK && data != null) {
            try {
                if (pendingFileChooserParams != null) {
                    selected = pendingFileChooserParams.parseResult(resultCode, data);
                }
            } catch (RuntimeException ignored) {
                // Fall back to the common single-selection and ClipData result forms below.
            }
            if (selected == null || selected.length == 0) {
                Uri single = data.getData();
                if (single != null) {
                    selected = new Uri[]{single};
                } else if (data.getClipData() != null && data.getClipData().getItemCount() > 0) {
                    Uri clipped = data.getClipData().getItemAt(0).getUri();
                    if (clipped != null) selected = new Uri[]{clipped};
                }
            }
        }
        if (fileChooserCallback != null) {
            fileChooserCallback.onReceiveValue(selected);
            fileChooserCallback = null;
        }
        pendingFileChooserParams = null;
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        web.saveState(outState);
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) {
            web.goBack();
        } else {
            super.onBackPressed();
        }
    }
}
