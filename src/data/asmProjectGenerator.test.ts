import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateAsmAndroidProjectFiles,
  getGeneratedAsmFilesMeta,
  validateAsmProjectConfig,
} from './asmProjectGenerator';
import {
  DEFAULT_FERRITE_ASM_CONFIG,
  GEMMA_4_E2B_Q4_K_M_MIRRORS,
  LLAMA_3_2_1B_Q4_K_M_MIRRORS,
  QWEN2_5_0_5B_Q4_K_M_MIRRORS,
  QWEN3_0_6B_Q8_MIRRORS,
  SMOLLM2_135M_Q4_K_M_MIRRORS,
} from '../types/ferriteStudio';
import { buildZipBytes } from '../utils/zipExport';

test('validateAsmProjectConfig accepts defaults and rejects invalid inputs', () => {
  assert.deepEqual(validateAsmProjectConfig(DEFAULT_FERRITE_ASM_CONFIG), []);
  const bad = validateAsmProjectConfig({
    ...DEFAULT_FERRITE_ASM_CONFIG,
    appName: '',
    packageId: 'BadPkg',
    versionName: 'not-semver',
    versionCode: 0,
    contextWindow: 128,
    ramCeilingMb: 256,
    threadCount: 16,
  });
  assert.equal(bad.length, 7);
});

