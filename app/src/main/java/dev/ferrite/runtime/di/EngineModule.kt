package dev.ferrite.runtime.di

import android.content.Context
import dev.ferrite.runtime.data.engine.LiteRtEngineImpl
import dev.ferrite.runtime.data.engine.LlamaCppEngineImpl
import dev.ferrite.runtime.data.engine.MlKitOcrEngineImpl
import dev.ferrite.runtime.data.engine.RagVectorEngineImpl
import dev.ferrite.runtime.data.engine.SherpaAudioEngineImpl
import dev.ferrite.runtime.data.local.VectorChunkDao
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object EngineModule {

    @Provides
    @Singleton
    fun provideLiteRtEngine(@ApplicationContext context: Context): LiteRtEngineImpl =
        LiteRtEngineImpl(context)

    @Provides
    @Singleton
    fun provideLlamaCppEngine(): LlamaCppEngineImpl =
        LlamaCppEngineImpl()

    @Provides
    @Singleton
    fun provideSherpaAudioEngine(@ApplicationContext context: Context): SherpaAudioEngineImpl =
        SherpaAudioEngineImpl(context)

    @Provides
    @Singleton
    fun provideMlKitOcrEngine(): MlKitOcrEngineImpl =
        MlKitOcrEngineImpl()

    @Provides
    @Singleton
    fun provideRagVectorEngine(
        @ApplicationContext context: Context,
        vectorChunkDao: VectorChunkDao
    ): RagVectorEngineImpl = RagVectorEngineImpl(context, vectorChunkDao)
}
