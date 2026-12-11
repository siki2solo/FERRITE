import { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Download } from 'lucide-react';
import {
  GEMMA_4_E2B_Q4_K_M_MIRRORS,
  LLAMA_3_2_1B_Q4_K_M_MIRRORS,
  QWEN2_5_0_5B_Q4_K_M_MIRRORS,
  QWEN3_0_6B_Q8_MIRRORS,
  SMOLLM2_135M_Q4_K_M_MIRRORS,
  type FerriteAsmConfig,
} from '../types/ferriteStudio';
import { copyTextSafely } from '../utils/clipboard';

export interface StandaloneStudioSummary {
  fileCount: number;
  totalKb: string;
  customInstructionsKb: string;
}

interface AsmImplementationSpecsProps {
  config: FerriteAsmConfig;
  fileCount: number;
  customInstructions?: string;
  standaloneBundleSummary?: StandaloneStudioSummary;
  standaloneMigrationScript?: string;
  onExportStandaloneStudio?: () => void;
}

const ASM_TERMUX_COMMAND = `mkdir -p ~/FERRITE_ASM && \\
cd ~/FERRITE_ASM && \\
rm -rf * .github .git && \\
unzip -o "$(ls -t ~/storage/downloads/ferrite-asm-project*.zip | head -n 1)" && \\
git init && \\
git config user.name "siki2solo" && \\
git config user.email "siki2solo@gmail.com" && \\
git add . && \\
git commit -m "ex-ASM Lab-Ferrite" && \\
git branch -M ex-asm-lab-ferrite && \\
git remote add origin https://github.com/siki2solo/FERRITE.git && \\
git push -u origin ex-asm-lab-ferrite --force`;

const ASM_INVARIANTS: Array<{ id: string; title: string; detail: string }> = [
  {
    id: '01',
    title: 'Zero Heavy AI Frameworks (~6.5 MB APK)',
    detail:
      'Excludes llama.cpp, LiteRT-LM, ONNX Runtime, Sherpa-ONNX, MediaPipe, bundled ML Kit weights, CameraX, and AccessibilityService completely. Uses only Jetpack Compose + Room + WorkManager + Play Services thin OCR client + one ~120 KB native library (libllm_asm_jni.so).',
  },
  {
    id: '02',
    title: 'Baseline ARMv8.0-A NEON Assembly Kernels (llm_asm_arm64_neon.S)',
    detail:
      'Implements ferrite_asm_q4_k_vec_dot, ferrite_asm_q6_k_vec_dot, ferrite_asm_f16_vec_dot, ferrite_asm_q8_0_vec_dot, ferrite_asm_q4_0_vec_dot, ferrite_asm_f32_vec_dot, ferrite_asm_rmsnorm_f32, and ferrite_asm_vec_mul_f32 compatible with every arm64-v8a Android 10–16+ phone.',
  },
  {
    id: '03',
    title: 'Multi-Family Templates, Gemma 4 E2B Forward Pass & Auto-Fit Ctx',
    detail:
      'Memory-maps GGUF tensors via POSIX mmap() across a persistent AsmThreadPool barrier, auto-detects ChatML, Llama-3, Gemma, and Gemma 4 (<|turn>/<|channel>thought) templates, executes Gemma 4 E2B PLE mmap streaming, 20/35 shared-KV aliasing, proportional RoPE, Q/K/V norms, GeGLU, and final logit softcapping, and auto-fits context length (512–2048) to live OS free RAM.',
  },
  {
    id: '04',
    title: 'Toggleable Native Camera OCR, Voice Mic, .txt BM25 RAG & TTS',
    detail:
      'Adds 4 individually toggleable native Android features directly inside the 2-tab Chat UI: FileProvider TakePicture + PickVisualMedia + Play Services OCR (with BitmapFactory fallback), Android SpeechRecognizer dictation, Room SQLite .txt BM25 document chat, and native Android TextToSpeech.',
  },
  {
    id: '05',
    title: '5 Curated Public GGUF Models + Copy Diagnostics (Zero HF Login)',
    detail:
      'Removes all Hugging Face Bearer token fields. WorkManager + OkHttp fetches SmolLM2-135M Q4_K_M, Qwen2.5-0.5B Q4_K_M, Qwen3-0.6B Q8_0, Llama-3.2-1B Q4_K_M, and Gemma 4 E2B Instruct Q4_K_M (skips ~900 MB mmproj-F16.gguf) via resumable HTTP Range .part, verifies 0x47475546 GGUF headers, and exposes native GGUF tensor + top-5 logit diagnostics via Copy Diagnostics.',
  },
  {
    id: '06',
    title: 'Sub-Minute GitHub Actions CI & 16 KB ELF Alignment',
    detail:
      'Skips git clone llama.cpp and sherpa-onnx AAR downloads entirely. Runs JDK 21 + AGP 9.1.1 + Gradle 9.3.1 + NDK r28 (28.0.13004108) with -Wl,-z,max-page-size=16384 and ephemeral PKCS12 release signing fallback.',
  },
];

