package app.reprepgo.instagramshare

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.util.Log
import androidx.core.content.FileProvider
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.io.File

private const val INSTAGRAM = "com.instagram.android"
private const val TAG = "InstagramShare"

class ShareOptions : Record {
  @Field val appId: String = ""

  @Field val stickerUri: String? = null
}

class InstagramShareModule : Module() {
  override fun definition() =
    ModuleDefinition {
      Name("InstagramShare")

      AsyncFunction("isInstalled") {
        val context = appContext.reactContext ?: return@AsyncFunction false
        try {
          context.packageManager.getPackageInfo(INSTAGRAM, 0)
          true
        } catch (missing: PackageManager.NameNotFoundException) {
          false
        }
      }

      AsyncFunction("shareToStory") { uri: String, options: ShareOptions ->
        share(uri, options) { video ->
          Intent("com.instagram.share.ADD_TO_STORY").apply {
            setDataAndType(video, "video/*")
            putExtra("source_application", options.appId)
          }
        }
      }.runOnQueue(Queues.MAIN)

      AsyncFunction("shareToReel") { uri: String, options: ShareOptions ->
        share(uri, options) { video ->
          Intent("com.instagram.share.ADD_TO_REEL").apply {
            setDataAndType(video, "video/*")
            putExtra(Intent.EXTRA_STREAM, video)
            putExtra("com.instagram.platform.extra.APPLICATION_ID", options.appId)
          }
        }
      }.runOnQueue(Queues.MAIN)
    }

  private fun share(
    uri: String,
    options: ShareOptions,
    intentFor: (Uri) -> Intent
  ): String {
    val activity = appContext.currentActivity ?: return "failed"
    val video = contentUri(activity, uri) ?: return "failed"
    val sticker = options.stickerUri?.let { contentUri(activity, it) ?: return "failed" }
    val intent =
      intentFor(video).apply {
        setPackage(INSTAGRAM)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        sticker?.let { putExtra("interactive_asset_uri", it) }
      }
    if (intent.resolveActivity(activity.packageManager) == null) return "not-installed"
    for (granted in listOfNotNull(video, sticker)) {
      activity.grantUriPermission(INSTAGRAM, granted, Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    return try {
      activity.startActivityForResult(intent, 0)
      "opened"
    } catch (missing: ActivityNotFoundException) {
      "not-installed"
    } catch (error: RuntimeException) {
      Log.w(TAG, "Instagram did not open", error)
      "failed"
    }
  }

  private fun contentUri(
    activity: Activity,
    uri: String
  ): Uri? {
    val path = Uri.parse(uri).path ?: return null
    return try {
      FileProvider.getUriForFile(activity, "${activity.packageName}.instagramshare", File(path))
    } catch (error: IllegalArgumentException) {
      Log.w(TAG, "$path is outside the shared folders", error)
      null
    }
  }
}
