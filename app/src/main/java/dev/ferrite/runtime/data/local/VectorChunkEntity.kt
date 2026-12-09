package dev.ferrite.runtime.data.local

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "vector_chunks")
data class VectorChunkEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0L,
    val documentName: String,
    val chunkIndex: Int,
    val content: String,
    val embeddingCsv: String,
    val createdAtEpochMs: Long = System.currentTimeMillis()
)
