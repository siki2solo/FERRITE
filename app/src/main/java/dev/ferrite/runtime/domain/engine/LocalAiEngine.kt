package dev.ferrite.runtime.domain.engine

import android.graphics.Bitmap
import dev.ferrite.runtime.domain.model.PreferredBackend
import kotlinx.coroutines.flow.Flow
import java.io.File

interface LocalAiEngine : AutoCloseable {
    val engineName: String
    val activeBackendLabel: String

    suspend fun loadModel(
        modelFile: File,
        contextLength: Int,
        preferredBackend: PreferredBackend
    )

    fun generateStream(
        systemPrompt: String,
        userPrompt: String,
        image: Bitmap? = null,
        maxTokens: Int = 512
    ): Flow<String>

    fun cancelProcess()
}