test('Ferrite ASM generated project stays ultra-lean, adds toggleable native tools, and expands the 5-model catalog', () => {
  const files = generateAsmAndroidProjectFiles(DEFAULT_FERRITE_ASM_CONFIG);
  const allEntries = Object.entries(files);
  assert.ok(allEntries.length >= 32, `Expected complete Ferrite ASM tree, got ${allEntries.length}`);

  // 1. Zero template corruption or NUL bytes
  for (const [path, content] of allEntries) {
    assert.ok(!content.includes('[object Object]'), `Template corruption in ${path}`);
    assert.ok(!content.includes('\u0000'), `Literal NUL byte detected in ${path}`);
  }

  // 2. Zero heavy SDK bloat in app/build.gradle.kts, CMakeLists.txt, and CI workflow
  const rootGradle = files['build.gradle.kts'];
  const appGradle = files['app/build.gradle.kts'];
  const workflow = files['.github/workflows/build-apk.yml'];
  const cmake = files['app/src/main/cpp/CMakeLists.txt'];
  const manifest = files['app/src/main/AndroidManifest.xml'];
  const filePathsXml = files['app/src/main/res/xml/file_paths.xml'];

  assert.ok(!rootGradle.includes('org.jetbrains.kotlin.android'));
  assert.ok(!appGradle.includes('org.jetbrains.kotlin.android'));
  assert.ok(rootGradle.includes('id("com.android.application") version "9.1.1"'));
  assert.ok(appGradle.includes('compileSdk = 36'));
  assert.ok(appGradle.includes('targetSdk = 35'));
  assert.ok(appGradle.includes('minSdk = 26'));
  assert.ok(appGradle.includes('ndkVersion = "28.0.13004108"'));
  assert.ok(appGradle.includes('abiFilters += listOf("arm64-v8a")'));
  assert.ok(appGradle.includes('-DANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON'));
  assert.ok(appGradle.includes('useLegacyPackaging = false'));
  assert.ok(appGradle.includes('val roomVersion = "2.7.2"'));
  assert.ok(appGradle.includes('androidx.hilt:hilt-compiler:1.4.0'));
  assert.ok(
    appGradle.includes('com.google.android.gms:play-services-mlkit-text-recognition:19.0.1'),
    'Must use thin Play Services OCR client instead of bundled weights',
  );
  assert.ok(appGradle.includes('androidx.core:core-ktx:1.15.0'));

  for (const forbidden of [
    'llama.cpp',
    'litertlm',
    'onnxruntime',
    'sherpa-onnx',
    'mediapipe',
    'com.google.mlkit:text-recognition',
    'camera-core',
    'BIND_ACCESSIBILITY_SERVICE',
  ]) {
    assert.ok(!appGradle.includes(forbidden), `app/build.gradle.kts must not contain ${forbidden}`);
    assert.ok(!workflow.includes(forbidden), `build-apk.yml must not contain ${forbidden}`);
    assert.ok(!manifest.includes(forbidden), `AndroidManifest.xml must not contain ${forbidden}`);
  }

  // 3. Manifest WorkManagerInitializer removal + dataSync foreground service + native tools
  assert.ok(manifest.includes('xmlns:tools="http://schemas.android.com/tools"'));
  assert.ok(manifest.includes('android:authorities="${applicationId}.androidx-startup"'));
  assert.ok(manifest.includes('android:name="androidx.work.WorkManagerInitializer"'));
  assert.ok(manifest.includes('tools:node="remove"'));
  assert.ok(manifest.includes('android:foregroundServiceType="dataSync"'));
  assert.ok(manifest.includes('android.permission.CAMERA'));
  assert.ok(manifest.includes('android.permission.RECORD_AUDIO'));
  assert.ok(manifest.includes('android.speech.RecognitionService'));
  assert.ok(manifest.includes('android.intent.action.TTS_SERVICE'));
  assert.ok(manifest.includes('androidx.core.content.FileProvider'));
  assert.ok(manifest.includes('android:authorities="${applicationId}.fileprovider"'));
  assert.ok(manifest.includes('android:mimeType="image/*"'));
  assert.ok(filePathsXml && filePathsXml.includes('<cache-path'));

  // 4. Standalone ARM64 NEON Assembly CMake + GAS + JNI bridge (ChatML, Llama-3, Gemma SPM)
  const asmKernels = files['app/src/main/cpp/llm_asm_arm64_neon.S'];
  const asmBridge = files['app/src/main/cpp/llm_asm_jni_bridge.cpp'];
  assert.ok(cmake.includes('LANGUAGES C CXX ASM'));
  assert.ok(cmake.includes('add_library(llm_asm_jni SHARED'));
  assert.ok(cmake.includes('-Wl,-z,max-page-size=16384'));
  assert.ok(!cmake.includes('llama_jni'));
  assert.ok(asmKernels.includes('ferrite_asm_q8_0_vec_dot'));
  assert.ok(asmKernels.includes('ferrite_asm_q4_0_vec_dot'));
  assert.ok(asmKernels.includes('ferrite_asm_q4_k_vec_dot'));
  assert.ok(asmKernels.includes('ferrite_asm_q6_k_vec_dot'));
  assert.ok(asmKernels.includes('ferrite_asm_f16_vec_dot'));
  assert.ok(asmKernels.includes('ferrite_asm_f32_vec_dot'));
  assert.ok(asmKernels.includes('ferrite_asm_rmsnorm_f32'));
  assert.ok(asmKernels.includes('.section .note.GNU-stack'));
  assert.ok(asmBridge.includes('Java_dev_ferrite_asm_data_engine_LlmAsmEngineImpl_nativeLoadModel'));
  assert.ok(asmBridge.includes('Java_dev_ferrite_asm_data_engine_LlmAsmEngineImpl_nativeGetQuantLabel'));
  assert.ok(asmBridge.includes('Java_dev_ferrite_asm_data_engine_LlmAsmEngineImpl_nativeGetDiagnostics'));
  assert.ok(asmBridge.includes('Java_dev_ferrite_asm_data_engine_LlmAsmEngineImpl_nativeGenerateChat'));
  assert.ok(asmBridge.includes('AsmThreadPool'));
  assert.ok(asmBridge.includes('mergeRanks'));
  assert.ok(asmBridge.includes('encodeTextBpeAsm'));
  assert.ok(asmBridge.includes('encodeSentencePieceSegment'));
  assert.ok(asmBridge.includes('kPromptLlama3'));
  assert.ok(asmBridge.includes('kPromptGemma'));
  assert.ok(asmBridge.includes('kPromptGemma4'));
  assert.ok(asmBridge.includes('<|turn>'));
  assert.ok(asmBridge.includes('<turn|>'));
  assert.ok(asmBridge.includes('per_layer_token_embd.weight'));
  assert.ok(asmBridge.includes('per_layer_model_proj.weight'));
  assert.ok(asmBridge.includes('inp_gate.weight'));
  assert.ok(asmBridge.includes('layer_output_scale'));
  assert.ok(asmBridge.includes('rmsNormUnitWeight'));
  assert.ok(asmBridge.includes('geluTanh'));
  assert.ok(asmBridge.includes('kGgmlTypeBF16'));
  assert.ok(asmBridge.includes('finalLogitSoftcap'));
  assert.ok(!asmBridge.includes('not yet executed by standalone ARM64 llm.asm'));
  assert.ok(asmBridge.includes('sampleTokenAsm'));
  assert.ok(asmBridge.includes('cachedTokens'));
  assert.ok(asmBridge.includes('kGgmlTypeQ4_K'));
  assert.ok(asmBridge.includes('kGgmlTypeQ6_K'));
  assert.ok(asmBridge.includes('kGgmlTypeQ4_0'));
  assert.ok(asmBridge.includes('dotRowQ4_K'));
  assert.ok(asmBridge.includes('dotRowQ6_K'));
  assert.ok(asmBridge.includes('useNeoxRope'));
  assert.ok(asmBridge.includes('env->NewString('));
  assert.ok(!asmBridge.includes('<|im_start|>system\n'));

  // 5. One-click public 5-model catalog (Gemma 4 E2B skips ~900 MB mmproj-F16.gguf, zero HF login)
  const workerKt = files['app/src/main/java/dev/ferrite/asm/data/download/AsmModelDownloadWorker.kt'];
  const repoKt = files['app/src/main/java/dev/ferrite/asm/data/download/AsmModelRepository.kt'];
  const engineKt = files['app/src/main/java/dev/ferrite/asm/data/engine/LlmAsmEngineImpl.kt'];
  const orchKt = files['app/src/main/java/dev/ferrite/asm/domain/engine/AsmModelOrchestrator.kt'];
  const modelsScreenKt =
    files['app/src/main/java/dev/ferrite/asm/presentation/models/ModelManagerScreen.kt'];

  for (const fileName of [
    'SmolLM2-135M-Instruct-Q4_K_M.gguf',
    'Qwen2.5-0.5B-Instruct-Q4_K_M.gguf',
    'Qwen3-0.6B-Q8_0.gguf',
    'Llama-3.2-1B-Instruct-Q4_K_M.gguf',
    'gemma-4-E2B-it-Q4_K_M.gguf',
  ]) {
    assert.ok(repoKt.includes(fileName), `Missing catalog model file: ${fileName}`);
  }
  assert.ok(
    !repoKt.includes('mmproj-F16.gguf'),
    'Gemma 4 E2B experimental ASM must skip mmproj-F16.gguf to save ~900 MB',
  );

  for (const mirror of [
    ...SMOLLM2_135M_Q4_K_M_MIRRORS,
    ...QWEN2_5_0_5B_Q4_K_M_MIRRORS,
    ...QWEN3_0_6B_Q8_MIRRORS,
    ...LLAMA_3_2_1B_Q4_K_M_MIRRORS,
    ...GEMMA_4_E2B_Q4_K_M_MIRRORS,
  ]) {
    assert.ok(repoKt.includes(mirror), `Missing mirror URL: ${mirror}`);
  }

  assert.ok(engineKt.includes('nativeGetQuantLabel'));
  assert.ok(engineKt.includes('nativeGetDiagnostics'));
  assert.ok(engineKt.includes('getNativeDiagnostics'));
  assert.ok(engineKt.includes('nativeGenerateChat'));
  assert.ok(orchKt.includes('firstTokenAt'));
  assert.ok(orchKt.includes('computeAutoFitContextWindow'));
  assert.ok(orchKt.includes('getNativeDiagnostics()'));
  assert.ok(workerKt.includes('0x47.toByte()'));
  assert.ok(workerKt.includes('response.code == 416'));
  assert.ok(!workerKt.includes('Authorization'));
  assert.ok(!workerKt.includes('Bearer'));
  assert.ok(!modelsScreenKt.toLowerCase().includes('hugging face token'));
  assert.ok(!modelsScreenKt.includes('hfToken'));
  assert.ok(modelsScreenKt.includes('One-Click Download'));

  // 6. Native helper classes, Room v2 RAG, Feature Toggles & 2-tab Compose UI
  const prefsRepoKt = files['app/src/main/java/dev/ferrite/asm/data/prefs/AsmPreferencesRepository.kt'];
  const ragRepoKt = files['app/src/main/java/dev/ferrite/asm/data/rag/AsmRagRepository.kt'];
  const entitiesKt = files['app/src/main/java/dev/ferrite/asm/data/local/ChatHistoryEntities.kt'];
  const ocrHelperKt = files['app/src/main/java/dev/ferrite/asm/data/media/NativeOcrHelper.kt'];
  const voiceCtrlKt = files['app/src/main/java/dev/ferrite/asm/data/voice/NativeVoiceController.kt'];
  const chatVmKt = files['app/src/main/java/dev/ferrite/asm/presentation/chat/ChatViewModel.kt'];
  const chatScreenKt = files['app/src/main/java/dev/ferrite/asm/presentation/chat/ChatScreen.kt'];
  const navGraphKt =
    files['app/src/main/java/dev/ferrite/asm/presentation/navigation/AppNavGraph.kt'];
  const dbModuleKt = files['app/src/main/java/dev/ferrite/asm/di/DatabaseModule.kt'];

  assert.ok(prefsRepoKt && prefsRepoKt.includes('AsmFeatureToggles'));
  assert.ok(ragRepoKt && ragRepoKt.includes('retrieveRelevantContext'));
  assert.ok(entitiesKt.includes('RagDocumentDao'));
  assert.ok(entitiesKt.includes('version = 2'));
  assert.ok(ocrHelperKt && ocrHelperKt.includes('TextRecognition.getClient'));
  assert.ok(ocrHelperKt.includes('BitmapFactory.Options'));
  assert.ok(voiceCtrlKt && voiceCtrlKt.includes('SpeechRecognizer'));
  assert.ok(voiceCtrlKt.includes('TextToSpeech'));
  assert.ok(voiceCtrlKt.includes('<|channel>thought'));

  assert.ok(chatVmKt.includes('Regex("\\\\s+")'), 'ChatViewModel must escape \\s+ properly for Kotlin');
  assert.ok(chatVmKt.includes('<|channel>thought'));
  assert.ok(chatVmKt.includes('chatTurns'));
  assert.ok(chatVmKt.includes('history = chatTurns'));
  assert.ok(chatScreenKt.includes('Icons.AutoMirrored.Outlined.Send'));
  assert.ok(!chatScreenKt.includes('Icons.Outlined.Send'));
  assert.ok(chatScreenKt.includes('ModalNavigationDrawer'));
  assert.ok(chatScreenKt.includes('createNewChat'));
  assert.ok(chatScreenKt.includes('TakePicture'));
  assert.ok(chatScreenKt.includes('PickVisualMedia'));
  assert.ok(navGraphKt.includes('CHAT("chat"'));
  assert.ok(navGraphKt.includes('MODELS("models"'));
  assert.ok(!navGraphKt.includes('VISION("vision"'), 'Ferrite ASM must keep strictly 2 bottom tabs');
  assert.ok(navGraphKt.includes('saveState = true'));
  assert.ok(navGraphKt.includes('restoreState = true'));
  assert.ok(dbModuleKt.includes('fallbackToDestructiveMigration(true)'));
  assert.ok(dbModuleKt.includes('provideRagDocumentDao'));

  // 7. CI workflow pins
  assert.ok(workflow.includes("java-version: '21'"));
  assert.ok(workflow.includes("gradle-version: '9.3.1'"));
  assert.ok(workflow.includes('gradle assembleRelease'));
  assert.ok(workflow.includes('keytool -genkeypair'));

  // 8. Metadata helper returns sorted files with accurate language tags
  const meta = getGeneratedAsmFilesMeta(DEFAULT_FERRITE_ASM_CONFIG);
  const asmMeta = meta.find((f) => f.path.endsWith('llm_asm_arm64_neon.S'));
  assert.ok(asmMeta);
  assert.equal(asmMeta.language, 'asm');
  assert.equal(asmMeta.category, 'native');
});

