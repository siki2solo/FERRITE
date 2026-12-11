export type WorkspaceTier = 'COMPACT_1GB' | 'STANDARD_3GB';

export type PreferredBackend = 'AUTO' | 'FORCE_CPU' | 'FORCE_GPU';

export type AiModality =
  | 'TEXT_LLM'
  | 'MULTIMODAL_VLM'
  | 'ASR'
  | 'TTS'
  | 'OCR'
  | 'RAG';

export type EngineKind =
  | 'LLM_ASM_ARM64'
  | 'LLAMA_CPP'
  | 'LITERT_LM'
  | 'SHERPA_ONNX'
  | 'MEDIAPIPE_RAG';

export type StudioView = 'simulator' | 'workbench' | 'specs';

export type StudioAppMode = 'full' | 'asm';

export type PhoneTab = 'chat' | 'models';

export type FileCategory =
  | 'all'
  | 'gradle'
  | 'manifest'
  | 'native'
  | 'engines'
  | 'compose';

export interface FerriteConfig {
  appName: string;
  packageId: string;
  versionName: string;
  versionCode: number;
  workspaceTier: WorkspaceTier;
  preferredBackend: PreferredBackend;
  hfToken: string;
}

export interface FerriteAsmConfig {
  appName: string;
  packageId: string;
  versionName: string;
  versionCode: number;
  contextWindow: number;
  ramCeilingMb: number;
  threadCount: number;
}

export interface ConfigValidationError {
  field: keyof FerriteConfig;
  message: string;
}

export interface AsmConfigValidationError {
  field: keyof FerriteAsmConfig;
  message: string;
}

export interface LocalModelSpec {
  id: string;
  displayName: string;
  provider: string;
  fileName: string;
  format: 'gguf' | 'litertlm' | 'zip' | 'tflite';
  engine: EngineKind;
  modalities: AiModality[];
  recommendedTier: WorkspaceTier;
  fileSizeMb: number;
  estimatedRamMb: number;
  contextWindow: number;
  supportsThinking: boolean;
  supportsVision: boolean;
  downloadUrl: string;
  sha256: string;
  requiresHfToken: boolean;
  installed: boolean;
  isByom?: boolean;
  downloadState: 'idle' | 'downloading' | 'paused' | 'verifying' | 'installed' | 'error';
  downloadProgress: number;
  downloadError?: string;
}

export interface RuntimeTelemetryState {
  status: 'IDLE' | 'LOADING' | 'READY' | 'GENERATING' | 'ERROR';
  activeModelId: string | null;
  activeModelName: string | null;
  activeEngineLabel: string;
  activeBackendLabel: string;
  ramUsedMb: number;
  ramCeilingMb: number;
  tokensPerSec: number;
  lastFallbackNotice: string | null;
  lastError: string | null;
}

export interface SimChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  thinking?: string;
  thinkingMs?: number;
  tokensPerSec?: number;
  modelLabel?: string;
  attachmentLabel?: string;
  ragSources?: string[];
  timestamp: string;
}

export interface SimChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: SimChatMessage[];
}

export interface SimRagDocument {
  id: string;
  fileName: string;
  chunkCount: number;
  preview: string;
  chunks: string[];
  addedAt: string;
}

export interface GeneratedFileMeta {
  path: string;
  content: string;
  category: Exclude<FileCategory, 'all'>;
  language: 'kotlin' | 'cpp' | 'asm' | 'cmake' | 'xml' | 'yaml' | 'gradle' | 'properties' | 'proguard';
  bytes: number;
  lines: number;
}

export const WORKSPACE_SPECS: Record<
  WorkspaceTier,
  {
    label: string;
    shortLabel: string;
    ramCeilingMb: number;
    osSafetyBufferMb: number;
    defaultContext: number;
    flagshipModelId: string;
    summary: string;
  }
> = {
  COMPACT_1GB: {
    label: '1GB Compact Workspace',
    shortLabel: '1GB Compact',
    ramCeilingMb: 850,
    osSafetyBufferMb: 600,
    defaultContext: 1536,
    flagshipModelId: 'qwen3_0_6b_q8_asm',
    summary: 'Qwen3-0.6B Q8_0 (ARM64 NEON ASM) or Qwen3.5-0.8B Q4_K_M (llama.cpp) · n_ctx = 1536',
  },
  STANDARD_3GB: {
    label: '3GB Standard Workspace',
    shortLabel: '3GB Standard',
    ramCeilingMb: 2600,
    osSafetyBufferMb: 1500,
    defaultContext: 4096,
    flagshipModelId: 'gemma_4_e2b_litertlm',
    summary: 'Gemma 4 E2B (.litertlm) via LiteRT-LM · n_ctx = 4096 · vision + thinking + 1.5 GB OS buffer',
  },
};

