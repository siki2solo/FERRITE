package dev.ferrite.runtime.di

import android.content.Context
import androidx.room.Room
import dev.ferrite.runtime.data.local.AppDatabase
import dev.ferrite.runtime.data.local.VectorChunkDao
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object DatabaseModule {

    @Provides
    @Singleton
    fun provideAppDatabase(@ApplicationContext context: Context): AppDatabase {
        return Room.databaseBuilder(
            context,
            AppDatabase::class.java,
            "ferrite_vector_rag.db"
        )
            .fallbackToDestructiveMigration(true)
            .build()
    }

    @Provides
    fun provideVectorChunkDao(database: AppDatabase): VectorChunkDao {
        return database.vectorChunkDao()
    }
}
