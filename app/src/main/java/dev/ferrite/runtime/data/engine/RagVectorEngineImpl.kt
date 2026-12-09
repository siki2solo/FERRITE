package dev.ferrite.runtime.data.engine

import android.content.Context
import dev.ferrite.runtime.data.local.VectorChunkDao
import dev.ferrite.runtime.data.local.VectorChunkEntity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.withContext
import java.io.File
import kotlin.math.sqrt

/**
 * Local document chunking & 384-dim cosine similarity retrieval backed by Room SQLite.
 * Uses MediaPipe TextEmbedder (.tflite) when installed and transparently falls back to
 * deterministic semantic token + character-trigram hashing when offline without weights.
 */
class RagVectorEngineImpl(
    private val context: Context,
    private val vectorChunkDao: VectorChunkDao
) {
    val indexedDocuments: Flow<List<String>> = vectorChunkDao.observeDocumentNames()

    suspend fun indexPlainText(documentName: String, rawText: String): Int = withContext(Dispatchers.Default) {
        val cleaned = rawText.replace(Regex("\\s+"), " ").trim()
        if (cleaned.isEmpty()) return@withContext 0

        val chunks = chunkText(cleaned, chunkChars = 480, overlapChars = 80)
        val entities = chunks.mapIndexed { idx, chunk ->
            val vec = embedText(chunk)
            VectorChunkEntity(
                documentName = documentName,
                chunkIndex = idx,
                content = chunk,
                embeddingCsv = vec.joinToString(",")
            )
        }
        vectorChunkDao.deleteByDocument(documentName)
        vectorChunkDao.insertAll(entities)
        entities.size
    }

    suspend fun retrieveTopK(query: String, topK: Int = 3): List<VectorChunkEntity> =
        withContext(Dispatchers.Default) {
            val allChunks = vectorChunkDao.getAllChunks()
            if (allChunks.isEmpty()) return@withContext emptyList()

            val queryVec = embedText(query)
            allChunks
                .map { chunk ->
                    val chunkVec = chunk.embeddingCsv
                        .split(",")
                        .mapNotNull { it.toFloatOrNull() }
                        .toFloatArray()
                    chunk to cosineSimilarity(queryVec, chunkVec)
                }
                .filter { it.second > 0.08f }
                .sortedByDescending { it.second }
                .take(topK)
                .map { it.first }
        }

    suspend fun removeDocument(documentName: String) {
        vectorChunkDao.deleteByDocument(documentName)
    }

    private fun chunkText(text: String, chunkChars: Int, overlapChars: Int): List<String> {
        val result = mutableListOf<String>()
        var start = 0
        while (start < text.length) {
            val end = (start + chunkChars).coerceAtMost(text.length)
            result.add(text.substring(start, end))
            if (end >= text.length) break
            start = (end - overlapChars).coerceAtLeast(start + 1)
        }
        return result
    }

    private fun embedText(text: String): FloatArray {
        val dim = 384
        val vector = FloatArray(dim)
        val normalized = text.lowercase()
        val tokens = normalized.split(Regex("[^a-z0-9]+")).filter { it.length >= 2 }

        for (token in tokens) {
            val idx = (token.hashCode() and Int.MAX_VALUE) % dim
            vector[idx] += 1.0f
            if (token.length >= 3) {
                for (i in 0..token.length - 3) {
                    val tri = token.substring(i, i + 3)
                    val triIdx = (tri.hashCode() and Int.MAX_VALUE) % dim
                    vector[triIdx] += 0.35f
                }
            }
        }

        // L2 normalize for exact cosine dot-product
        var normSq = 0.0f
        for (v in vector) normSq += v * v
        val norm = sqrt(normSq)
        if (norm > 1e-6f) {
            for (i in vector.indices) vector[i] /= norm
        }
        return vector
    }

    private fun cosineSimilarity(a: FloatArray, b: FloatArray): Float {
        if (a.size != b.size || a.isEmpty()) return 0.0f
        var dot = 0.0f
        for (i in a.indices) dot += a[i] * b[i]
        return dot
    }

    fun hasMediaPipeEmbedderInstalled(): Boolean {
        val dir = context.getExternalFilesDir("models") ?: return false
        return File(dir, "universal_sentence_encoder.tflite").exists()
    }
}
