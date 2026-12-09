package dev.ferrite.runtime.presentation.models

import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.ferrite.runtime.data.download.ModelRepository
import dev.ferrite.runtime.domain.engine.ModelOrchestrator
import dev.ferrite.runtime.domain.model.LocalModelSpec
import dev.ferrite.runtime.domain.model.PreferredBackend
import dev.ferrite.runtime.domain.model.RuntimeState
import dev.ferrite.runtime.domain.model.WorkspaceTier
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class ModelManagerViewModel @Inject constructor(
    private val repository: ModelRepository,
    private val orchestrator: ModelOrchestrator
) : ViewModel() {

    val installedModels: StateFlow<List<LocalModelSpec>> = repository.installedModels
    val workspaceTier: StateFlow<WorkspaceTier> = repository.workspaceTier
    val preferredBackend: StateFlow<PreferredBackend> = repository.preferredBackend
    val hfToken: StateFlow<String> = repository.hfToken
    val downloadProgress: StateFlow<Map<String, Int>> = repository.downloadProgress
    val downloadErrors: StateFlow<Map<String, String>> = repository.downloadErrors
    val runtimeState: StateFlow<RuntimeState> = orchestrator.runtimeState

    private val _byomStatus = MutableStateFlow<String?>(null)
    val byomStatus: StateFlow<String?> = _byomStatus.asStateFlow()

    fun selectWorkspace(tier: WorkspaceTier) {
        viewModelScope.launch { repository.setWorkspaceTier(tier) }
    }

    fun selectBackend(backend: PreferredBackend) {
        viewModelScope.launch { repository.setPreferredBackend(backend) }
    }

    fun updateHfToken(token: String) {
        viewModelScope.launch { repository.setHfToken(token) }
    }

    fun startDownload(spec: LocalModelSpec) {
        repository.enqueueDownload(spec)
    }

    fun cancelDownload(modelId: String) {
        repository.cancelDownload(modelId)
    }

    fun deleteModel(spec: LocalModelSpec) {
        viewModelScope.launch {
            if (runtimeState.value.activeModel?.id == spec.id) {
                orchestrator.unloadActiveModel()
            }
            repository.deleteInstalledModel(spec)
        }
    }

    fun loadModel(spec: LocalModelSpec) {
        viewModelScope.launch { orchestrator.loadModel(spec) }
    }

    fun unloadModel() {
        viewModelScope.launch { orchestrator.unloadActiveModel() }
    }

    fun importLocalModel(uri: Uri) {
        viewModelScope.launch {
            _byomStatus.value = "Validating header and importing..."
            repository.importLocalModel(uri)
                .onSuccess { spec -> _byomStatus.value = "Imported ${spec.fileName} (${spec.fileSizeMb} MB)" }
                .onFailure { err -> _byomStatus.value = err.message ?: "Import failed" }
        }
    }
}