export function AsmImplementationSpecs({
  config,
  fileCount,
  customInstructions,
  standaloneBundleSummary,
  standaloneMigrationScript,
  onExportStandaloneStudio,
}: AsmImplementationSpecsProps) {
  const [copiedTermux, setCopiedTermux] = useState(false);
  const [copiedInstructions, setCopiedInstructions] = useState(false);
  const [copiedMigration, setCopiedMigration] = useState(false);
  const [exportedStudio, setExportedStudio] = useState(false);
  const [showInstructionsPreview, setShowInstructionsPreview] = useState(false);

  const customInstructionsKb =
    standaloneBundleSummary?.customInstructionsKb ??
    (customInstructions
      ? (new TextEncoder().encode(customInstructions).length / 1024).toFixed(1)
      : '0.0');

  const handleCopyTermux = async () => {
    await copyTextSafely(ASM_TERMUX_COMMAND);
    setCopiedTermux(true);
    window.setTimeout(() => setCopiedTermux(false), 1800);
  };

  const handleCopyInstructions = async () => {
    if (!customInstructions) return;
    await copyTextSafely(customInstructions);
    setCopiedInstructions(true);
    window.setTimeout(() => setCopiedInstructions(false), 1800);
  };

  const handleCopyMigrationScript = async () => {
    if (!standaloneMigrationScript) return;
    await copyTextSafely(standaloneMigrationScript);
    setCopiedMigration(true);
    window.setTimeout(() => setCopiedMigration(false), 1800);
  };

  const handleExportStudio = () => {
    if (!onExportStandaloneStudio) return;
    onExportStandaloneStudio();
    setExportedStudio(true);
    window.setTimeout(() => setExportedStudio(false), 2400);
  };

  return (
    <div className="mx-auto max-w-[1200px] space-y-10 px-6 py-8">
      <section className="space-y-2 border-b border-[#1E1E2B] pb-6">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#F4F4F8]">
          Ferrite ASM Architecture &amp; CI Checklist
        </h1>
        <p className="max-w-3xl text-sm leading-relaxed text-[#9494A8]">
          Ultra-lean experimental build for {config.appName} ({config.packageId} · v
          {config.versionName} · build {config.versionCode} · {fileCount} root-level files)
          installing side-by-side next to Ferrite Full on arm64-v8a Android 10–16+.
        </p>
      </section>

      {/* Kernel, Native Tools & Mirror Matrix */}
      <section className="space-y-4">
        <h2 className="font-display text-base font-semibold text-[#F4F4F8]">
          01. Native ARM64 Kernels, Android Platform Tools &amp; Public GGUF Mirrors
        </h2>
        <div className="overflow-x-auto rounded-xl border border-[#1E1E2B] bg-[#0A0A0F]">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E1E2B] text-[#9494A8]">
                <th className="px-4 py-3 font-medium">Component</th>
                <th className="px-4 py-3 font-medium">Symbol / Source</th>
                <th className="px-4 py-3 font-medium">Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E1E2B]">
              <tr className="hover:bg-[#0D0D14]">
                <td className="px-4 py-3 font-medium text-[#F4F4F8]">Q8_0 &amp; Q4_0 Dot</td>
                <td className="px-4 py-3 font-mono text-[#818CF8]">
                  ferrite_asm_q8_0_vec_dot / q4_0
                </td>
                <td className="px-4 py-3 text-[#9494A8]">
                  Baseline ARMv8.0-A NEON int8→int16→int32 dot products + FP16 scale FMADD
                </td>
              </tr>
              <tr className="hover:bg-[#0D0D14]">
                <td className="px-4 py-3 font-medium text-[#F4F4F8]">Q4_K &amp; Q6_K Dot</td>
                <td className="px-4 py-3 font-mono text-[#818CF8]">
                  ferrite_asm_q4_k_vec_dot / q6_k
                </td>
                <td className="px-4 py-3 text-[#9494A8]">
                  144-byte Q4_K (8 sub-blocks) &amp; 210-byte Q6_K (16 sub-blocks) × Q8_0 activations
                </td>
              </tr>
              <tr className="hover:bg-[#0D0D14]">
                <td className="px-4 py-3 font-medium text-[#F4F4F8]">FP16 / FP32 &amp; Norms</td>
                <td className="px-4 py-3 font-mono text-[#818CF8]">
                  f16_vec_dot / f32_vec_dot / rmsnorm
                </td>
                <td className="px-4 py-3 text-[#9494A8]">
                  4-wide FCVTL/FMLA kernels for GQA attention, QK-Norm, SwiGLU, and LM head
                </td>
              </tr>
              <tr className="hover:bg-[#0D0D14]">
                <td className="px-4 py-3 font-medium text-[#F4F4F8]">
                  Gemma 4 E2B &amp; Diagnostics
                </td>
                <td className="px-4 py-3 font-mono text-[#818CF8]">
                  PLE mmap · Shared KV · nativeGetDiagnostics
                </td>
                <td className="px-4 py-3 text-[#9494A8]">
                  BF16/Q4_K/Q6_K/Q8_0 Gemma 4 forward pass (SWA/Global RoPE, Q/K/V norms, GeGLU,
                  softcap 30.0), auto-fit ctx, and top-5 logit telemetry
                </td>
              </tr>
              <tr className="hover:bg-[#0D0D14]">
                <td className="px-4 py-3 font-medium text-[#F4F4F8]">Native Tools (Toggleable)</td>
                <td className="px-4 py-3 font-mono text-[#818CF8]">
                  FileProvider · SpeechRecognizer · Room BM25 · TTS
                </td>
                <td className="px-4 py-3 text-[#9494A8]">
                  Camera/Gallery Play Services thin OCR (with BitmapFactory fallback), offline voice
                  dictation, Room .txt RAG, and Android TextToSpeech
                </td>
              </tr>
              <tr className="hover:bg-[#0D0D14]">
                <td className="px-4 py-3 font-medium text-[#F4F4F8]">SmolLM2-135M (105 MB)</td>
                <td className="px-4 py-3 font-mono text-[#D4D4E4]">
                  SmolLM2-135M-Instruct-Q4_K_M.gguf
                </td>
                <td className="px-4 py-3 font-mono text-[11px] text-[#9494A8]">
                  {SMOLLM2_135M_Q4_K_M_MIRRORS.map((u, idx) => (
                    <div key={u} className="truncate">
                      {idx + 1}. {u}
                    </div>
                  ))}
                </td>
              </tr>
              <tr className="hover:bg-[#0D0D14]">
                <td className="px-4 py-3 font-medium text-[#F4F4F8]">Qwen2.5-0.5B (398 MB)</td>
                <td className="px-4 py-3 font-mono text-[#D4D4E4]">
                  Qwen2.5-0.5B-Instruct-Q4_K_M.gguf
                </td>
                <td className="px-4 py-3 font-mono text-[11px] text-[#9494A8]">
                  {QWEN2_5_0_5B_Q4_K_M_MIRRORS.map((u, idx) => (
                    <div key={u} className="truncate">
                      {idx + 1}. {u}
                    </div>
                  ))}
                </td>
              </tr>
              <tr className="hover:bg-[#0D0D14]">
                <td className="px-4 py-3 font-medium text-[#F4F4F8]">Qwen3-0.6B (639 MB)</td>
                <td className="px-4 py-3 font-mono text-[#D4D4E4]">Qwen3-0.6B-Q8_0.gguf</td>
                <td className="px-4 py-3 font-mono text-[11px] text-[#9494A8]">
                  {QWEN3_0_6B_Q8_MIRRORS.map((u, idx) => (
                    <div key={u} className="truncate">
                      {idx + 1}. {u}
                    </div>
                  ))}
                </td>
              </tr>
              <tr className="hover:bg-[#0D0D14]">
                <td className="px-4 py-3 font-medium text-[#F4F4F8]">Llama-3.2-1B (808 MB)</td>
                <td className="px-4 py-3 font-mono text-[#D4D4E4]">
                  Llama-3.2-1B-Instruct-Q4_K_M.gguf
                </td>
                <td className="px-4 py-3 font-mono text-[11px] text-[#9494A8]">
                  {LLAMA_3_2_1B_Q4_K_M_MIRRORS.map((u, idx) => (
                    <div key={u} className="truncate">
                      {idx + 1}. {u}
                    </div>
                  ))}
                </td>
              </tr>
              <tr className="hover:bg-[#0D0D14]">
                <td className="px-4 py-3 font-medium text-[#F4F4F8]">
                  Gemma 4 E2B Text-Only (3.11 GB)
                </td>
                <td className="px-4 py-3 font-mono text-[#D4D4E4]">
                  gemma-4-E2B-it-Q4_K_M.gguf (skips mmproj)
                </td>
                <td className="px-4 py-3 font-mono text-[11px] text-[#9494A8]">
                  {GEMMA_4_E2B_Q4_K_M_MIRRORS.map((u, idx) => (
                    <div key={u} className="truncate">
                      {idx + 1}. {u}
                    </div>
                  ))}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Termux Script */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#F4F4F8]">
              02. Termux Extract &amp; Push (Separate Branch for Ferrite ASM)
            </h2>
            <p className="mt-0.5 text-xs text-[#9494A8]">
              Extracts ferrite-asm-project.zip at repository root and pushes to the
              ex-asm-lab-ferrite branch.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyTermux()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E1E2B] bg-[#0A0A0F] px-3 py-1.5 text-xs font-medium text-[#D4D4E4] hover:border-[#818CF8] hover:text-white whitespace-nowrap shrink-0"
          >
            {copiedTermux ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#22C55E]" aria-hidden="true" />
                <span>Copied Command</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copy Termux Script</span>
              </>
            )}
          </button>
        </div>
        <pre className="overflow-x-auto rounded-xl border border-[#1E1E2B] bg-[#06060A] p-4 font-mono text-xs leading-relaxed text-[#DCDCE8]">
          {ASM_TERMUX_COMMAND}
        </pre>
      </section>

      {/* Hardened Invariants */}
      <section className="space-y-4">
        <h2 className="font-display text-base font-semibold text-[#F4F4F8]">
          03. Enforced Experimental Build Invariants
        </h2>
        <div className="divide-y divide-[#1E1E2B] rounded-xl border border-[#1E1E2B] bg-[#0A0A0F]">
          {ASM_INVARIANTS.map((item) => (
            <div
              key={item.id}
              className="grid grid-cols-1 gap-2 px-5 py-4 md:grid-cols-[280px_1fr]"
            >
              <div className="text-xs font-semibold text-[#F4F4F8]">
                <span className="mr-2 font-mono tabular-nums text-[#818CF8]">{item.id}.</span>
                {item.title}
              </div>
              <p className="text-xs leading-relaxed text-[#9494A8]">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Standalone AI Studio Migration & Dedicated Custom Instructions */}
      {customInstructions && (
        <section className="space-y-4 border-t border-[#1E1E2B] pt-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-base font-semibold text-[#F4F4F8]">
                {onExportStandaloneStudio
                  ? '04. Migrate ASM-Lab to Standalone AI Studio Project'
                  : '04. Dedicated ASM-Lab Custom Instructions'}
              </h2>
              <p className="max-w-3xl text-xs leading-relaxed text-[#9494A8]">
                {onExportStandaloneStudio
                  ? 'Export a clean, ASM-only React + Vite + Express web studio ZIP (Simulator, Code Workbench, Specs & CI, all ARM64 NEON/Gemma 4 generators, and CUSTOM_INSTRUCTIONS.md) with zero Ferrite Full code or mode switcher—ready for GitHub Import in a new Google AI Studio project.'
                  : 'Copy these dedicated ASM-only Custom Instructions into Google AI Studio Build Settings so future edits preserve ARM64 NEON, Gemma 4, Gradle 9.3.1, and zero-bloat invariants without hitting the 24 KB truncation limit.'}
              </p>
            </div>
          </div>

          <div className="space-y-5 rounded-xl border border-[#1E1E2B] bg-[#0A0A0F] p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-[#F4F4F8]">
                  {onExportStandaloneStudio
                    ? 'ferrite-asm-studio-app.zip + CUSTOM_INSTRUCTIONS.md'
                    : 'CUSTOM_INSTRUCTIONS.md (Ferrite ASM Studio)'}
                </div>
                <div className="font-mono text-[11px] tabular-nums text-[#9494A8]">
                  {standaloneBundleSummary
                    ? `${standaloneBundleSummary.fileCount} web project files · ${standaloneBundleSummary.totalKb} KB · Custom Instructions ${customInstructionsKb} KB / 24 KB limit · ASM-only`
                    : `Custom Instructions ${customInstructionsKb} KB / 24 KB AI Studio limit · Zero truncation`}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {onExportStandaloneStudio && (
                  <button
                    type="button"
                    onClick={handleExportStudio}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#818CF8] px-4 py-2 text-xs font-semibold text-[#090912] transition-colors duration-150 hover:bg-[#6366F1] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#818CF8]"
                  >
                    {exportedStudio ? (
                      <>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Exported ASM Studio ZIP</span>
                      </>
                    ) : (
                      <>
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Export ASM Studio App (.zip)</span>
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleCopyInstructions()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E1E2B] bg-black px-3.5 py-2 text-xs font-medium text-[#D4D4E4] transition-colors duration-150 hover:border-[#818CF8] hover:text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#818CF8]"
                >
                  {copiedInstructions ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#22C55E]" aria-hidden="true" />
                      <span>Copied Custom Instructions</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy Custom Instructions</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setShowInstructionsPreview((v) => !v)}
                  aria-expanded={showInstructionsPreview}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E1E2B] bg-black px-3 py-2 text-xs font-medium text-[#9494A8] transition-colors duration-150 hover:border-[#2D2D42] hover:text-[#F4F4F8] whitespace-nowrap shrink-0"
                >
                  {showInstructionsPreview ? (
                    <>
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Hide Preview</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Preview Instructions</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {showInstructionsPreview && (
              <pre className="max-h-80 overflow-auto rounded-lg border border-[#1E1E2B] bg-[#06060A] p-4 font-mono text-[11px] leading-relaxed text-[#DCDCE8]">
                {customInstructions}
              </pre>
            )}

            {standaloneMigrationScript && (
              <div className="space-y-2.5 border-t border-[#1E1E2B] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-[#F4F4F8]">
                      Push Standalone Studio to 3rd Branch (asm-lab-studio in FERRITE.git)
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#9494A8]">
                      1. Download ferrite-asm-studio-app.zip above · 2. Run this in Termux to push
                      to the 3rd branch (asm-lab-studio) on siki2solo/FERRITE · 3. In a new Google
                      AI Studio project, choose Import from GitHub → siki2solo/FERRITE →
                      asm-lab-studio, then paste the Custom Instructions.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyMigrationScript()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E1E2B] bg-black px-3 py-1.5 text-xs font-medium text-[#D4D4E4] transition-colors duration-150 hover:border-[#818CF8] hover:text-white whitespace-nowrap shrink-0"
                  >
                    {copiedMigration ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#22C55E]" aria-hidden="true" />
                        <span>Copied Script</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Copy GitHub Migration Script</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="overflow-x-auto rounded-lg border border-[#1E1E2B] bg-[#06060A] p-3.5 font-mono text-[11px] leading-relaxed text-[#DCDCE8]">
                  {standaloneMigrationScript}
                </pre>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