export const DEFAULT_FERRITE_CONFIG: FerriteConfig = {
  appName: 'Ferrite',
  packageId: 'dev.ferrite.runtime',
  versionName: '1.3.0',
  versionCode: 4,
  workspaceTier: 'COMPACT_1GB',
  preferredBackend: 'AUTO',
  hfToken: '',
};

export const INITIAL_MODEL_CATALOG: LocalModelSpec[] = [
  {
    id: 'qwen3_0_6b_q8_asm',
    displayName: 'Qwen3-0.6B Q8_0 (ARM64 ASM)',
    provider: 'Alibaba Qwen · llm.asm NEON',
    fileName: 'Qwen3-0.6B-Q8_0.gguf',
    format: 'gguf',
    engine: 'LLM_ASM_ARM64',
    modalities: ['TEXT_LLM', 'RAG'],
    recommendedTier: 'COMPACT_1GB',
    fileSizeMb: 639,
    estimatedRamMb: 710,
    contextWindow: 1536,
    supportsThinking: true,
    supportsVision: false,
    downloadUrl:
      'https://huggingface.co/Qwen/Qwen3-0.6B-GGUF/resolve/main/Qwen3-0.6B-Q8_0.gguf',
    sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    requiresHfToken: false,
    installed: true,
    downloadState: 'installed',
    downloadProgress: 100,
  },
  {
    id: 'qwen3_5_0_8b_gguf',
    displayName: 'Qwen3.5-0.8B Instruct',
    provider: 'Alibaba Qwen',
    fileName: 'Qwen3.5-0.8B-Q4_K_M.gguf',
    format: 'gguf',
    engine: 'LLAMA_CPP',
    modalities: ['TEXT_LLM', 'RAG'],
    recommendedTier: 'COMPACT_1GB',
    fileSizeMb: 560,
    estimatedRamMb: 528,
    contextWindow: 1536,
    supportsThinking: true,
    supportsVision: false,
    downloadUrl:
      'https://huggingface.co/Qwen/Qwen3.5-0.8B-GGUF/resolve/main/Qwen3.5-0.8B-Q4_K_M.gguf',
    sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    requiresHfToken: false,
    installed: true,
    downloadState: 'installed',
    downloadProgress: 100,
  },
  {
    id: 'gemma_4_e2b_litertlm',
    displayName: 'Gemma 4 E2B Multimodal',
    provider: 'Google DeepMind',
    fileName: 'gemma-4-E2B-it.litertlm',
    format: 'litertlm',
    engine: 'LITERT_LM',
    modalities: ['TEXT_LLM', 'MULTIMODAL_VLM', 'RAG'],
    recommendedTier: 'STANDARD_3GB',
    fileSizeMb: 2580,
    estimatedRamMb: 2088,
    contextWindow: 4096,
    supportsThinking: true,
    supportsVision: true,
    downloadUrl:
      'https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/main/gemma-4-E2B-it.litertlm',
    sha256: 'a7ffc6f8bf1ed76651c14756a061d662f580ff4de43b49fa82d80a4b80f8434a',
    requiresHfToken: true,
    installed: false,
    downloadState: 'idle',
    downloadProgress: 0,
  },
  {
    id: 'whisper_tiny_asr',
    displayName: 'Whisper Tiny EN (Sherpa-ONNX)',
    provider: 'k2-fsa / OpenAI',
    fileName: 'sherpa-onnx-whisper-tiny.en.zip',
    format: 'zip',
    engine: 'SHERPA_ONNX',
    modalities: ['ASR'],
    recommendedTier: 'COMPACT_1GB',
    fileSizeMb: 112,
    estimatedRamMb: 145,
    contextWindow: 0,
    supportsThinking: false,
    supportsVision: false,
    downloadUrl:
      'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-whisper-tiny.en.zip',
    sha256: '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945',
    requiresHfToken: false,
    installed: true,
    downloadState: 'installed',
    downloadProgress: 100,
  },
  {
    id: 'kokoro_en_tts',
    displayName: 'Kokoro 82M EN TTS Bundle',
    provider: 'k2-fsa / Kokoro',
    fileName: 'kokoro-en-v0_19-int8.zip',
    format: 'zip',
    engine: 'SHERPA_ONNX',
    modalities: ['TTS'],
    recommendedTier: 'COMPACT_1GB',
    fileSizeMb: 94,
    estimatedRamMb: 120,
    contextWindow: 0,
    supportsThinking: false,
    supportsVision: false,
    downloadUrl:
      'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-en-v0_19-int8.zip',
    sha256: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
    requiresHfToken: false,
    installed: true,
    downloadState: 'installed',
    downloadProgress: 100,
  },
  {
    id: 'mediapipe_minilm_rag',
    displayName: 'All-MiniLM-L6-v2 Embedder',
    provider: 'MediaPipe Text',
    fileName: 'universal_sentence_encoder.tflite',
    format: 'tflite',
    engine: 'MEDIAPIPE_RAG',
    modalities: ['RAG'],
    recommendedTier: 'COMPACT_1GB',
    fileSizeMb: 28,
    estimatedRamMb: 64,
    contextWindow: 512,
    supportsThinking: false,
    supportsVision: false,
    downloadUrl:
      'https://storage.googleapis.com/mediapipe-models/text_embedder/universal_sentence_encoder/float32/latest/universal_sentence_encoder.tflite',
    sha256: '6b86b273ff34fce19d6b804eff5a3f5747ada4eaa22f1d49c01e52ddb7875b4b',
    requiresHfToken: false,
    installed: true,
    downloadState: 'installed',
    downloadProgress: 100,
  },
];

