package dev.ferrite.asm.di

import android.content.Context
import androidx.room.Room
import dev.ferrite.asm.data.local.AppDatabase
import dev.ferrite.asm.data.local.ChatHistoryDao
import dev.ferrite.asm.data.local.RagDocumentDao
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
    fun provideDatabase(@ApplicationContext context: Context): AppDatabase =
        Room.databaseBuilder(context, AppDatabase::class.java, "ferrite_asm_chat.db")
            .fallbackToDestructiveMigration(true)
            .build()

    @Provides
    fun provideChatHistoryDao(db: AppDatabase): ChatHistoryDao = db.chatHistoryDao()

    @Provides
    fun provideRagDocumentDao(db: AppDatabase): RagDocumentDao = db.ragDocumentDao()
}
