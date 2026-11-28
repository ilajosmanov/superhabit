package app.reprepgo.testlab

import android.content.Context
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val KEY = "firebase.test.lab"
private const val PLAY = "com.android.vending"
private const val SHELL = "com.android.shell"

class TestLabModule : Module() {
  override fun definition() =
    ModuleDefinition {
      Name("TestLab")

      Constant("testLab") {
        val context = appContext.reactContext ?: return@Constant false
        val flagged = runCatching { Settings.System.getString(context.contentResolver, KEY) == "true" }.getOrDefault(false)
        flagged || runCatching { pushedByPlay(context) }.getOrDefault(false)
      }

      Function("signals") {
        val context = appContext.reactContext ?: return@Function null
        val source = runCatching { installSource(context) }.getOrNull()
        mapOf("installer" to source?.first, "initiator" to source?.second)
      }
    }

  private fun pushedByPlay(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return false
    val source = context.packageManager.getInstallSourceInfo(context.packageName)
    return source.installingPackageName == PLAY && source.initiatingPackageName in setOf(null, SHELL)
  }

  private fun installSource(context: Context): Pair<String?, String?> {
    val packages = context.packageManager
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
      @Suppress("DEPRECATION")
      return packages.getInstallerPackageName(context.packageName) to null
    }
    val source = packages.getInstallSourceInfo(context.packageName)
    return source.installingPackageName to source.initiatingPackageName
  }
}
