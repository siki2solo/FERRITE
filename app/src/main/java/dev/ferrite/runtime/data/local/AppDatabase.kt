package dev.ferrite.runtime.data.local

import androidx.room.Dao
import androidx.room.Database
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.RoomDatabase
import kotlinx.coroutines.flow.Flow

@Dao
interface VectorChunkDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAll(chunks: List<VectorChunkEntity>)

    @Query("SELECT * FROM vector_chunks ORDER BY createdAtEpochMs DESC")
    suspend fun getAllChunks(): List<VectorChunkEntity>

    @Query("SELECT DISTINCT documentName FROM vector_chunks ORDER BY documentName ASC")
    fun observeDocumentNames(): Flow<List<String>>

    @Query("DELETE FROM vector_chunks WHERE documentName = :documentName")
    suspend fun deleteByDocument(documentName: String)

    @Query("DELETE FROM vector_chunks")
    suspend fun clearAll()
}

@Database(
    entities = [VectorChunkEntity::class],
    version = 1,
    exportSchema = false
)
abstract class AppDatabase : RoomDatabase() {
    abstract fun vectorChunkDao(): VectorChunkDao
}
