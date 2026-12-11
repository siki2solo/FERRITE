package dev.ferrite.asm.data.prefs

import android.content.Context
import dev.ferrite.asm.domain.model.AsmFeatureToggles
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class AsmPreferencesRepository @Inject constructor(
    @ApplicationContext context: Context,
) {
    private val prefs = context.getSharedPreferences("ferrite_asm_feature_toggles", Context.MODE_PRIVATE)

    private val _toggles = MutableStateFlow(readStored())
    val toggles: StateFlow<AsmFeatureToggles> = _toggles.asStateFlow()

    fun setCameraEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_CAMERA, enabled).apply()
        _toggles.value = _toggles.value.copy(cameraEnabled = enabled)
    }

    fun setMicEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_MIC, enabled).apply()
        _toggles.value = _toggles.value.copy(micEnabled = enabled)
    }

    fun setRagEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_RAG, enabled).apply()
        _toggles.value = _toggles.value.copy(ragEnabled = enabled)
    }

    fun setTtsAutoRead(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_TTS_AUTO, enabled).apply()
        _toggles.value = _toggles.value.copy(ttsAutoRead = enabled)
    }

    private fun readStored(): AsmFeatureToggles = AsmFeatureToggles(
        cameraEnabled = prefs.getBoolean(KEY_CAMERA, true),
        micEnabled = prefs.getBoolean(KEY_MIC, true),
        ragEnabled = prefs.getBoolean(KEY_RAG, true),
        ttsAutoRead = prefs.getBoolean(KEY_TTS_AUTO, false),
    )

    companion object {
        private const val KEY_CAMERA = "camera_enabled"
        private const val KEY_MIC = "mic_enabled"
        private const val KEY_RAG = "rag_enabled"
        private const val KEY_TTS_AUTO = "tts_auto_read"
    }
}
