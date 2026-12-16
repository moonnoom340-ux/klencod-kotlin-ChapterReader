// © 2026 مهند رضا — جميع الحقوق محفوظة / All rights reserved
package com.chapterreader.app

import android.app.Activity
import android.net.Uri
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
    private var pendingCallback: ValueCallback<Array<Uri>>? = null
    private var lastBack = 0L
    private var pickedUris: List<Uri> = emptyList()
    private var pendingPicked: String? = null
    private var pageReady = false

    // Picks many books at once with the system document picker (independent of the web file chooser)
    private val multiPicker =
        registerForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
            if (uris.isNullOrEmpty()) return@registerForActivityResult
            pickedUris = uris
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
                o.put("u", "/picked/$i")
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

    inner class Bridge {
        @JavascriptInterface
        fun pickBooks() {
            runOnUiThread { multiPicker.launch(arrayOf("*/*")) }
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

        web = WebView(this)
        setContentView(web)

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