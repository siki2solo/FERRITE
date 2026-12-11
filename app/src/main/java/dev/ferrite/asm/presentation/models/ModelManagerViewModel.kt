package dev.ferrite.asm.presentation.models

import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.ferrite.asm.data.download.AsmModelRepository
import dev.ferrite.asm.domain.engine.AsmModelOrchestrator
import dev.ferrite.asm.domain.model.AsmModelSpec
import dev.ferrite.asm.domain.model.AsmRuntimeState
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class ModelManagerViewModel @Inject constructor(
    private val repository: AsmModelRepository,
    private val orchestrator: AsmModelOrchestrator,
) : ViewModel() {

    val models: StateFlow<List<AsmModelSpec>> = repository.models
    val runtimeState: StateFlow<AsmRuntimeState> = orchestrator.state

    private val _byomMessage = MutableStateFlow<String?>(null)
    val byomMessage: StateFlow<String?> = _byomMessage.asStateFlow()

    fun startOneClickDownload(modelId: String) = repository.startOneClickDownload(modelId)

    fun pauseDownload(modelId: String) = repository.pauseDownload(modelId)

    fun loadModel(spec: AsmModelSpec) {
        viewModelScope.launch {
            orchestrator.loadModel(spec, repository.getModelFile(spec))
        }
    }

    fun unloadModel() {
        viewModelScope.launch { orchestrator.unloadActiveModel() }
    }

    fun deleteModel(modelId: String) {
        viewModelScope.launch {
            if (runtimeState.value.activeModelId == modelId) {
                orchestrator.unloadActiveModel()
            }
            repository.deleteModel(modelId)
        }
    }

    fun importLocalGguf(uri: Uri) {
        viewModelScope.launch {
            val res = repository.importLocalGguf(uri)
            _byomMessage.value = res.fold(
                onSuccess = { it },
                onFailure = { it.message ?: "Import failed." },
            )
        }
    }

    fun buildDiagnostics(): String = orchestrator.buildDiagnosticsReport()
}
