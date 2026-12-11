package dev.ferrite.asm.di

import dev.ferrite.asm.data.engine.LlmAsmEngineImpl
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object AsmEngineModule {

    @Provides
    @Singleton
    fun provideLlmAsmEngine(): LlmAsmEngineImpl = LlmAsmEngineImpl()
}
