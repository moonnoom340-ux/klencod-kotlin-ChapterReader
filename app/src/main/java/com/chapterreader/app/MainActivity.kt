// © 2026 مهند رضا — جميع الحقوق محفوظة / All rights reserved
package com.chapterreader.app

import android.app.Activity
import android.net.Uri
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

        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                val uri = request.url
                val host = uri.host ?: ""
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