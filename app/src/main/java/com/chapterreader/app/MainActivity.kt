// © 2026 مهند رضا — جميع الحقوق محفوظة / All rights reserved
package com.chapterreader.app

import android.app.Activity
import android.net.Uri
import android.graphics.Color
import android.view.Gravity
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.URLUtil
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import java.io.File
import android.provider.OpenableColumns
import android.webkit.JavascriptInterface
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import android.os.Bundle
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import java.net.HttpURLConnection
import java.net.URL
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.webkit.WebViewAssetLoader

class MainActivity : AppCompatActivity() {

    private lateinit var web: WebView
    private lateinit var root: FrameLayout
    private var siteLayout: LinearLayout? = null
    private var siteWeb: WebView? = null
    private var pendingCallback: ValueCallback<Array<Uri>>? = null
    private var lastBack = 0L
    private var pickedUris: List<Uri> = emptyList()
    private var pendingPicked: String? = null
    private var pageReady = false

    // Picks many books at once with the system document picker (independent of the web file chooser)
    private val multiPicker =
        registerForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
            if (uris.isNullOrEmpty()) return@registerForActivityResult
            val base = pickedUris.size
            pickedUris = pickedUris + uris
            val arr = JSONArray()
            uris.forEachIndexed { i, u ->
                var name = "book_$i"
                var size = 0L
                try {
                    contentResolver.query(u, null, null, null, null)?.use { c ->
                        if (c.moveToFirst()) {
                            val ni = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                            val si = c.getColumnIndex(OpenableColumns.SIZE)
                            if (ni >= 0) name = c.getString(ni) ?: name
                            if (si >= 0 && !c.isNull(si)) size = c.getLong(si)
                        }
                    }
                } catch (e: Exception) {
                    // keep defaults
                }
                val o = JSONObject()
                o.put("n", name)
                o.put("s", size)
                o.put("u", "/picked/${base + i}")
                o.put("m", contentResolver.getType(u) ?: "")
                arr.put(o)
            }
            deliverPicked(arr.toString())
        }

    private fun deliverPicked(json: String) {
        if (pageReady) {
            web.evaluateJavascript("window.onNativePicked&&window.onNativePicked($json)", null)
        } else {
            pendingPicked = json
        }
    }

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    // A small in-app browser for noor-book.com. The user signs in and downloads there as usual;
    // finished downloads are added to the library automatically.
    private fun openSiteView(url: String) {
        if (siteLayout != null) return
        val host = Uri.parse(url).host ?: ""
        if (!(host == "noor-book.com" || host.endsWith(".noor-book.com"))) return

        val layout = LinearLayout(this)
        layout.orientation = LinearLayout.VERTICAL
        layout.setBackgroundColor(Color.WHITE)

        val bar = LinearLayout(this)
        bar.orientation = LinearLayout.HORIZONTAL
        bar.gravity = Gravity.CENTER_VERTICAL
        bar.setBackgroundColor(Color.parseColor("#4F46E5"))
        bar.setPadding(dp(8), dp(4), dp(8), dp(4))

        val closeBtn = Button(this)
        closeBtn.text = "إغلاق"
        val backBtn = Button(this)
        backBtn.text = "رجوع"
        val title = TextView(this)
        title.text = "مكتبة نور · ما تحمّله يُضاف إلى كتبي"
        title.setTextColor(Color.WHITE)
        title.textSize = 13f
        title.gravity = Gravity.CENTER
        bar.addView(closeBtn)
        bar.addView(title, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        bar.addView(backBtn)

        val w = WebView(this)
        w.settings.javaScriptEnabled = true
        w.settings.domStorageEnabled = true
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(w, true)
        w.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val u = request.url
                val s = u.scheme ?: ""
                val h = u.host ?: ""
                val ok = (s == "https" || s == "http") &&
                    (h == "noor-book.com" || h.endsWith(".noor-book.com") || h == "accounts.google.com")
                return !ok
            }
        }
        w.setDownloadListener { dlUrl, userAgent, contentDisposition, mimetype, _ ->
            startSiteDownload(dlUrl, userAgent, contentDisposition, mimetype, w.url)
        }
        closeBtn.setOnClickListener { closeSiteView() }
        backBtn.setOnClickListener { if (w.canGoBack()) w.goBack() }

        layout.addView(bar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        layout.addView(w, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        root.addView(layout, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        siteLayout = layout
        siteWeb = w
        w.loadUrl(url)
    }

    private fun closeSiteView() {
        val l = siteLayout ?: return
        root.removeView(l)
        siteWeb?.destroy()
        siteLayout = null
        siteWeb = null
    }

    private fun startSiteDownload(url: String, ua: String?, cd: String?, mime: String?, referer: String?) {
        if (!(url.startsWith("http://") || url.startsWith("https://"))) {
            Toast.makeText(this, "تعذّر تحميل هذا الملف من داخل التطبيق", Toast.LENGTH_LONG).show()
            return
        }
        Toast.makeText(this, "جارٍ تحميل الكتاب…", Toast.LENGTH_LONG).show()
        Thread {
            try {
                val conn = URL(url).openConnection() as HttpURLConnection
                conn.instanceFollowRedirects = true
                conn.connectTimeout = 30000
                conn.readTimeout = 120000
                if (ua != null) conn.setRequestProperty("User-Agent", ua)
                val cookie = CookieManager.getInstance().getCookie(url)
                if (cookie != null) conn.setRequestProperty("Cookie", cookie)
                if (referer != null) conn.setRequestProperty("Referer", referer)
                val code = conn.responseCode
                if (code !in 200..299) throw Exception("http $code")
                val type = (mime ?: conn.contentType ?: "").lowercase()
                var name = URLUtil.guessFileName(url, cd, mime).removeSuffix(".bin")
                val lower = name.lowercase()
                val ext = when {
                    lower.endsWith(".pdf") || lower.endsWith(".epub") || lower.endsWith(".docx") || lower.endsWith(".txt") -> ""
                    type.contains("pdf") -> ".pdf"
                    type.contains("epub") -> ".epub"
                    type.contains("wordprocessingml") -> ".docx"
                    else -> null
                }
                if (ext == null) throw Exception("type")
                name = name.replace(Regex("[\\\\/:*?\"<>|]"), " ").trim() + ext
                val dir = File(cacheDir, "dl")
                dir.mkdirs()
                val f = File(dir, System.currentTimeMillis().toString())
                conn.inputStream.use { input -> f.outputStream().use { out -> input.copyTo(out) } }
                val finalName = name
                runOnUiThread { handleDownloaded(f, finalName, type) }
            } catch (e: Exception) {
                runOnUiThread {
                    Toast.makeText(this@MainActivity, "تعذّر تحميل الكتاب. جرّب مرة أخرى.", Toast.LENGTH_LONG).show()
                }
            }
        }.start()
    }

    private fun handleDownloaded(f: File, name: String, mime: String) {
        pickedUris = pickedUris + Uri.fromFile(f)
        val idx = pickedUris.size - 1
        val o = JSONObject()
        o.put("n", name)
        o.put("s", f.length())
        o.put("u", "/picked/$idx")
        o.put("m", mime)
        o.put("c", "site")
        val arr = JSONArray()
        arr.put(o)
        deliverPicked(arr.toString())
        Toast.makeText(this, "تمت إضافة «$name» إلى كتبي", Toast.LENGTH_LONG).show()
    }

    inner class Bridge {
        @JavascriptInterface
        fun pickBooks() {
            runOnUiThread { multiPicker.launch(arrayOf("*/*")) }
        }

        @JavascriptInterface
        fun openSite(url: String) {
            runOnUiThread { openSiteView(url) }
        }
    }

    private val picker =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val uris = if (result.resultCode == Activity.RESULT_OK) {
                WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
            } else null
            pendingCallback?.onReceiveValue(uris)
            pendingCallback = null
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        root = FrameLayout(this)
        web = WebView(this)
        root.addView(web, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        setContentView(root)

        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true

        web.addJavascriptInterface(Bridge(), "AndroidBridge")
        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
        web.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView, url: String?) {
                pageReady = true
                val pj = pendingPicked
                if (pj != null) {
                    pendingPicked = null
                    view.evaluateJavascript("window.onNativePicked&&window.onNativePicked($pj)", null)
                }
            }
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                val uri = request.url
                val host = uri.host ?: ""
                // files chosen with the multi picker are streamed straight from their content:// URIs
                if (host == "appassets.androidplatform.net" && (uri.path ?: "").startsWith("/picked/")) {
                    val idx = (uri.path ?: "").removePrefix("/picked/").toIntOrNull()
                    if (idx != null && idx >= 0 && idx < pickedUris.size) {
                        try {
                            val u = pickedUris[idx]
                            val stream = contentResolver.openInputStream(u)
                            if (stream != null) {
                                val h = HashMap<String, String>()
                                h["Access-Control-Allow-Origin"] = "*"
                                return WebResourceResponse(
                                    contentResolver.getType(u) ?: "application/octet-stream",
                                    null, 200, "OK", h, stream
                                )
                            }
                        } catch (e: Exception) {
                            // fall through to 404
                        }
                    }
                    return WebResourceResponse(
                        "text/plain", "utf-8", 404, "Not Found",
                        HashMap<String, String>(), ByteArrayInputStream(ByteArray(0))
                    )
                }
                // Internet Archive downloads: fetched natively so the page can read them (adds CORS)
                if (request.method == "GET" && (host == "archive.org" || host.endsWith(".archive.org"))) {
                    try {
                        val conn = URL(uri.toString()).openConnection() as HttpURLConnection
                        conn.instanceFollowRedirects = true
                        conn.connectTimeout = 20000
                        conn.readTimeout = 60000
                        conn.setRequestProperty("User-Agent", "ChapterReader/1.0 (Android)")
                        val code = conn.responseCode
                        val mime = (conn.contentType ?: "application/octet-stream").substringBefore(";").trim()
                        val headers = HashMap<String, String>()
                        headers["Access-Control-Allow-Origin"] = "*"
                        val len = conn.contentLengthLong
                        if (len > 0) headers["Content-Length"] = len.toString()
                        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
                        if (stream != null) {
                            return WebResourceResponse(
                                mime, null, code,
                                if (code in 200..299) "OK" else "Error",
                                headers, stream
                            )
                        }
                    } catch (e: Exception) {
                        // fall back to the normal request
                    }
                }
                return loader.shouldInterceptRequest(uri)
            }
        }

        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                view: WebView,
                callback: ValueCallback<Array<Uri>>,
                params: FileChooserParams
            ): Boolean {
                pendingCallback?.onReceiveValue(null)
                pendingCallback = callback
                return try {
                    picker.launch(params.createIntent())
                    true
                } catch (e: Exception) {
                    pendingCallback = null
                    false
                }
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val sw = siteWeb
                if (siteLayout != null) {
                    if (sw != null && sw.canGoBack()) sw.goBack() else closeSiteView()
                    return
                }
                web.evaluateJavascript(
                    "(function(){return window.goBack?window.goBack():false})()"
                ) { result ->
                    if (result != "true") {
                        val now = System.currentTimeMillis()
                        if (now - lastBack < 2000) {
                            finish()
                        } else {
                            lastBack = now
                            Toast.makeText(
                                this@MainActivity,
                                "اضغط مرة أخرى للخروج",
                                Toast.LENGTH_SHORT
                            ).show()
                        }
                    }
                }
            }
        })

        web.loadUrl("https://appassets.androidplatform.net/assets/index.html")
    }
}