export interface AsmFeatureToggles {
  cameraEnabled: boolean;
  micEnabled: boolean;
  ragEnabled: boolean;
  ttsAutoRead: boolean;
}

export const DEFAULT_ASM_FEATURE_TOGGLES: AsmFeatureToggles = {
  cameraEnabled: true,
  micEnabled: true,
  ragEnabled: true,
  ttsAutoRead: false,
};

export const DEFAULT_FERRITE_ASM_CONFIG: FerriteAsmConfig = {
  appName: 'Ferrite ASM',
  packageId: 'dev.ferrite.asm',
  versionName: '1.2.0',
  versionCode: 3,
  contextWindow: 1536,
  ramCeilingMb: 1200,
  threadCount: 4,
};

export const SMOLLM2_135M_Q4_K_M_MIRRORS: string[] = [
  'https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF/resolve/main/SmolLM2-135M-Instruct-Q4_K_M.gguf',
  'https://hf-mirror.com/bartowski/SmolLM2-135M-Instruct-GGUF/resolve/main/SmolLM2-135M-Instruct-Q4_K_M.gguf',
];

export const QWEN2_5_0_5B_Q4_K_M_MIRRORS: string[] = [
  'https://huggingface.co/bartowski/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/Qwen2.5-0.5B-Instruct-Q4_K_M.gguf',
  'https://hf-mirror.com/bartowski/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/Qwen2.5-0.5B-Instruct-Q4_K_M.gguf',
];

export const QWEN3_0_6B_Q8_MIRRORS: string[] = [
  'https://huggingface.co/Qwen/Qwen3-0.6B-GGUF/resolve/main/Qwen3-0.6B-Q8_0.gguf',
  'https://www.modelscope.cn/models/Qwen/Qwen3-0.6B-GGUF/resolve/master/Qwen3-0.6B-Q8_0.gguf',
  'https://huggingface.co/bartowski/Qwen_Qwen3-0.6B-GGUF/resolve/main/Qwen_Qwen3-0.6B-Q8_0.gguf',
];

export const LLAMA_3_2_1B_Q4_K_M_MIRRORS: string[] = [
  'https://huggingface.co/bartowski/Llama-3.2-1B-Instruct-GGUF/resolve/main/Llama-3.2-1B-Instruct-Q4_K_M.gguf',
  'https://hf-mirror.com/bartowski/Llama-3.2-1B-Instruct-GGUF/resolve/main/Llama-3.2-1B-Instruct-Q4_K_M.gguf',
];

export const GEMMA_4_E2B_Q4_K_M_MIRRORS: string[] = [
  'https://huggingface.co/unsloth/gemma-4-E2B-it-GGUF/resolve/main/gemma-4-E2B-it-Q4_K_M.gguf',
  'https://hf-mirror.com/unsloth/gemma-4-E2B-it-GGUF/resolve/main/gemma-4-E2B-it-Q4_K_M.gguf',
];

