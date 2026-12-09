package dev.ferrite.runtime.domain.compat

import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import dev.ferrite.runtime.domain.model.WorkspaceTier

/**
 * Non-blocking Android 10-16+ compatibility & RAM tier guard.
 * Never blocks startup on AccessibilityService; detects Android 13+ sideload
 * "Restricted settings" and provides a 3-step unblock guide + Share-Sheet fallback.
 */
object AndroidCompatGuard {

    data class RamSnapshot(
        val totalRamMb: Int,
        val availableRamMb: Int,
        val recommendedTier: WorkspaceTier
    )

    fun inspectRam(context: Context): RamSnapshot {
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val info = ActivityManager.MemoryInfo()
        am.getMemoryInfo(info)
        val totalMb = (info.totalMem / (1024L * 1024L)).toInt()
        val availMb = (info.availMem / (1024L * 1024L)).toInt()
        val tier = if (totalMb >= 7500 && availMb >= 3200) {
            WorkspaceTier.STANDARD_3GB
        } else {
            WorkspaceTier.COMPACT_1GB
        }
        return RamSnapshot(totalMb, availMb, tier)
    }

    fun isSideloadRestrictedOs(): Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU

    fun restrictedSettingsGuide(): List<String> = listOf(
        "1. Open Android App Info for this app.",
        "2. Tap the top-right overflow menu and select Allow restricted settings.",
        "3. Return to Accessibility to enable node inspection, or use Android Share-Sheet (ACTION_SEND) with zero extra permissions."
    )

    fun createAppInfoIntent(context: Context): Intent =
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
            data = Uri.fromParts("package", context.packageName, null)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
}