test('Ferrite ASM dynamic package ID updates Java paths and JNI symbols cleanly', () => {
  const customFiles = generateAsmAndroidProjectFiles({
    ...DEFAULT_FERRITE_ASM_CONFIG,
    packageId: 'org.bench.neon',
  });
  assert.ok(customFiles['app/src/main/java/org/bench/neon/MainActivity.kt']);
  assert.ok(
    customFiles['app/src/main/cpp/llm_asm_jni_bridge.cpp'].includes(
      'Java_org_bench_neon_data_engine_LlmAsmEngineImpl_nativeLoadModel',
    ),
  );
});

test('Ferrite ASM ZIP bundle places settings.gradle.kts at root with zero outer wrapper folder', () => {
  const files = generateAsmAndroidProjectFiles(DEFAULT_FERRITE_ASM_CONFIG);
  const zipBytes = buildZipBytes(files);
  assert.ok(zipBytes.length > 4096);
  // ZIP local file header magic PK\x03\x04
  assert.equal(zipBytes[0], 0x50);
  assert.equal(zipBytes[1], 0x4b);
  assert.equal(zipBytes[2], 0x03);
  assert.equal(zipBytes[3], 0x04);

  const decoded = new TextDecoder('latin1').decode(zipBytes);
  assert.ok(decoded.includes('settings.gradle.kts'));
  assert.ok(decoded.includes('.github/workflows/build-apk.yml'));
  assert.ok(!decoded.includes('gradle-wrapper.jar'));
});
