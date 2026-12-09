package dev.ferrite.runtime.data.agent

import android.accessibilityservice.AccessibilityService
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Optional, non-blocking AccessibilityService node inspector.
 * Startup never depends on this service; Android 13-16+ sideload restrictions
 * fall back cleanly to ACTION_SEND Share-Sheet payloads.
 */
class UiAutomationService : AccessibilityService() {

    override fun onServiceConnected() {
        super.onServiceConnected()
        _isConnected.value = true
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val root = rootInActiveWindow ?: return
        val summary = buildString {
            collectVisibleLabels(root, this, depth = 0)
        }.trim()
        if (summary.isNotEmpty()) {
            _latestScreenSummary.value = summary.take(1500)
        }
    }

    override fun onInterrupt() {
        _isConnected.value = false
    }

    override fun onDestroy() {
        _isConnected.value = false
        super.onDestroy()
    }

    private fun collectVisibleLabels(node: AccessibilityNodeInfo, out: StringBuilder, depth: Int) {
        if (depth > 8 || out.length > 1400) return
        val text = node.text?.toString()?.trim()
        val desc = node.contentDescription?.toString()?.trim()
        if (!text.isNullOrEmpty()) {
            out.append(text).append('\n')
        } else if (!desc.isNullOrEmpty()) {
            out.append(desc).append('\n')
        }
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            collectVisibleLabels(child, out, depth + 1)
        }
    }

    companion object {
        private val _isConnected = MutableStateFlow(false)
        val isConnected: StateFlow<Boolean> = _isConnected.asStateFlow()

        private val _latestScreenSummary = MutableStateFlow("")
        val latestScreenSummary: StateFlow<String> = _latestScreenSummary.asStateFlow()
    }
}
