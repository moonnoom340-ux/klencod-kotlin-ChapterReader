// © 2026 مهند رضا — جميع الحقوق محفوظة / All rights reserved
package com.chapterreader.app

import android.Manifest
import androidx.activity.result.IntentSenderRequest
import com.google.android.gms.auth.api.identity.AuthorizationRequest
import com.google.android.gms.auth.api.identity.AuthorizationResult
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.common.Scopes
import com.google.android.gms.common.api.Scope
import java.security.MessageDigest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.util.Base64
import androidx.core.content.ContextCompat
import androidx.documentfile.provider.DocumentFile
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
    private val prefs by lazy { getSharedPreferences("cr", MODE_PRIVATE) }
    private var bkOut: java.io.OutputStream? = null
    private var reminderPending: IntArray? = null

    private fun evalJs(js: String) {
        if (pageReady) web.evaluateJavascript(js, null)
    }

    // ---- Google account (access to the app's private folder in the user's own Google Drive) ----
    private val authLauncher =
        registerForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) { r ->
            try {
                val res = Identity.getAuthorizationClient(this).getAuthorizationResultFromIntent(r.data)
                deliverAuth(res)
            } catch (e: Exception) {
                deliverAuthError(e.message ?: "cancelled")
            }
        }

    private fun startAuth() {
        val req = AuthorizationRequest.builder()
            .setRequestedScopes(
                listOf(Scope("https://www.googleapis.com/auth/drive.appdata"), Scope(Scopes.EMAIL))
            )
            .build()
        Identity.getAuthorizationClient(this)
            .authorize(req)
            .addOnSuccessListener { res ->
                if (res.hasResolution()) {
                    val pi = res.pendingIntent
                    if (pi != null) {
                        authLauncher.launch(IntentSenderRequest.Builder(pi).build())
                    } else {
                        deliverAuthError("no resolution")
                    }
                } else {
                    deliverAuth(res)
                }
            }
            .addOnFailureListener { e -> deliverAuthError(e.message ?: "failed") }
    }

    private fun deliverAuth(res: AuthorizationResult) {
        val o = JSONObject()
        o.put("ok", true)
        o.put("token", res.accessToken ?: "")
        o.put("email", res.toGoogleSignInAccount()?.email ?: "")
        evalJs("window.onGoogleAuth&&window.onGoogleAuth(" + o.toString() + ")")
    }

    private fun deliverAuthError(msg: String) {
        val o = JSONObject()
        o.put("ok", false)
        o.put("error", msg)
        evalJs("window.onGoogleAuth&&window.onGoogleAuth(" + o.toString() + ")")
    }

    // ---- daily reading reminder ----
    private val notifPerm =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            val p = reminderPending
            if (p != null) {
                reminderPending = null
                Reminder.schedule(this, p[0], p[1])
                if (!granted) {
                    Toast.makeText(this, "فعّل الإشعارات للتطبيق من إعدادات النظام لتصلك التذكيرات", Toast.LENGTH_LONG).show()
                }
            }
        }

    private fun applyReminder(on: Boolean, hour: Int, minute: Int) {
        prefs.edit().putBoolean("rem_on", on).putInt("rem_h", hour).putInt("rem_m", minute).apply()
        if (!on) {
            Reminder.cancel(this)
            return
        }
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            reminderPending = intArrayOf(hour, minute)
            notifPerm.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            Reminder.schedule(this, hour, minute)
        }
    }

    // ---- backup folder (survives uninstalling the app) ----
    private val treePicker =
        registerForActivityResult(ActivityResultContracts.OpenDocumentTree()) { uri ->
            if (uri != null) {
                try {
                    contentResolver.takePersistableUriPermission(
                        uri,
                        Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                    )
                } catch (e: Exception) {
                    // keep going; the permission may already be held
                }
                prefs.edit().putString("bk", uri.toString()).apply()
                evalJs("window.onBackupFolder&&window.onBackupFolder()")
            }
        }

    private fun backupRoot(): DocumentFile? {
        val s = prefs.getString("bk", null) ?: return null
        return try {
            DocumentFile.fromTreeUri(this, Uri.parse(s))
        } catch (e: Exception) {
            null
        }
    }

    private fun backupBooksDir(create: Boolean): DocumentFile? {
        val r = backupRoot() ?: return null
        val d = r.findFile("books")
        if (d != null) return d
        return if (create) r.createDirectory("books") else null
    }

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
        w.addJavascriptInterface(SiteBridge(), "SiteBridge")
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

    private var dlToken: String? = null
    private var dlFile: File? = null
    private var dlOut: java.io.OutputStream? = null

    private fun toastLong(msg: String) {
        Toast.makeText(this, msg, Toast.LENGTH_LONG).show()
    }

    // Recognise the real file type from its first bytes (some sites send PDFs as octet-stream)
    private fun sniff(f: File): String? {
        return try {
            f.inputStream().use { ins ->
                val b = ByteArray(2048)
                val n = ins.read(b)
                if (n < 4) {
                    null
                } else {
                    val head = String(b, 0, n, Charsets.ISO_8859_1)
                    if (head.startsWith("%PDF")) {
                        ".pdf"
                    } else if (head.startsWith("PK")) {
                        if (head.contains("application/epub+zip")) ".epub"
                        else if (head.contains("word/") || head.contains("[Content_Types].xml")) ".docx"
                        else null
                    } else {
                        null
                    }
                }
            }
        } catch (e: Exception) {
            null
        }
    }

    private fun cleanName(raw: String, kind: String): String {
        var n = raw
        for (x in listOf(".bin", ".pdf", ".epub", ".docx", ".txt")) {
            if (n.lowercase().endsWith(x)) n = n.substring(0, n.length - x.length)
        }
        n = n.replace(Regex("[\\\\/:*?\"<>|]"), " ").trim()
        if (n.isEmpty()) n = "book"
        return n + kind
    }

    private fun startSiteDownload(url: String, ua: String?, cd: String?, mime: String?, referer: String?) {
        if (!(url.startsWith("http://") || url.startsWith("https://"))) {
            toastLong("تعذّر تحميل هذا الملف من داخل التطبيق")
            return
        }
        toastLong("جارٍ تحميل الكتاب…")
        Thread {
            try {
                val conn = URL(url).openConnection() as HttpURLConnection
                conn.instanceFollowRedirects = true
                conn.connectTimeout = 30000
                conn.readTimeout = 120000
                if (ua != null) conn.setRequestProperty("User-Agent", ua)
                conn.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/pdf,application/epub+zip,*/*;q=0.8")
                conn.setRequestProperty("Accept-Language", "ar,en;q=0.8")
                val cookie = CookieManager.getInstance().getCookie(url)
                if (cookie != null) conn.setRequestProperty("Cookie", cookie)
                if (referer != null) conn.setRequestProperty("Referer", referer)
                val code = conn.responseCode
                if (code !in 200..299) throw Exception("http $code")
                val dir = File(cacheDir, "dl")
                dir.mkdirs()
                val f = File(dir, System.currentTimeMillis().toString())
                conn.inputStream.use { input -> f.outputStream().use { out -> input.copyTo(out) } }
                val kind = sniff(f) ?: throw Exception("not a book file")
                val finalName = cleanName(URLUtil.guessFileName(url, cd, mime), kind)
                runOnUiThread { handleDownloaded(f, finalName, mime ?: "") }
            } catch (e: Exception) {
                val why = e.message ?: e.javaClass.simpleName
                runOnUiThread { pageFetchDownload(url, cd, mime, why) }
            }
        }.start()
    }

    // Second attempt: fetch the file from inside the site's own page (same cookies, headers and network stack as the browser)
    private fun pageFetchDownload(url: String, cd: String?, mime: String?, firstError: String) {
        val w = siteWeb
        if (w == null) {
            toastLong("تعذّر التحميل: $firstError")
            return
        }
        val token = java.util.UUID.randomUUID().toString()
        dlToken = token
        dlFile = null
        dlOut = null
        pendingName = URLUtil.guessFileName(url, cd, mime)
        pendingMime = mime ?: ""
        pendingFirstError = firstError
        val js = "(async function(){try{var r=await fetch(" + JSONObject.quote(url) + ",{credentials:'include'});" +
            "if(!r.ok){SiteBridge.fail('" + token + "','http '+r.status);return}" +
            "var b=await r.blob();SiteBridge.begin('" + token + "');var CH=393216;" +
            "for(var o=0;o<b.size;o+=CH){var s=await new Promise(function(res){var fr=new FileReader();fr.onload=function(){res(String(fr.result).split(',')[1]||'')};fr.readAsDataURL(b.slice(o,o+CH))});" +
            "SiteBridge.chunk('" + token + "',s)}" +
            "SiteBridge.end('" + token + "')}catch(e){SiteBridge.fail('" + token + "',String(e&&e.message||e))}})();"
        w.evaluateJavascript(js, null)
    }

    private var pendingName = "book"
    private var pendingMime = ""
    private var pendingFirstError = ""

    inner class SiteBridge {
        @JavascriptInterface
        fun begin(token: String) {
            if (token != dlToken) return
            try {
                val dir = File(cacheDir, "dl")
                dir.mkdirs()
                val f = File(dir, System.currentTimeMillis().toString())
                dlFile = f
                dlOut = f.outputStream()
            } catch (e: Exception) {
                dlToken = null
            }
        }

        @JavascriptInterface
        fun chunk(token: String, b64: String) {
            if (token != dlToken) return
            try {
                dlOut?.write(android.util.Base64.decode(b64, android.util.Base64.DEFAULT))
            } catch (e: Exception) {
                dlToken = null
            }
        }

        @JavascriptInterface
        fun end(token: String) {
            if (token != dlToken) return
            dlToken = null
            try {
                dlOut?.close()
            } catch (e: Exception) {
                // ignore
            }
            dlOut = null
            val f = dlFile
            val kind = if (f != null) sniff(f) else null
            if (f == null || kind == null) {
                runOnUiThread { toastLong("تعذّر التحميل: الموقع لم يُرجع ملف كتاب (" + pendingFirstError + ")") }
                return
            }
            val finalName = cleanName(pendingName, kind)
            runOnUiThread { handleDownloaded(f, finalName, pendingMime) }
        }

        @JavascriptInterface
        fun fail(token: String, msg: String) {
            if (token != dlToken) return
            dlToken = null
            runOnUiThread { toastLong("تعذّر التحميل: " + pendingFirstError + " / " + msg) }
        }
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

        // ---- Google account ----
        @JavascriptInterface
        fun googleAuth() {
            runOnUiThread { startAuth() }
        }

        @Suppress("DEPRECATION")
        @JavascriptInterface
        fun signingSha1(): String {
            var out = ""
            try {
                val sigs: Array<android.content.pm.Signature>? = if (Build.VERSION.SDK_INT >= 28) {
                    packageManager.getPackageInfo(packageName, PackageManager.GET_SIGNING_CERTIFICATES)
                        .signingInfo?.apkContentsSigners
                } else {
                    packageManager.getPackageInfo(packageName, PackageManager.GET_SIGNATURES).signatures
                }
                val b = sigs?.firstOrNull()?.toByteArray()
                if (b != null) {
                    out = MessageDigest.getInstance("SHA-1").digest(b).joinToString(":") { "%02X".format(it) }
                }
            } catch (e: Exception) {
                // leave empty
            }
            return out
        }

        // ---- reminder ----
        @JavascriptInterface
        fun setReminder(on: Boolean, hour: Int, minute: Int) {
            runOnUiThread { applyReminder(on, hour, minute) }
        }

        @JavascriptInterface
        fun setReminderText(text: String) {
            prefs.edit().putString("rem_text", text).apply()
        }

        @JavascriptInterface
        fun reminderState(): String {
            val o = JSONObject()
            o.put("on", prefs.getBoolean("rem_on", false))
            o.put("h", prefs.getInt("rem_h", 20))
            o.put("m", prefs.getInt("rem_m", 0))
            return o.toString()
        }

        // ---- backup ----
        @JavascriptInterface
        fun backupFolder(): String {
            val r = backupRoot()
            return if (r != null && r.canWrite()) (r.name ?: "المجلد") else ""
        }

        @JavascriptInterface
        fun chooseBackupFolder() {
            runOnUiThread { treePicker.launch(null) }
        }

        @JavascriptInterface
        fun backupHas(name: String, size: Long): Boolean {
            val d = backupBooksDir(false) ?: return false
            val f = d.findFile(name) ?: return false
            return f.length() == size
        }

        @JavascriptInterface
        fun backupBegin(name: String, isMeta: Boolean): Boolean {
            try {
                bkOut?.close()
                bkOut = null
                val dir = (if (isMeta) backupRoot() else backupBooksDir(true)) ?: return false
                val old = dir.findFile(name)
                if (old != null) old.delete()
                val f = dir.createFile(if (isMeta) "application/json" else "application/octet-stream", name) ?: return false
                bkOut = contentResolver.openOutputStream(f.uri, "w")
                return bkOut != null
            } catch (e: Exception) {
                return false
            }
        }

        @JavascriptInterface
        fun backupChunk(b64: String): Boolean {
            return try {
                bkOut?.write(Base64.decode(b64, Base64.DEFAULT))
                true
            } catch (e: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun backupEnd() {
            try {
                bkOut?.close()
            } catch (e: Exception) {
                // ignore
            }
            bkOut = null
        }

        @JavascriptInterface
        fun backupDelete(name: String) {
            try {
                backupBooksDir(false)?.findFile(name)?.delete()
            } catch (e: Exception) {
                // ignore
            }
        }

        @JavascriptInterface
        fun backupList(): String {
            val d = backupBooksDir(false) ?: return "[]"
            val arr = JSONArray()
            val base = pickedUris.size
            val uris = ArrayList<Uri>()
            for (f in d.listFiles()) {
                val n = f.name ?: continue
                if (!f.isFile) continue
                val o = JSONObject()
                o.put("n", n)
                o.put("s", f.length())
                o.put("u", "/picked/${base + uris.size}")
                o.put("m", f.type ?: "")
                arr.put(o)
                uris.add(f.uri)
            }
            pickedUris = pickedUris + uris
            return arr.toString()
        }

        @JavascriptInterface
        fun backupReadMeta(): String {
            val r = backupRoot() ?: return ""
            val f = r.findFile("library.json") ?: return ""
            return try {
                contentResolver.openInputStream(f.uri)?.use { String(it.readBytes(), Charsets.UTF_8) } ?: ""
            } catch (e: Exception) {
                ""
            }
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