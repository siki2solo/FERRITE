package dev.ferrite.asm.data.local

import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.RoomDatabase
import kotlinx.coroutines.flow.Flow

@Entity(tableName = "chat_sessions")
data class ChatSessionEntity(
    @PrimaryKey val id: String,
    val title: String,
    val createdAtMs: Long,
    val updatedAtMs: Long,
    val messageCount: Int = 0,
)

@Entity(
    tableName = "chat_messages",
    foreignKeys = [
        ForeignKey(
            entity = ChatSessionEntity::class,
            parentColumns = ["id"],
            childColumns = ["sessionId"],
            onDelete = ForeignKey.CASCADE,
        ),
    ],
    indices = [Index("sessionId")],
)
data class ChatMessageEntity(
    @PrimaryKey val id: String,
    val sessionId: String,
    val role: String,
    val content: String,
    val thinking: String? = null,
    val attachmentLabel: String? = null,
    val ragSourcesCsv: String? = null,
    val tokensPerSec: Float? = null,
    val modelLabel: String? = null,
    val createdAtMs: Long,
)

@Entity(tableName = "rag_documents")
data class RagDocumentEntity(
    @PrimaryKey val id: String,
    val title: String,
    val chunkCount: Int,
    val charCount: Int,
    val createdAtMs: Long,
)

@Entity(
    tableName = "rag_chunks",
    foreignKeys = [
        ForeignKey(
            entity = RagDocumentEntity::class,
            parentColumns = ["id"],
            childColumns = ["documentId"],
            onDelete = ForeignKey.CASCADE,
        ),
    ],
    indices = [Index("documentId")],
)
data class RagChunkEntity(
    @PrimaryKey val id: String,
    val documentId: String,
    val documentTitle: String,
    val chunkIndex: Int,
    val text: String,
)

@Dao
interface ChatHistoryDao {
    @Query("SELECT * FROM chat_sessions ORDER BY updatedAtMs DESC")
    fun observeSessions(): Flow<List<ChatSessionEntity>>

    @Query("SELECT * FROM chat_messages WHERE sessionId = :sessionId ORDER BY createdAtMs ASC")
    fun observeMessages(sessionId: String): Flow<List<ChatMessageEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertSession(session: ChatSessionEntity)

    @Query("UPDATE chat_sessions SET title = :title, updatedAtMs = :updatedAtMs, messageCount = :messageCount WHERE id = :sessionId")
    suspend fun updateSessionMeta(sessionId: String, title: String, updatedAtMs: Long, messageCount: Int)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertMessage(message: ChatMessageEntity)

    @Query("DELETE FROM chat_sessions WHERE id = :sessionId")
    suspend fun deleteSessionById(sessionId: String)
}

@Dao
interface RagDocumentDao {
    @Query("SELECT * FROM rag_documents ORDER BY createdAtMs DESC")
    fun observeDocuments(): Flow<List<RagDocumentEntity>>

    @Query("SELECT * FROM rag_chunks ORDER BY documentId, chunkIndex ASC")
    suspend fun getAllChunks(): List<RagChunkEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertDocument(doc: RagDocumentEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertChunks(chunks: List<RagChunkEntity>)

    @Query("DELETE FROM rag_documents WHERE id = :docId")
    suspend fun deleteDocumentById(docId: String)

    @Query("DELETE FROM rag_documents")
    suspend fun deleteAllDocuments()
}

@Database(
    entities = [
        ChatSessionEntity::class,
        ChatMessageEntity::class,
        RagDocumentEntity::class,
        RagChunkEntity::class,
    ],
    version = 2,
    exportSchema = false,
)
abstract class AppDatabase : RoomDatabase() {
    abstract fun chatHistoryDao(): ChatHistoryDao
    abstract fun ragDocumentDao(): RagDocumentDao
}
