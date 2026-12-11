import { useEffect, useMemo, useRef, useState } from 'react';
import { TopBar } from './components/TopBar';
import { AsmSimulator } from './components/AsmSimulator';
import { AsmCodeWorkbench } from './components/AsmCodeWorkbench';
import { AsmImplementationSpecs } from './components/AsmImplementationSpecs';
import {
  generateAsmAndroidProjectFiles,
  getGeneratedAsmFilesMeta,
  validateAsmProjectConfig,
} from './data/asmProjectGenerator';
import { buildAsmCustomInstructions } from './data/asmCustomInstructions';
import {
  DEFAULT_FERRITE_ASM_CONFIG,
  INITIAL_ASM_MODEL_CATALOG,
  type FerriteAsmConfig,
  type LocalModelSpec,
  type RuntimeTelemetryState,
  type StudioView,
} from './types/ferriteStudio';
import { downloadZipArchive } from './utils/zipExport';

const ASM_CONFIG_STORAGE_KEY = 'ferrite_asm_studio_config_v1';

function loadInitialAsmConfig(): FerriteAsmConfig {
  try {
    const raw = window.localStorage.getItem(ASM_CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_FERRITE_ASM_CONFIG;
    const parsed = JSON.parse(raw) as Partial<FerriteAsmConfig>;
    return {
      ...DEFAULT_FERRITE_ASM_CONFIG,
      ...parsed,
      versionCode: Number.isFinite(parsed.versionCode)
        ? Number(parsed.versionCode)
        : DEFAULT_FERRITE_ASM_CONFIG.versionCode,
      contextWindow: Number.isFinite(parsed.contextWindow)
        ? Number(parsed.contextWindow)
        : DEFAULT_FERRITE_ASM_CONFIG.contextWindow,
      ramCeilingMb: Number.isFinite(parsed.ramCeilingMb)
        ? Number(parsed.ramCeilingMb)
        : DEFAULT_FERRITE_ASM_CONFIG.ramCeilingMb,
      threadCount: Number.isFinite(parsed.threadCount)
        ? Number(parsed.threadCount)
        : DEFAULT_FERRITE_ASM_CONFIG.threadCount,
    };
  } catch {
    return DEFAULT_FERRITE_ASM_CONFIG;
  }
}

export default function App() {
  const [activeView, setActiveView] = useState<StudioView>('simulator');
  const [asmConfig, setAsmConfig] = useState<FerriteAsmConfig>(() => loadInitialAsmConfig());
  const [asmModels, setAsmModels] = useState<LocalModelSpec[]>(() =>
    INITIAL_ASM_MODEL_CATALOG.map((m) => ({ ...m })),
  );
  const [asmRuntime, setAsmRuntime] = useState<RuntimeTelemetryState>(() => ({
    status: 'IDLE',
    activeModelId: null,
    activeModelName: null,
    activeEngineLabel: 'llm.asm',
    activeBackendLabel: 'Standby',
    ramUsedMb: 64,
    ramCeilingMb: DEFAULT_FERRITE_ASM_CONFIG.ramCeilingMb,
    tokensPerSec: 0,
    lastFallbackNotice: null,
    lastError: null,
  }));
  const [exportSuccessLabel, setExportSuccessLabel] = useState<string | null>(null);
  const asmDownloadTimersRef = useRef<Record<string, number>>({});

  useEffect(() => {
    try {
      window.localStorage.setItem(ASM_CONFIG_STORAGE_KEY, JSON.stringify(asmConfig));
    } catch {
      // Ignore storage quota errors in sandboxed iframes
    }
  }, [asmConfig]);

  useEffect(() => {
    const asmTimers = asmDownloadTimersRef.current;
    return () => {
      Object.values(asmTimers).forEach((timerId) => window.clearInterval(timerId));
    };
  }, []);

  const asmValidationErrors = useMemo(() => validateAsmProjectConfig(asmConfig), [asmConfig]);
  const generatedAsmFilesMeta = useMemo(() => getGeneratedAsmFilesMeta(asmConfig), [asmConfig]);
  const customInstructions = useMemo(() => buildAsmCustomInstructions(asmConfig), [asmConfig]);

  const handlePatchAsmConfig = (patch: Partial<FerriteAsmConfig>) => {
    setAsmConfig((prev) => {
      const next = { ...prev, ...patch };
      if (patch.ramCeilingMb !== undefined) {
        setAsmRuntime((r) => ({ ...r, ramCeilingMb: next.ramCeilingMb }));
      }
      return next;
    });
  };

  const handleDownloadBundle = () => {
    if (asmValidationErrors.length > 0) return;
    const files = generateAsmAndroidProjectFiles(asmConfig);
    downloadZipArchive(files, 'ferrite-asm-project.zip');
    setExportSuccessLabel(`Exported ${Object.keys(files).length} ASM files`);
    window.setTimeout(() => setExportSuccessLabel(null), 2600);
  };

  const handleAsmLoadModel = async (
    model: LocalModelSpec,
    autoRaiseCeiling = false,
  ): Promise<boolean> => {
    const requiredRam = 64 + model.estimatedRamMb;
    const effectiveCeiling = autoRaiseCeiling
      ? Math.min(6144, Math.max(asmConfig.ramCeilingMb, requiredRam + 150))
      : asmConfig.ramCeilingMb;
    if (autoRaiseCeiling && effectiveCeiling > asmConfig.ramCeilingMb) {
      setAsmConfig((prev) => ({ ...prev, ramCeilingMb: effectiveCeiling }));
    }
    const quantTag = /q4_k/i.test(model.fileName)
      ? 'Q4_K_M'
      : /q4_0/i.test(model.fileName)
        ? 'Q4_0'
        : /q8_0/i.test(model.fileName)
          ? 'Q8_0'
          : 'GGUF';

    setAsmRuntime((prev) => ({
      ...prev,
      status: 'LOADING',
      activeModelId: model.id,
      activeModelName: model.displayName,
      activeEngineLabel: 'llm.asm',
      activeBackendLabel: 'Mapping GGUF...',
      ramCeilingMb: effectiveCeiling,
      lastError: null,
    }));

    await new Promise((resolve) => window.setTimeout(resolve, 260));

    if (requiredRam > effectiveCeiling) {
      setAsmRuntime((prev) => ({
        ...prev,
        status: 'ERROR',
        activeModelId: null,
        activeModelName: null,
        activeEngineLabel: 'llm.asm',
        activeBackendLabel: 'Standby',
        ramUsedMb: 64,
        lastError: `${model.displayName} needs ~${requiredRam} MB RAM (ceiling is ${effectiveCeiling} MB). Raise RAM ceiling in Config or tap Raise & Load.`,
      }));
      return false;
    }

    const effectiveCtx =
      model.estimatedRamMb >= 2500
        ? Math.min(model.contextWindow, effectiveCeiling >= 4200 ? 2048 : 1024)
        : asmConfig.contextWindow;
    const ctxTag =
      model.estimatedRamMb >= 2500 ? `${effectiveCtx} ctx (auto)` : `${effectiveCtx} ctx`;

    setAsmRuntime((prev) => ({
      ...prev,
      status: 'READY',
      activeModelId: model.id,
      activeModelName: model.displayName,
      activeEngineLabel: 'llm.asm',
      activeBackendLabel: `ARM64 NEON ${quantTag} · ${ctxTag}`,
      ramUsedMb: requiredRam,
      ramCeilingMb: effectiveCeiling,
      tokensPerSec: 0,
      lastError: null,
    }));
    return true;
  };

  const handleAsmUnloadModel = () => {
    setAsmRuntime((prev) => ({
      ...prev,
      status: 'IDLE',
      activeModelId: null,
      activeModelName: null,
      activeEngineLabel: 'llm.asm',
      activeBackendLabel: 'Standby',
      ramUsedMb: 64,
      tokensPerSec: 0,
      lastError: null,
    }));
  };

  const handleAsmStartDownload = (modelId: string) => {
    if (asmDownloadTimersRef.current[modelId]) {
      window.clearInterval(asmDownloadTimersRef.current[modelId]);
    }
    setAsmModels((prev) =>
      prev.map((m) =>
        m.id === modelId
          ? {
              ...m,
              downloadState: 'downloading',
              downloadError: undefined,
              downloadProgress: Math.max(m.downloadProgress, 8),
            }
          : m,
      ),
    );
    asmDownloadTimersRef.current[modelId] = window.setInterval(() => {
      setAsmModels((prev) =>
        prev.map((m) => {
          if (m.id !== modelId) return m;
          const next = Math.min(100, m.downloadProgress + 18);
          if (next >= 100) {
            window.clearInterval(asmDownloadTimersRef.current[modelId]);
            delete asmDownloadTimersRef.current[modelId];
            window.setTimeout(() => {
              setAsmModels((curr) =>
                curr.map((item) =>
                  item.id === modelId
                    ? {
                        ...item,
                        installed: true,
                        downloadState: 'installed',
                        downloadProgress: 100,
                      }
                    : item,
                ),
              );
            }, 300);
            return { ...m, downloadProgress: 100, downloadState: 'verifying' };
          }
          return { ...m, downloadProgress: next, downloadState: 'downloading' };
        }),
      );
    }, 120);
  };

  const handleAsmPauseDownload = (modelId: string) => {
    if (asmDownloadTimersRef.current[modelId]) {
      window.clearInterval(asmDownloadTimersRef.current[modelId]);
      delete asmDownloadTimersRef.current[modelId];
    }
    setAsmModels((prev) =>
      prev.map((m) => (m.id === modelId ? { ...m, downloadState: 'paused' } : m)),
    );
  };

  const handleAsmDeleteModel = (modelId: string) => {
    handleAsmPauseDownload(modelId);
    if (asmRuntime.activeModelId === modelId) {
      handleAsmUnloadModel();
    }
    setAsmModels((prev) =>
      prev
        .filter((m) => !(m.id === modelId && m.isByom))
        .map((m) =>
          m.id === modelId
            ? {
                ...m,
                installed: false,
                downloadState: 'idle',
                downloadProgress: 0,
                downloadError: undefined,
              }
            : m,
        ),
    );
  };

  const handleAsmImportByomModel = (
    fileName: string,
    sizeMb: number,
    magicBytes: Uint8Array,
  ): string => {
    const lower = fileName.toLowerCase();
    if (!lower.endsWith('.gguf')) {
      return 'Unsupported file: Ferrite ASM accepts Q4_K_M or Q8_0 .gguf models.';
    }
    const isValidGguf =
      magicBytes.length >= 4 &&
      magicBytes[0] === 0x47 &&
      magicBytes[1] === 0x47 &&
      magicBytes[2] === 0x55 &&
      magicBytes[3] === 0x46;
    if (!isValidGguf) {
      return 'Invalid GGUF magic header (expected 0x47475546 "GGUF").';
    }
    const id = `asm_byom_${fileName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
    const imported: LocalModelSpec = {
      id,
      displayName: `${fileName.replace(/\.gguf$/i, '')} (BYOM ASM)`,
      provider: 'Local SAF Import · llm.asm',
      fileName,
      format: 'gguf',
      engine: 'LLM_ASM_ARM64',
      modalities: ['TEXT_LLM'],
      recommendedTier: 'COMPACT_1GB',
      fileSizeMb: sizeMb,
      estimatedRamMb: Math.round(sizeMb * 1.15),
      contextWindow: asmConfig.contextWindow,
      supportsThinking: true,
      supportsVision: false,
      downloadUrl: '',
      sha256: '',
      requiresHfToken: false,
      installed: true,
      isByom: true,
      downloadState: 'installed',
      downloadProgress: 100,
    };
    setAsmModels((prev) => [...prev.filter((m) => m.id !== id), imported]);
    return `Verified GGUF magic header and imported ${fileName} (${sizeMb} MB).`;
  };

  const buildAsmDiagnostics = (): string => {
    const installedNames = asmModels.filter((m) => m.installed).map((m) => m.fileName);
    const isGemma4Loaded = asmRuntime.activeModelId === 'gemma_4_e2b_q4_k_m_asm';
    const nativePreview = isGemma4Loaded
      ? 'arch=gemma4 quant=Q4_K_M layers=35 dim=1536 kvAlloc=15/35 sharedKv=20 pleDim=256 (mmap) swa=512 softcap=30.0 tpl=gemma4'
      : asmRuntime.activeModelId
        ? `arch=llama/qwen quant=${asmRuntime.activeBackendLabel} ctx=${asmConfig.contextWindow} mmap=zero-copy`
        : 'Standby (no GGUF loaded)';
    return [
      '=== Ferrite ASM Diagnostics ===',
      `App: ${asmConfig.packageId} v${asmConfig.versionName} (build ${asmConfig.versionCode})`,
      'Target: arm64-v8a · Android 10-16+ · libllm_asm_jni.so (zero llama.cpp)',
      `Config: ${asmConfig.contextWindow} base ctx (auto-fit) · ${asmConfig.threadCount} threads · ${asmConfig.ramCeilingMb} MB ceiling`,
      `Active Model: ${asmRuntime.activeModelName ?? 'None'}`,
      `Engine / Backend: ${asmRuntime.activeEngineLabel} / ${asmRuntime.activeBackendLabel}`,
      `RAM Used: ${asmRuntime.ramUsedMb} MB / ${asmRuntime.ramCeilingMb} MB`,
      `Installed Models (${installedNames.length}): ${installedNames.join(', ') || 'None'}`,
      asmRuntime.lastError ? `Last Error: ${asmRuntime.lastError}` : null,
      '--- Native llm.asm GGUF & Token Diagnostics ---',
      nativePreview,
    ]
      .filter(Boolean)
      .join('\n');
  };

  const totalAsmBytesKb = useMemo(
    () => (generatedAsmFilesMeta.reduce((acc, f) => acc + f.bytes, 0) / 1024).toFixed(1),
    [generatedAsmFilesMeta],
  );

  return (
    <div className="min-h-screen bg-black text-[#F4F4F8]">
      <TopBar
        activeView={activeView}
        onSelectView={setActiveView}
        onDownloadBundle={handleDownloadBundle}
        canDownload={asmValidationErrors.length === 0}
        exportSuccessLabel={exportSuccessLabel}
      />

      <main>
        {activeView === 'simulator' && (
          <div className="mx-auto grid max-w-[1440px] grid-cols-1 items-start gap-8 px-6 py-7 lg:grid-cols-[400px_1fr]">
            {/* Left ASM Lab Control Rail */}
            <section className="space-y-6 rounded-xl border border-[#1E1E2B] bg-[#0A0A0F] p-6">
              <div className="space-y-1.5">
                <h1 className="font-display text-xl font-bold tracking-tight text-[#F4F4F8]">
                  Ferrite ASM Experimental Lab
                </h1>
                <p className="text-xs leading-relaxed text-[#9494A8]">
                  Ultra-lean Android runtime ({asmConfig.packageId}) powered strictly by the
                  standalone ARM64 NEON assembly engine (llm.asm) for Q4_K_M &amp; Q8_0 GGUF
                  models, with zero Hugging Face login and zero heavy AI SDKs.
                </p>
              </div>

              <div className="space-y-2 border-t border-[#1E1E2B] pt-5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[#D4D4E4]">Engine Footprint</span>
                  <span className="font-mono text-[11px] tabular-nums text-[#22C55E]">
                    ~6.5 MB APK · Native I/O
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-[#9494A8]">
                  Keeps 2 tabs (Chat + Models) with optional toggles for Camera/Gallery OCR, Mic
                  voice input, .txt RAG, and TTS read-aloud plus 5 curated GGUF models including
                  experimental Gemma 4 E2B text inference.
                </p>
              </div>

              {/* ASM Runtime Parameters */}
              <div className="space-y-3 border-t border-[#1E1E2B] pt-5">
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label
                      htmlFor="asm-sim-ctx"
                      className="mb-1 block text-[11px] text-[#9494A8]"
                    >
                      Context (n_ctx)
                    </label>
                    <input
                      id="asm-sim-ctx"
                      type="number"
                      min={512}
                      max={4096}
                      step={256}
                      value={asmConfig.contextWindow}
                      onChange={(e) =>
                        handlePatchAsmConfig({
                          contextWindow: Number.parseInt(e.target.value || '1536', 10),
                        })
                      }
                      className="w-full rounded-lg border border-[#1E1E2B] bg-black px-2 py-1.5 font-mono text-xs tabular-nums text-[#F4F4F8] focus:border-[#818CF8] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="asm-sim-ram"
                      className="mb-1 block text-[11px] text-[#9494A8]"
                    >
                      RAM Ceiling
                    </label>
                    <input
                      id="asm-sim-ram"
                      type="number"
                      min={512}
                      max={6144}
                      step={50}
                      value={asmConfig.ramCeilingMb}
                      onChange={(e) =>
                        handlePatchAsmConfig({
                          ramCeilingMb: Number.parseInt(e.target.value || '1200', 10),
                        })
                      }
                      className="w-full rounded-lg border border-[#1E1E2B] bg-black px-2 py-1.5 font-mono text-xs tabular-nums text-[#F4F4F8] focus:border-[#818CF8] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="asm-sim-threads"
                      className="mb-1 block text-[11px] text-[#9494A8]"
                    >
                      NEON Threads
                    </label>
                    <input
                      id="asm-sim-threads"
                      type="number"
                      min={1}
                      max={8}
                      value={asmConfig.threadCount}
                      onChange={(e) =>
                        handlePatchAsmConfig({
                          threadCount: Number.parseInt(e.target.value || '4', 10),
                        })
                      }
                      className="w-full rounded-lg border border-[#1E1E2B] bg-black px-2 py-1.5 font-mono text-xs tabular-nums text-[#F4F4F8] focus:border-[#818CF8] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="asm-app-name"
                      className="mb-1 block text-[11px] text-[#9494A8]"
                    >
                      App Name
                    </label>
                    <input
                      id="asm-app-name"
                      type="text"
                      value={asmConfig.appName}
                      onChange={(e) => handlePatchAsmConfig({ appName: e.target.value })}
                      className="w-full rounded-lg border border-[#1E1E2B] bg-black px-2.5 py-1.5 text-xs text-[#F4F4F8] focus:border-[#818CF8] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="asm-ver" className="mb-1 block text-[11px] text-[#9494A8]">
                      Version · Build
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        id="asm-ver"
                        type="text"
                        value={asmConfig.versionName}
                        onChange={(e) =>
                          handlePatchAsmConfig({ versionName: e.target.value.trim() })
                        }
                        className="w-full rounded-lg border border-[#1E1E2B] bg-black px-2.5 py-1.5 font-mono text-xs tabular-nums text-[#F4F4F8] focus:border-[#818CF8] focus:outline-none"
                      />
                      <input
                        aria-label="ASM version code"
                        type="number"
                        min={1}
                        value={asmConfig.versionCode}
                        onChange={(e) =>
                          handlePatchAsmConfig({
                            versionCode: Number.parseInt(e.target.value || '1', 10),
                          })
                        }
                        className="w-14 rounded-lg border border-[#1E1E2B] bg-black px-2 py-1.5 font-mono text-xs tabular-nums text-[#F4F4F8] focus:border-[#818CF8] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label htmlFor="asm-pkg" className="mb-1 block text-[11px] text-[#9494A8]">
                    Package ID (side-by-side installable)
                  </label>
                  <input
                    id="asm-pkg"
                    type="text"
                    value={asmConfig.packageId}
                    onChange={(e) => handlePatchAsmConfig({ packageId: e.target.value.trim() })}
                    className="w-full rounded-lg border border-[#1E1E2B] bg-black px-2.5 py-1.5 font-mono text-xs text-[#F4F4F8] focus:border-[#818CF8] focus:outline-none"
                  />
                </div>

                {asmValidationErrors.length > 0 && (
                  <div className="rounded-lg border border-[#EF4444]/40 bg-[#14090A] px-3 py-2 text-[11px] text-[#EF4444]">
                    {asmValidationErrors[0].message}
                  </div>
                )}
              </div>

              {/* ASM Bundle Snapshot */}
              <div className="flex items-center justify-between border-t border-[#1E1E2B] pt-4 text-[11px] text-[#9494A8]">
                <span className="font-mono tabular-nums">
                  {generatedAsmFilesMeta.length} files · {totalAsmBytesKb} KB · NDK r28
                </span>
                <button
                  type="button"
                  onClick={() => setActiveView('workbench')}
                  className="font-medium text-[#818CF8] hover:text-[#A78BFA]"
                >
                  Inspect ASM Code
                </button>
              </div>
            </section>

            {/* Right Interactive Ferrite ASM Phone Stage */}
            <section className="flex flex-col items-center justify-start">
              <AsmSimulator
                config={asmConfig}
                models={asmModels}
                runtime={asmRuntime}
                onLoadModel={handleAsmLoadModel}
                onUnloadModel={handleAsmUnloadModel}
                onStartDownload={handleAsmStartDownload}
                onPauseDownload={handleAsmPauseDownload}
                onDeleteModel={handleAsmDeleteModel}
                onImportByomModel={handleAsmImportByomModel}
                onUpdateRuntimeTelemetry={(patch) =>
                  setAsmRuntime((prev) => ({ ...prev, ...patch }))
                }
                onBuildDiagnostics={buildAsmDiagnostics}
              />
            </section>
          </div>
        )}

        {activeView === 'workbench' && (
          <AsmCodeWorkbench
            config={asmConfig}
            validationErrors={asmValidationErrors}
            files={generatedAsmFilesMeta}
            onChangeConfig={handlePatchAsmConfig}
          />
        )}

        {activeView === 'specs' && (
          <AsmImplementationSpecs
            config={asmConfig}
            fileCount={generatedAsmFilesMeta.length}
            customInstructions={customInstructions}
          />
        )}
      </main>
    </div>
  );
}
