package dev.ferrite.asm.data.rag

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import dev.ferrite.asm.data.local.RagChunkEntity
import dev.ferrite.asm.data.local.RagDocumentDao
import dev.ferrite.asm.data.local.RagDocumentEntity
import dev.ferrite.asm.domain.model.RagDocumentSummary
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.math.ln

data class RagRetrievalResult(
    val contextBlock: String?,
    val sourceTitles: List<String>,
)

@Singleton
class AsmRagRepository @Inject constructor(
    @ApplicationContext private val context: Context,
    private val ragDao: RagDocumentDao,
) {
    val documents: Flow<List<RagDocumentSummary>> = ragDao.observeDocuments().map { list ->
        list.map { d ->
            RagDocumentSummary(
                id = d.id,
                title = d.title,
                chunkCount = d.chunkCount,
                charCount = d.charCount,
                createdAtMs = d.createdAtMs,
            )
        }
    }

    suspend fun indexSampleDocument(): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val sampleTitle = "ferrite_asm_quickstart.txt"
            val sampleBody = """
                Ferrite ASM Offline Field Notes:
                Ferrite ASM runs quantized GGUF models directly on ARM64 NEON assembly without heavy third-party AI SDKs.
                Recommended daily models: SmolLM2-135M Q4_K_M (105 MB) for instant responses, Qwen2.5-0.5B Q4_K_M (398 MB) for balanced speed, Qwen3-0.6B Q8_0 (639 MB) for reasoning traces, and Llama-3.2-1B Q4_K_M (808 MB) for higher instruction quality.
                Native Android features can each be toggled on or off from the Feature Toggles sheet: Camera & Gallery OCR uses Android TakePicture/PickVisualMedia with thin Play Services text recognition, Voice Mic uses Android SpeechRecognizer, Document Chat stores .txt chunks locally in Room SQLite with BM25 keyword retrieval, and Read Replies Aloud uses Android TextToSpeech.
                Memory guard: Android onTrimMemory automatically unloads the active GGUF file if free OS memory drops critically low.
            """.trimIndent()
            indexRawText(sampleTitle, sampleBody)
        }
    }

    suspend fun importTextDocument(uri: Uri): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val title = resolveDisplayName(uri) ?: "document.txt"
            val bytes = context.contentResolver.openInputStream(uri)?.use { input ->
                val out = ByteArray(MAX_IMPORT_BYTES)
                var offset = 0
                while (offset < out.size) {
                    val read = input.read(out, offset, out.size - offset)
                    if (read <= 0) break
                    offset += read
                }
                out.copyOf(offset)
            } ?: error("Unable to read selected text document.")
            val text = bytes.toString(Charsets.UTF_8).trim()
            require(text.isNotBlank()) { "Selected .txt file is empty." }
            indexRawText(title, text)
        }
    }

    suspend fun deleteDocument(docId: String) = withContext(Dispatchers.IO) {
        ragDao.deleteDocumentById(docId)
    }

    suspend fun clearAll() = withContext(Dispatchers.IO) {
        ragDao.deleteAllDocuments()
    }

    suspend fun retrieveRelevantContext(query: String, topK: Int = 3): RagRetrievalResult =
        withContext(Dispatchers.IO) {
            val chunks = ragDao.getAllChunks()
            if (chunks.isEmpty()) return@withContext RagRetrievalResult(null, emptyList())

            val queryTerms = tokenize(query)
            if (queryTerms.isEmpty()) return@withContext RagRetrievalResult(null, emptyList())

            val chunkTokens = chunks.map { tokenize(it.text) }
            val avgLen = chunkTokens.map { it.size }.average().coerceAtLeast(1.0)
            val totalDocs = chunks.size.toDouble()
            val docFreq = mutableMapOf<String, Int>()
            for (tokens in chunkTokens) {
                for (term in tokens.toSet()) {
                    docFreq[term] = (docFreq[term] ?: 0) + 1
                }
            }

            val scored = chunks.mapIndexed { idx, chunk ->
                val tokens = chunkTokens[idx]
                val tfMap = tokens.groupingBy { it }.eachCount()
                var score = 0.0
                val k1 = 1.5
                val b = 0.75
                for (qTerm in queryTerms) {
                    val tf = (tfMap[qTerm] ?: 0).toDouble()
                    if (tf <= 0.0) continue
                    val df = (docFreq[qTerm] ?: 0).toDouble()
                    val idf = ln(((totalDocs - df + 0.5) / (df + 0.5)) + 1.0)
                    val norm = tf + k1 * (1.0 - b + b * (tokens.size.toDouble() / avgLen))
                    score += idf * ((tf * (k1 + 1.0)) / norm)
                }
                chunk to score
            }
                .filter { it.second > 0.0 }
                .sortedByDescending { it.second }
                .take(topK)

            if (scored.isEmpty()) {
                return@withContext RagRetrievalResult(null, emptyList())
            }

            val sources = scored.map { it.first.documentTitle }.distinct()
            val block = buildString {
                appendLine("[Local .txt Document Excerpts]")
                scored.forEachIndexed { idx, (chunk, _) ->
                    appendLine("Source ${idx + 1} (${chunk.documentTitle}): ${chunk.text}")
                }
            }.trim()

            RagRetrievalResult(contextBlock = block, sourceTitles = sources)
        }

    private suspend fun indexRawText(title: String, rawText: String): String {
        val cleaned = rawText.replace(Regex("[ \t\r]+"), " ").replace(Regex("\n{3,}"), "\n\n").trim()
        val chunks = chunkText(cleaned, CHUNK_SIZE, CHUNK_OVERLAP)
        val docId = UUID.randomUUID().toString()
        val now = System.currentTimeMillis()
        ragDao.upsertDocument(
            RagDocumentEntity(
                id = docId,
                title = title,
                chunkCount = chunks.size,
                charCount = cleaned.length,
                createdAtMs = now,
            ),
        )
        ragDao.insertChunks(
            chunks.mapIndexed { idx, text ->
                RagChunkEntity(
                    id = "${docId}_$idx",
                    documentId = docId,
                    documentTitle = title,
                    chunkIndex = idx,
                    text = text,
                )
            },
        )
        return "Indexed $title (${chunks.size} chunks)."
    }

    private fun chunkText(text: String, maxChars: Int, overlap: Int): List<String> {
        if (text.length <= maxChars) return listOf(text)
        val out = mutableListOf<String>()
        var start = 0
        while (start < text.length) {
            var end = (start + maxChars).coerceAtMost(text.length)
            if (end < text.length) {
                val breakIdx = text.lastIndexOf(' ', end)
                if (breakIdx > start + maxChars / 2) end = breakIdx
            }
            val slice = text.substring(start, end).trim()
            if (slice.isNotEmpty()) out.add(slice)
            if (end >= text.length) break
            start = (end - overlap).coerceAtLeast(start + 1)
        }
        return out
    }

    private fun tokenize(text: String): List<String> =
        text.lowercase()
            .split(Regex("[^a-z0-9]+"))
            .filter { it.length >= 2 && it !in STOP_WORDS }

    private fun resolveDisplayName(uri: Uri): String? {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
            ?.use { cursor ->
                if (cursor.moveToFirst()) return cursor.getString(0)
            }
        return uri.lastPathSegment?.substringAfterLast('/')
    }

    companion object {
        private const val MAX_IMPORT_BYTES = 512 * 1024
        private const val CHUNK_SIZE = 420
        private const val CHUNK_OVERLAP = 60
        private val STOP_WORDS = setOf(
            "the", "and", "for", "with", "that", "this", "from", "are", "was", "were",
            "have", "has", "had", "not", "but", "you", "your", "can", "all", "its", "about",
        )
    }
}