export const INITIAL_ASM_MODEL_CATALOG: LocalModelSpec[] = [
  {
    id: 'smollm2_135m_q4_k_m_asm',
    displayName: 'SmolLM2-135M Instruct Q4_K_M (ARM64 ASM)',
    provider: 'HuggingFaceTB · bartowski · llm.asm NEON',
    fileName: 'SmolLM2-135M-Instruct-Q4_K_M.gguf',
    format: 'gguf',
    engine: 'LLM_ASM_ARM64',
    modalities: ['TEXT_LLM', 'RAG'],
    recommendedTier: 'COMPACT_1GB',
    fileSizeMb: 105,
    estimatedRamMb: 165,
    contextWindow: 1536,
    supportsThinking: false,
    supportsVision: false,
    downloadUrl: SMOLLM2_135M_Q4_K_M_MIRRORS[0],
    sha256: '',
    requiresHfToken: false,
    installed: false,
    downloadState: 'idle',
    downloadProgress: 0,
  },
  {
    id: 'qwen2_5_0_5b_q4_k_m_asm',
    displayName: 'Qwen2.5-0.5B Instruct Q4_K_M (ARM64 ASM)',
    provider: 'Alibaba Qwen · bartowski · llm.asm NEON',
    fileName: 'Qwen2.5-0.5B-Instruct-Q4_K_M.gguf',
    format: 'gguf',
    engine: 'LLM_ASM_ARM64',
    modalities: ['TEXT_LLM', 'RAG'],
    recommendedTier: 'COMPACT_1GB',
    fileSizeMb: 398,
    estimatedRamMb: 520,
    contextWindow: 1536,
    supportsThinking: false,
    supportsVision: false,
    downloadUrl: QWEN2_5_0_5B_Q4_K_M_MIRRORS[0],
    sha256: '',
    requiresHfToken: false,
    installed: false,
    downloadState: 'idle',
    downloadProgress: 0,
  },
  {
    id: 'qwen3_0_6b_q8_asm',
    displayName: 'Qwen3-0.6B Q8_0 (ARM64 ASM)',
    provider: 'Alibaba Qwen · llm.asm NEON',
    fileName: 'Qwen3-0.6B-Q8_0.gguf',
    format: 'gguf',
    engine: 'LLM_ASM_ARM64',
    modalities: ['TEXT_LLM', 'RAG'],
    recommendedTier: 'COMPACT_1GB',
    fileSizeMb: 639,
    estimatedRamMb: 710,
    contextWindow: 1536,
    supportsThinking: true,
    supportsVision: false,
    downloadUrl: QWEN3_0_6B_Q8_MIRRORS[0],
    sha256: '',
    requiresHfToken: false,
    installed: false,
    downloadState: 'idle',
    downloadProgress: 0,
  },
  {
    id: 'llama_3_2_1b_q4_k_m_asm',
    displayName: 'Llama-3.2-1B Instruct Q4_K_M (ARM64 ASM)',
    provider: 'Meta · bartowski · llm.asm NEON',
    fileName: 'Llama-3.2-1B-Instruct-Q4_K_M.gguf',
    format: 'gguf',
    engine: 'LLM_ASM_ARM64',
    modalities: ['TEXT_LLM', 'RAG'],
    recommendedTier: 'COMPACT_1GB',
    fileSizeMb: 808,
    estimatedRamMb: 1050,
    contextWindow: 2048,
    supportsThinking: false,
    supportsVision: false,
    downloadUrl: LLAMA_3_2_1B_Q4_K_M_MIRRORS[0],
    sha256: '',
    requiresHfToken: false,
    installed: false,
    downloadState: 'idle',
    downloadProgress: 0,
  },
  {
    id: 'gemma_4_e2b_q4_k_m_asm',
    displayName: 'Gemma 4 E2B Instruct Q4_K_M (Experimental ASM)',
    provider: 'Google DeepMind · unsloth · Text + OCR · Auto-fit ctx',
    fileName: 'gemma-4-E2B-it-Q4_K_M.gguf',
    format: 'gguf',
    engine: 'LLM_ASM_ARM64',
    modalities: ['TEXT_LLM', 'RAG'],
    recommendedTier: 'STANDARD_3GB',
    fileSizeMb: 3110,
    estimatedRamMb: 3450,
    contextWindow: 2048,
    supportsThinking: true,
    supportsVision: false,
    downloadUrl: GEMMA_4_E2B_Q4_K_M_MIRRORS[0],
    sha256: '',
    requiresHfToken: false,
    installed: false,
    downloadState: 'idle',
    downloadProgress: 0,
  },
];


