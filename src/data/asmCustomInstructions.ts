import type { FerriteAsmConfig } from '../types/ferriteStudio';

/**
 * Generates dedicated, untruncated (< 10 KB) Custom Instructions tailored
 * exclusively for a standalone Ferrite ASM Studio Google AI Studio project.
 */
export function buildAsmCustomInstructions(config: FerriteAsmConfig): string {
  return `################################################################################
FERRITE ASM STUDIO — MASTER CUSTOM INSTRUCTIONS & ARCHITECTURE BLUEPRINT
(Standalone Experimental ARM64 NEON Assembly Android AI Workbench)
################################################################################

================================================================================
1. MISSION & HARD BOUNDARIES (DO NOT VIOLATE)
================================================================================

This Google AI Studio project is **Ferrite ASM Studio** — a standalone React +
Vite + Tailwind + Express workbench that simulates, inspects, and exports the
ultra-lean **Ferrite ASM** Android APK (~6.5 MB, package \`${config.packageId}\`)
as a root-level ZIP (\`ferrite-asm-project.zip\`, zero outer wrapper folder).

NON-NEGOTIABLE INVARIANTS:
1. **Zero Heavy AI SDK Bloat**: NEVER add \`llama.cpp\`, \`litertlm\`,
   \`onnxruntime\`, \`sherpa-onnx\`, \`mediapipe\`, bundled
   \`com.google.mlkit:text-recognition\`, \`camera-core\`, or
   \`BIND_ACCESSIBILITY_SERVICE\` to Gradle, CMake, Manifest, or CI.
2. **Single Native Library (~120 KB)**: All LLM inference executes through
   \`libllm_asm_jni.so\` (\`llm_asm_arm64_neon.S\` + \`llm_asm_jni_bridge.cpp\`)
   compiled strictly for \`arm64-v8a\` with 16 KB ELF alignment.
3. **Zero Hugging Face Login / Tokens**: Never add HF Bearer token fields or
   Authorization headers. All curated models download directly from public
   mirrors via WorkManager + OkHttp resumable HTTP Range \`.part\` files with
   GGUF magic header verification (\`0x47475546\`).
4. **Strictly 2 Bottom Tabs in Android UI**: \`Chat\` and \`Models\` only
   (stateful \`saveState = true\` / \`restoreState = true\`), pitch-black
   \`#000000\` AMOLED Material 3 theme, zero static pill badges.
5. **ASM-Only Web Studio**: Keep this AI Studio project focused strictly on
   Ferrite ASM (no Ferrite Full mode switcher or unrelated multi-engine bloat).

================================================================================
2. WEB STUDIO & EXPORTED ANDROID ARCHITECTURE
================================================================================

Web Studio Views (Strict 3-Zone Top Bar: Brand — Nav — Primary Action):
- **Simulator**: Interactive Portrait/Landscape AMOLED \`#000000\` Android phone
  preview (Chat with Room history drawer, toggleable Camera/Gallery OCR,
  SpeechRecognizer Mic, \`.txt\` BM25 RAG, Android TTS, Models tab with
  One-Click Download & BYOM GGUF magic-header verification). Live chat streams
  via \`server.ts\` (\`/api/simulator/chat\`, port 3000).
- **Code Workbench**: Live config editor (App Name, Package ID, Version/Build,
  Context Window, RAM Ceiling, NEON Threads) + filterable code viewer for every
  generated Gradle, Manifest, C++/GAS, Kotlin, and Compose file.
- **Specs & CI**: Kernel matrix, public GGUF mirrors, Termux GitHub push script
  (\`ex-asm-lab-ferrite\` branch), architecture invariants, and copyable
  Custom Instructions.

Exported Android Gradle Project (\`ferrite-asm-project.zip\`, root-level):
- \`.github/workflows/build-apk.yml\` — Sub-minute CI (JDK 21, Gradle 9.3.1,
  NDK \`28.0.13004108\`, CMake \`3.22.1\`, ephemeral PKCS12 release signing
  fallback, zero \`git clone llama.cpp\`, zero \`sherpa-onnx\` AAR).
- \`build.gradle.kts\` / \`app/build.gradle.kts\` — AGP \`9.1.1\` (built-in
  Kotlin — NEVER add \`org.jetbrains.kotlin.android\`), \`compileSdk = 36\`,
  \`targetSdk = 35\`, \`minSdk = 26\`, \`ndkVersion = "28.0.13004108"\`,
  \`-DANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON\`, \`useLegacyPackaging = false\`,
  Room \`2.7.2\`, Hilt \`2.59.2\` + \`androidx.hilt:hilt-compiler:1.4.0\`,
  \`com.google.android.gms:play-services-mlkit-text-recognition:19.0.1\`.
- \`app/src/main/AndroidManifest.xml\` — Removes default
  \`WorkManagerInitializer\` (\`tools:node="remove"\`), declares
  \`SystemForegroundService\` (\`foregroundServiceType="dataSync"\`),
  \`FileProvider\` (\`\${applicationId}.fileprovider\`), \`CAMERA\`,
  \`RECORD_AUDIO\`, \`RecognitionService\` & \`TTS_SERVICE\` queries, and
  \`ACTION_SEND\` share-sheet filters (\`text/plain\`, \`image/*\`).

================================================================================
3. STANDALONE ARM64 NEON ASSEMBLY ENGINE (\`llm.asm\`)
================================================================================

Assembly Kernels (\`llm_asm_arm64_neon.S\` — Baseline ARMv8.0-A compatible):
- \`ferrite_asm_q4_k_vec_dot\`, \`ferrite_asm_q6_k_vec_dot\`,
  \`ferrite_asm_q8_0_vec_dot\`, \`ferrite_asm_q4_0_vec_dot\`,
  \`ferrite_asm_f16_vec_dot\`, \`ferrite_asm_f32_vec_dot\`,
  \`ferrite_asm_rmsnorm_f32\`, \`ferrite_asm_vec_mul_f32\`.
- Must keep \`.section .note.GNU-stack,"",%progbits\` and pass
  \`-Wl,-z,max-page-size=16384\` in \`CMakeLists.txt\`.

C++17 JNI Runtime (\`llm_asm_jni_bridge.cpp\`):
- Zero-copy POSIX \`mmap()\` GGUF v2/v3 parser supporting \`F32\`, \`F16\`,
  \`BF16\` (type 30), \`Q4_0\`, \`Q8_0\`, \`Q4_K\`, and \`Q6_K\`.
- Persistent \`AsmThreadPool\` barrier + multi-turn KV prefix reuse
  (\`cachedTokens\`) + UTF-16 \`env->NewString()\` emission (avoids Modified
  UTF-8 JNI crashes on emoji / 4-byte glyphs).
- Auto-detected prompt templates & tokenizers:
  - ChatML (\`SmolLM2\`, \`Qwen2.5\`, \`Qwen3\`) + GPT-2 Byte-BPE
  - Llama-3 (\`Llama-3.2-1B\`) + GPT-2 Byte-BPE
  - Gemma 2/3 (\`<start_of_turn>\`) & **Gemma 4** (\`<|turn>\` / \`<turn|>\`,
    \`<|channel>thought\` ... \`<channel|>\`) + SentencePiece/BPE merge ranks
- **Experimental Native Gemma 4 E2B (\`arch=gemma4\`) Forward Pass**:
  - Zero-copy \`mmap\` streaming of \`per_layer_token_embd.weight\` (PLE)
  - 20/35 shared-KV layer aliasing (allocates KV only for non-shared layers)
  - Per-layer dynamic \`headDim\` (256 SWA / 512 Global), \`ffnDim\`
    (double-wide MLP), \`kvHeads\`, and \`k_eq_v\` fallback
  - Proportional RoPE on global layers (\`partial_rotary_factor = 0.25\`,
    \`theta = 1e6\`) vs SWA RoPE (\`theta = 10k\`) with sliding-window mask
  - Q/K RMSNorm + weightless V-norm (\`rmsNormUnitWeight\`), \`attn_scale = 1.0\`
  - GeGLU (\`geluTanh\`), \`attn_post_norm\`, \`ffn_post_norm\`, PLE gated
    residual (\`inp_gate\` / \`proj\` / \`post_norm\`), \`layer_output_scale\`,
    and \`final_logit_softcapping = 30.0\`
- **Native Telemetry JNI Export**: \`nativeGetDiagnostics(handlePtr)\` returns
  parsed GGUF architecture/tensor/KV/PLE stats + last-turn prompt/KV reuse +
  top-5 candidate token logits, appended to **Copy Diagnostics** in the UI.

================================================================================
4. CURATED 5-MODEL CATALOG, AUTO-FIT CTX & NATIVE TOOLS
================================================================================

Curated Zero-Login Public GGUF Models (Default: \`${config.appName}\` v${config.versionName}):
1. \`SmolLM2-135M-Instruct-Q4_K_M.gguf\` (105 MB · ~165 MB RAM)
2. \`Qwen2.5-0.5B-Instruct-Q4_K_M.gguf\` (398 MB · ~520 MB RAM)
3. \`Qwen3-0.6B-Q8_0.gguf\` (639 MB · ~710 MB RAM · \`<think>\` reasoning)
4. \`Llama-3.2-1B-Instruct-Q4_K_M.gguf\` (808 MB · ~1050 MB RAM)
5. \`gemma-4-E2B-it-Q4_K_M.gguf\` (3,110 MB · ~3,450 MB RAM · Experimental ASM
   text-only — intentionally skips ~900 MB \`mmproj-F16.gguf\`; uses native OCR
   for camera/gallery attachments)

RAM-Aware Auto-Fit Context (\`AsmModelOrchestrator.computeAutoFitContextWindow\`):
- Reads live \`ActivityManager.MemoryInfo.availMem\`; for large models
  (\`>= 2500 MB\` RAM like Gemma 4 E2B), scales context automatically:
  \`>= 4200 MB\` -> \`2048 ctx\`, \`>= 2800 MB\` -> \`1024 ctx\`, tighter -> \`512 ctx\`.

4 Toggleable Native Android Tools (Persisted via \`AsmPreferencesRepository\`):
- Camera & Gallery OCR (\`FileProvider\` + \`TakePicture\` + \`PickVisualMedia\`
  + Play Services thin OCR with \`BitmapFactory\` fallback)
- Voice Mic (\`android.speech.SpeechRecognizer\`, \`EXTRA_PREFER_OFFLINE = true\`)
- Document Chat (\`.txt\` chunked into Room v2 \`rag_documents\`/\`rag_chunks\`,
  pure-Kotlin BM25 retrieval)
- Read Replies Aloud (\`android.speech.tts.TextToSpeech\`, strips both
  \`<think>...</think>\` and \`<|channel>thought...<channel|>\` before speaking)

================================================================================
5. TERMUX DEPLOY & VERIFICATION CHECKLIST
================================================================================

Termux Extract & Push (Android APK Repo — \`ex-asm-lab-ferrite\` branch):
\`\`\`bash
mkdir -p ~/FERRITE_ASM && \\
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
git push -u origin ex-asm-lab-ferrite --force
\`\`\`

Mandatory Verification Before Finishing Any Change:
1. Run \`npx --yes tsx --test src/utils/zipExport.test.ts src/data/asmProjectGenerator.test.ts\`.
2. Whenever \`llm_asm_jni_bridge.cpp\` changes, audit generated C++17 with
   \`g++ -std=c++17 -fsyntax-only -Wall -Wextra\` (both host and \`-D__aarch64__\`).
3. Co-execute \`compile_applet\` and \`lint_applet\` and confirm zero errors.
`;
}
