import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  Image as ImageIcon,
  Layers,
  Menu,
  MessageSquare,
  Mic,
  MicOff,
  Pause,
  Play,
  Power,
  Send,
  SlidersHorizontal,
  Square,
  SquarePen,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  DEFAULT_ASM_FEATURE_TOGGLES,
  type AsmFeatureToggles,
  type FerriteAsmConfig,
  type LocalModelSpec,
  type PhoneTab,
  type RuntimeTelemetryState,
  type SimChatMessage,
  type SimChatSession,
  type SimRagDocument,
} from '../types/ferriteStudio';
import { copyTextSafely } from '../utils/clipboard';

interface AsmSimulatorProps {
  config: FerriteAsmConfig;
  models: LocalModelSpec[];
  runtime: RuntimeTelemetryState;
  onLoadModel: (model: LocalModelSpec, autoRaiseCeiling?: boolean) => Promise<boolean>;
  onUnloadModel: () => void;
  onStartDownload: (modelId: string) => void;
  onPauseDownload: (modelId: string) => void;
  onDeleteModel: (modelId: string) => void;
  onImportByomModel: (fileName: string, sizeMb: number, headerBytes: Uint8Array) => string;
  onUpdateRuntimeTelemetry: (patch: Partial<RuntimeTelemetryState>) => void;
  onBuildDiagnostics: () => string;
}

interface PendingImageAttachment {
  label: string;
  extractedText: string;
  summary: string;
}

interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const ASM_CHAT_STORAGE_KEY = 'ferrite_asm_chat_sessions_v1';
const ASM_TOGGLES_STORAGE_KEY = 'ferrite_asm_feature_toggles_v1';
const ASM_RAG_STORAGE_KEY = 'ferrite_asm_rag_docs_v1';

const SAMPLE_TXT_NAME = 'ferrite-asm-notes.txt';
const SAMPLE_TXT_CONTENT = `Ferrite ASM v1.1.0 Field Notes

Architecture:
Ferrite ASM compiles a standalone ~120 KB ARM64 NEON library (libllm_asm_jni.so) with zero llama.cpp or ONNX Runtime binaries. Total APK size stays around 6.5 MB.

Supported Quantizations:
- Q4_K_M (144-byte super-blocks via ferrite_asm_q4_k_vec_dot)
- Q6_K (210-byte super-blocks via ferrite_asm_q6_k_vec_dot)
- Q8_0 (34-byte blocks via ferrite_asm_q8_0_vec_dot)
- Q4_0 and FP16/FP32 layers

Prompt Templates & Tokenizers:
Auto-detects ChatML (SmolLM2, Qwen2.5, Qwen3), Llama-3 header tokens, and Gemma SentencePiece turns.

Native Optional Tools:
Camera & Gallery OCR uses Android FileProvider and Play Services thin OCR. Voice dictation uses Android SpeechRecognizer. Document chat indexes .txt files in Room SQLite with BM25 scoring. Read aloud uses native Android TextToSpeech.`;

const SAMPLE_OCR_ATTACHMENT: PendingImageAttachment = {
  label: 'sample_receipt.jpg (OCR)',
  summary: 'OCR extracted 5 lines from sample_receipt.jpg (1280×960)',
  extractedText:
    'CAFE NEON ROASTERS\n2x Espresso Double — $7.50\n1x Matcha Oat Latte — $5.25\nSubtotal: $12.75 · Tax: $1.02\nTOTAL DUE: $13.77 (Paid via Tap)',
};

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function createBlankAsmSession(): SimChatSession {
  const now = Date.now();
  return {
    id: `asm-sess-${now}-${Math.random().toString(36).slice(2, 6)}`,
    title: 'New Chat',
    createdAt: now,
    updatedAt: now,
    messages: [
      {
        id: `asm-welcome-${now}`,
        role: 'system',
        content:
          'Ferrite ASM ready (~6.5 MB APK). Pure ARM64 NEON assembly engine with 5 public GGUF models plus toggleable Camera OCR, Voice Mic, .txt Document Chat, and Read Aloud TTS.',
        timestamp: nowTimeLabel(),
      },
    ],
  };
}

function loadSavedAsmSessions(): SimChatSession[] {
  try {
    const raw = window.localStorage.getItem(ASM_CHAT_STORAGE_KEY);
    if (!raw) return [createBlankAsmSession()];
    const parsed = JSON.parse(raw) as SimChatSession[];
    if (!Array.isArray(parsed) || parsed.length === 0) return [createBlankAsmSession()];
    const valid = parsed.filter(
      (s) => s && typeof s.id === 'string' && typeof s.title === 'string' && Array.isArray(s.messages),
    );
    return valid.length > 0 ? valid : [createBlankAsmSession()];
  } catch {
    return [createBlankAsmSession()];
  }
}

function loadSavedAsmToggles(): AsmFeatureToggles {
  try {
    const raw = window.localStorage.getItem(ASM_TOGGLES_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_ASM_FEATURE_TOGGLES };
    const parsed = JSON.parse(raw) as Partial<AsmFeatureToggles>;
    return {
      cameraEnabled:
        typeof parsed.cameraEnabled === 'boolean'
          ? parsed.cameraEnabled
          : DEFAULT_ASM_FEATURE_TOGGLES.cameraEnabled,
      micEnabled:
        typeof parsed.micEnabled === 'boolean'
          ? parsed.micEnabled
          : DEFAULT_ASM_FEATURE_TOGGLES.micEnabled,
      ragEnabled:
        typeof parsed.ragEnabled === 'boolean'
          ? parsed.ragEnabled
          : DEFAULT_ASM_FEATURE_TOGGLES.ragEnabled,
      ttsAutoRead:
        typeof parsed.ttsAutoRead === 'boolean'
          ? parsed.ttsAutoRead
          : DEFAULT_ASM_FEATURE_TOGGLES.ttsAutoRead,
    };
  } catch {
    return { ...DEFAULT_ASM_FEATURE_TOGGLES };
  }
}

function loadSavedAsmRagDocs(): SimRagDocument[] {
  try {
    const raw = window.localStorage.getItem(ASM_RAG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SimRagDocument[];
    return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
  } catch {
    return [];
  }
}

function deriveSessionTitle(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return 'New Chat';
  return clean.length > 40 ? `${clean.slice(0, 39)}…` : clean;
}

function formatSessionStamp(ms: number): string {
  try {
    return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return 'Now';
  }
}

function chunkTextIntoParagraphs(rawText: string, maxChars = 420): string[] {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const chunks: string[] = [];
  for (const para of paragraphs) {
    if (para.length <= maxChars) {
      chunks.push(para);
      continue;
    }
    let start = 0;
    while (start < para.length) {
      chunks.push(para.slice(start, start + maxChars).trim());
      start += maxChars - 60;
    }
  }
  return chunks;
}

function tokenizeTerms(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((t) => t.length >= 2);
}

function retrieveTopRagChunks(
  query: string,
  docs: SimRagDocument[],
  topK = 3,
): Array<{ fileName: string; text: string }> {
  const queryTerms = Array.from(new Set(tokenizeTerms(query)));
  if (queryTerms.length === 0 || docs.length === 0) return [];

  const allChunks: Array<{ fileName: string; text: string; terms: string[] }> = [];
  for (const doc of docs) {
    for (const chunk of doc.chunks) {
      allChunks.push({ fileName: doc.fileName, text: chunk, terms: tokenizeTerms(chunk) });
    }
  }
  if (allChunks.length === 0) return [];

  const avgLen =
    allChunks.reduce((acc, c) => acc + c.terms.length, 0) / Math.max(1, allChunks.length);
  const k1 = 1.5;
  const b = 0.75;
  const nDocs = allChunks.length;

  const df = new Map<string, number>();
  for (const qt of queryTerms) {
    let count = 0;
    for (const c of allChunks) {
      if (c.terms.includes(qt)) count += 1;
    }
    df.set(qt, count);
  }

  const scored = allChunks
    .map((c) => {
      let score = 0;
      for (const qt of queryTerms) {
        let tf = 0;
        for (const t of c.terms) {
          if (t === qt) tf += 1;
        }
        if (tf === 0) continue;
        const docFreq = df.get(qt) ?? 0;
        const idf = Math.log(1 + (nDocs - docFreq + 0.5) / (docFreq + 0.5));
        score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * c.terms.length) / Math.max(1, avgLen))));
      }
      return { fileName: c.fileName, text: c.text, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, bItem) => bItem.score - a.score)
    .slice(0, topK);

  return scored.map(({ fileName, text }) => ({ fileName, text }));
}

function stripThinkForSpeech(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function AsmSimulator({
  config,
  models,
  runtime,
  onLoadModel,
  onUnloadModel,
  onStartDownload,
  onPauseDownload,
  onDeleteModel,
  onImportByomModel,
  onUpdateRuntimeTelemetry,
  onBuildDiagnostics,
}: AsmSimulatorProps) {
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [activeTab, setActiveTab] = useState<PhoneTab>('chat');

  const [sessions, setSessions] = useState<SimChatSession[]>(loadSavedAsmSessions);
  const [activeSessionId, setActiveSessionId] = useState<string>(() => loadSavedAsmSessions()[0].id);
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);

  const [toggles, setToggles] = useState<AsmFeatureToggles>(loadSavedAsmToggles);
  const [togglesSheetOpen, setTogglesSheetOpen] = useState(false);
  const [imagePickerOpen, setImagePickerOpen] = useState(false);

  const [ragDocs, setRagDocs] = useState<SimRagDocument[]>(loadSavedAsmRagDocs);
  const [pendingImage, setPendingImage] = useState<PendingImageAttachment | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [toolNotice, setToolNotice] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [expandedThinkIds, setExpandedThinkIds] = useState<Record<string, boolean>>({});
  const [byomMessage, setByomMessage] = useState<string | null>(null);
  const [diagCopied, setDiagCopied] = useState(false);

  const chatAbortRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const activeModelIdRef = useRef<string | null>(runtime.activeModelId);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const byomInputRef = useRef<HTMLInputElement | null>(null);
  const txtInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const activeSession = useMemo(() => {
    return sessions.find((s) => s.id === activeSessionId) ?? sessions[0];
  }, [sessions, activeSessionId]);

  const messages = activeSession?.messages ?? [];
  const hasAnyInstalled = models.some((m) => m.installed);
  const totalRagChunks = useMemo(
    () => ragDocs.reduce((acc, doc) => acc + doc.chunkCount, 0),
    [ragDocs],
  );
  const bannerModel =
    models.find((m) => m.downloadState === 'downloading' || m.downloadState === 'verifying') ??
    models.find((m) => m.id === 'smollm2_135m_q4_k_m_asm') ??
    models[0];

  useEffect(() => {
    activeModelIdRef.current = runtime.activeModelId;
  }, [runtime.activeModelId]);

  useEffect(() => {
    try {
      window.localStorage.setItem(ASM_CHAT_STORAGE_KEY, JSON.stringify(sessions.slice(0, 30)));
    } catch {
      // Ignore storage errors
    }
  }, [sessions]);

  useEffect(() => {
    try {
      window.localStorage.setItem(ASM_TOGGLES_STORAGE_KEY, JSON.stringify(toggles));
    } catch {
      // Ignore storage errors
    }
  }, [toggles]);

  useEffect(() => {
    try {
      window.localStorage.setItem(ASM_RAG_STORAGE_KEY, JSON.stringify(ragDocs.slice(0, 12)));
    } catch {
      // Ignore storage errors
    }
  }, [ragDocs]);

  useEffect(() => {
    return () => {
      chatAbortRef.current?.abort();
      recognitionRef.current?.stop();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, activeSessionId]);

  const stopSpeaking = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMessageId(null);
  };

  const speakMessage = (messageId: string, rawText: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setToolNotice('Text-to-speech is not supported in this browser preview.');
      return;
    }
    if (speakingMessageId === messageId) {
      stopSpeaking();
      return;
    }
    const clean = stripThinkForSpeech(rawText);
    if (!clean) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.onend = () => setSpeakingMessageId((cur) => (cur === messageId ? null : cur));
    utterance.onerror = () => setSpeakingMessageId((cur) => (cur === messageId ? null : cur));
    setSpeakingMessageId(messageId);
    window.speechSynthesis.speak(utterance);
  };

  const updateToggle = (key: keyof AsmFeatureToggles, value: boolean) => {
    setToggles((prev) => ({ ...prev, [key]: value }));
    if (key === 'micEnabled' && !value && isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
    }
    if (key === 'cameraEnabled' && !value) {
      setPendingImage(null);
      setImagePickerOpen(false);
    }
    if (key === 'ttsAutoRead' && !value) {
      stopSpeaking();
    }
  };

  const handleToggleMic = () => {
    setToolNotice(null);
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechRecCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRecCtor) {
      setToolNotice(
        'Browser preview has no Web Speech API. On Android, native SpeechRecognizer streams dictation offline.',
      );
      return;
    }

    try {
      const rec = new SpeechRecCtor();
      rec.continuous = false;
      rec.interimResults = true;
      rec.lang = 'en-US';
      const baseDraft = draft.trim();
      rec.onresult = (event) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i += 1) {
          transcript += event.results[i][0].transcript;
        }
        const combined = baseDraft ? `${baseDraft} ${transcript.trim()}` : transcript.trim();
        setDraft(combined);
      };
      rec.onerror = (event) => {
        setIsListening(false);
        if (event.error && event.error !== 'no-speech' && event.error !== 'aborted') {
          setToolNotice(`Microphone unavailable (${event.error}).`);
        }
      };
      rec.onend = () => {
        setIsListening(false);
      };
      recognitionRef.current = rec;
      setIsListening(true);
      rec.start();
    } catch {
      setIsListening(false);
      setToolNotice('Could not start browser speech recognition.');
    }
  };

  const handleImportSampleTxt = () => {
    setToolNotice(null);
    const chunks = chunkTextIntoParagraphs(SAMPLE_TXT_CONTENT);
    const doc: SimRagDocument = {
      id: `asm-rag-sample-${Date.now()}`,
      fileName: SAMPLE_TXT_NAME,
      chunkCount: chunks.length,
      preview: chunks[0]?.slice(0, 90) ?? '',
      chunks,
      addedAt: nowTimeLabel(),
    };
    setRagDocs((prev) => [doc, ...prev.filter((d) => d.fileName !== SAMPLE_TXT_NAME)].slice(0, 12));
  };

  const handleImportTxtFile = async (file: File | null) => {
    if (!file) return;
    setToolNotice(null);
    try {
      const text = await file.text();
      const chunks = chunkTextIntoParagraphs(text);
      if (chunks.length === 0) {
        setToolNotice(`${file.name} is empty.`);
        return;
      }
      const doc: SimRagDocument = {
        id: `asm-rag-${Date.now()}`,
        fileName: file.name,
        chunkCount: chunks.length,
        preview: chunks[0].slice(0, 90),
        chunks,
        addedAt: nowTimeLabel(),
      };
      setRagDocs((prev) => [doc, ...prev.filter((d) => d.fileName !== file.name)].slice(0, 12));
    } catch {
      setToolNotice(`Failed to read ${file.name}.`);
    }
  };

  const handlePickLocalImage = (file: File | null) => {
    if (!file) return;
    setToolNotice(null);
    setImagePickerOpen(false);
    const sizeKb = Math.max(1, Math.round(file.size / 1024));
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      const dims = `${img.naturalWidth}×${img.naturalHeight}`;
      URL.revokeObjectURL(url);
      setPendingImage({
        label: `${file.name} (${dims})`,
        summary: `Image ${file.name} · ${dims} · ${sizeKb} KB`,
        extractedText: `Image file: ${file.name} (${dims}, ${sizeKb} KB). On Android, Play Services OCR extracts printed text automatically with a BitmapFactory dimensions fallback.`,
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setPendingImage({
        label: `${file.name} (${sizeKb} KB)`,
        summary: `Image ${file.name} · ${sizeKb} KB`,
        extractedText: `Image file: ${file.name} (${sizeKb} KB).`,
      });
    };
    img.src = url;
  };

  const updateSessionById = (
    sessionId: string,
    updater: (session: SimChatSession) => SimChatSession,
  ) => {
    setSessions((prev) => prev.map((s) => (s.id === sessionId ? updater(s) : s)));
  };

  const appendMessagesToSession = (
    sessionId: string,
    newMsgs: SimChatMessage[],
    maybeTitleSource?: string,
  ) => {
    const now = Date.now();
    updateSessionById(sessionId, (session) => ({
      ...session,
      title:
        session.title === 'New Chat' && maybeTitleSource
          ? deriveSessionTitle(maybeTitleSource)
          : session.title,
      updatedAt: now,
      messages: [...session.messages, ...newMsgs],
    }));
  };

  const patchMessageInSession = (
    sessionId: string,
    messageId: string,
    updater: (msg: SimChatMessage) => SimChatMessage,
  ) => {
    updateSessionById(sessionId, (session) => ({
      ...session,
      updatedAt: Date.now(),
      messages: session.messages.map((m) => (m.id === messageId ? updater(m) : m)),
    }));
  };

  const ramPercent = useMemo(() => {
    return Math.min(100, Math.round((runtime.ramUsedMb / Math.max(1, runtime.ramCeilingMb)) * 100));
  }, [runtime.ramUsedMb, runtime.ramCeilingMb]);

  const ramBarColor =
    ramPercent >= 93 ? 'bg-[#EF4444]' : ramPercent >= 82 ? 'bg-[#F59E0B]' : 'bg-[#818CF8]';

  const handleCopyDiagnostics = async () => {
    const ok = await copyTextSafely(onBuildDiagnostics());
    setDiagCopied(true);
    window.setTimeout(() => setDiagCopied(false), ok ? 1800 : 1200);
  };

  const stopStreaming = () => {
    if (chatAbortRef.current) {
      chatAbortRef.current.abort();
      chatAbortRef.current = null;
    }
    onUpdateRuntimeTelemetry({
      status: activeModelIdRef.current ? 'READY' : 'IDLE',
      tokensPerSec: 0,
    });
  };

  const handleCreateNewSession = () => {
    stopStreaming();
    stopSpeaking();
    const fresh = createBlankAsmSession();
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
    setDraft('');
    setPendingImage(null);
    setHistoryDrawerOpen(false);
    setActiveTab('chat');
  };

  const handleSelectSession = (sessionId: string) => {
    if (sessionId === activeSessionId) {
      setHistoryDrawerOpen(false);
      return;
    }
    stopStreaming();
    stopSpeaking();
    setActiveSessionId(sessionId);
    setHistoryDrawerOpen(false);
    setActiveTab('chat');
  };

  const handleDeleteSession = (sessionId: string) => {
    if (sessionId === activeSessionId) {
      stopStreaming();
      stopSpeaking();
    }
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== sessionId);
      if (remaining.length === 0) {
        const fresh = createBlankAsmSession();
        setActiveSessionId(fresh.id);
        return [fresh];
      }
      if (sessionId === activeSessionId) {
        setActiveSessionId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleSendChat = async () => {
    const trimmed = draft.trim();
    const attachmentSnapshot = toggles.cameraEnabled ? pendingImage : null;
    if ((!trimmed && !attachmentSnapshot) || runtime.status === 'GENERATING' || !activeSession) {
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
    }
    setToolNotice(null);

    const displayPrompt = trimmed || `Analyze attached image (${attachmentSnapshot?.label ?? 'image'})`;
    const outgoingMessage = attachmentSnapshot
      ? `[Attached Image Context — ${attachmentSnapshot.label}]\n${attachmentSnapshot.extractedText}\n\nUser request: ${displayPrompt}`
      : displayPrompt;

    const ragHits =
      toggles.ragEnabled && ragDocs.length > 0
        ? retrieveTopRagChunks(displayPrompt, ragDocs, 3)
        : [];
    const ragSourceNames = Array.from(new Set(ragHits.map((h) => h.fileName)));

    const targetSessionId = activeSession.id;
    const priorHistory = activeSession.messages
      .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content.trim().length > 0)
      .slice(-10)
      .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));

    setDraft('');
    setPendingImage(null);

    const userMsg: SimChatMessage = {
      id: `asm-u-${Date.now()}`,
      role: 'user',
      content: displayPrompt,
      attachmentLabel: attachmentSnapshot?.label,
      timestamp: nowTimeLabel(),
    };
    const assistantId = `asm-a-${Date.now() + 1}`;
    appendMessagesToSession(
      targetSessionId,
      [
        userMsg,
        {
          id: assistantId,
          role: 'assistant',
          content: '',
          ragSources: ragSourceNames.length > 0 ? ragSourceNames : undefined,
          timestamp: nowTimeLabel(),
        },
      ],
      displayPrompt,
    );

    let loadedModel = models.find((m) => m.id === runtime.activeModelId && m.installed);
    if (!loadedModel) {
      const installed = models.find((m) => m.installed);
      if (!installed) {
        patchMessageInSession(targetSessionId, assistantId, (m) => ({
          ...m,
          content:
            'No GGUF model is downloaded yet. Open the Models tab and tap One-Click Download on SmolLM2-135M, Qwen2.5-0.5B, Qwen3-0.6B, Llama-3.2-1B, or Gemma 4 E2B.',
        }));
        return;
      }

      const ok = await onLoadModel(installed, true);
      if (!ok) {
        patchMessageInSession(targetSessionId, assistantId, (m) => ({
          ...m,
          content: `Could not load ${installed.displayName} within the ${config.ramCeilingMb} MB RAM ceiling.`,
        }));
        return;
      }
      loadedModel = installed;
      activeModelIdRef.current = installed.id;
    }

    const activeModelSnapshot = loadedModel;
    const controller = new AbortController();
    chatAbortRef.current = controller;
    let firstTokenAt: number | null = null;
    let streamedChars = 0;
    let currentThink = '';
    let currentAnswer = '';

    onUpdateRuntimeTelemetry({
      status: 'GENERATING',
      tokensPerSec: 0,
      lastError: null,
    });

    try {
      const response = await fetch('/api/simulator/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          message: outgoingMessage,
          history: priorHistory,
          activeModelName: activeModelSnapshot.displayName,
          activeEngineLabel: `llm.asm (${runtime.activeBackendLabel})`,
          workspaceLabel: `ASM ${config.ramCeilingMb} MB / ${config.contextWindow} ctx`,
          ragContext: ragHits.map((h) => `[${h.fileName}] ${h.text}`),
        }),
      });

      if (!response.ok || !response.body) {
        let errorMsg = `Simulator API returned HTTP ${response.status}.`;
        try {
          const errJson = (await response.json()) as { error?: string };
          if (errJson.error) errorMsg = errJson.error;
        } catch {
          // keep default
        }
        throw new Error(errorMsg);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const rawEvent of events) {
          const dataLines = rawEvent
            .split('\n')
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trim());
          if (dataLines.length === 0) continue;

          const parsed = JSON.parse(dataLines.join('\n')) as {
            type?: string;
            text?: string;
            message?: string;
          };

          if (parsed.type === 'error') {
            throw new Error(parsed.message || 'Live stream failed.');
          }
          if (parsed.type === 'thought' && parsed.text) {
            if (firstTokenAt === null) firstTokenAt = performance.now();
            currentThink += parsed.text;
            streamedChars += parsed.text.length;
          } else if (parsed.type === 'token' && parsed.text) {
            if (firstTokenAt === null) firstTokenAt = performance.now();
            currentAnswer += parsed.text;
            streamedChars += parsed.text.length;
          } else if (parsed.type === 'done') {
            continue;
          }

          const elapsedSec =
            firstTokenAt === null ? 0.15 : Math.max(0.08, (performance.now() - firstTokenAt) / 1000);
          const liveTps = Number((Math.max(1, streamedChars / 4) / elapsedSec).toFixed(1));
          onUpdateRuntimeTelemetry({ status: 'GENERATING', tokensPerSec: liveTps });

          patchMessageInSession(targetSessionId, assistantId, (m) => ({
            ...m,
            thinking: currentThink || undefined,
            content: currentAnswer,
            tokensPerSec: liveTps,
            modelLabel: activeModelSnapshot.displayName,
            ragSources: ragSourceNames.length > 0 ? ragSourceNames : undefined,
          }));
        }
      }

      if (!currentAnswer.trim() && currentThink.trim()) {
        patchMessageInSession(targetSessionId, assistantId, (m) => ({
          ...m,
          content: 'Model finished reasoning without emitting final output. Expand reasoning above.',
          modelLabel: activeModelSnapshot.displayName,
        }));
      } else if (toggles.ttsAutoRead && currentAnswer.trim()) {
        speakMessage(assistantId, currentAnswer);
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        patchMessageInSession(targetSessionId, assistantId, (m) =>
          !m.content
            ? { ...m, content: '[Generation stopped]', modelLabel: activeModelSnapshot.displayName }
            : m,
        );
      } else {
        const msg = err instanceof Error ? err.message : 'Unable to reach simulator backend.';
        onUpdateRuntimeTelemetry({ lastError: msg });
        patchMessageInSession(targetSessionId, assistantId, (m) => ({
          ...m,
          content: `Error: ${msg}`,
          modelLabel: activeModelSnapshot.displayName,
        }));
      }
    } finally {
      if (chatAbortRef.current === controller) chatAbortRef.current = null;
      onUpdateRuntimeTelemetry({
        status: activeModelIdRef.current ? 'READY' : 'IDLE',
        tokensPerSec: 0,
      });
    }
  };

  const handleByomFileChange = async (file: File | null) => {
    if (!file) return;
    const buffer = await file.slice(0, 4).arrayBuffer();
    const header = new Uint8Array(buffer);
    const sizeMb = Math.max(1, Math.round(file.size / (1024 * 1024)));
    setByomMessage(onImportByomModel(file.name, sizeMb, header));
  };

  const frameClass =
    orientation === 'portrait'
      ? 'w-full max-w-[392px] h-[760px]'
      : 'w-full max-w-[760px] h-[460px]';

  const visibleTurnCount = messages.filter((m) => m.role !== 'system').length;
  const activeFeatureCount = [
    toggles.cameraEnabled,
    toggles.micEnabled,
    toggles.ragEnabled,
    toggles.ttsAutoRead,
  ].filter(Boolean).length;

  return (
    <div className="flex flex-col items-center gap-4">
      {/* Stage Orientation Control */}
      <div className="flex w-full max-w-[760px] flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg border border-[#1E1E2B] bg-[#0A0A0F] p-1">
          <button
            type="button"
            onClick={() => setOrientation('portrait')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              orientation === 'portrait'
                ? 'bg-[#171726] text-[#F4F4F8]'
                : 'text-[#9494A8] hover:text-[#F4F4F8]'
            }`}
          >
            Portrait
          </button>
          <button
            type="button"
            onClick={() => setOrientation('landscape')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              orientation === 'landscape'
                ? 'bg-[#171726] text-[#F4F4F8]'
                : 'text-[#9494A8] hover:text-[#F4F4F8]'
            }`}
          >
            Landscape
          </button>
        </div>

        <div className="font-mono text-[11px] tabular-nums text-[#9494A8]">
          {config.packageId} · libllm_asm_jni.so · ~6.5 MB APK
        </div>
      </div>

      {/* Pitch-Black AMOLED Android Device Frame */}
      <div
        className={`${frameClass} flex flex-col overflow-hidden rounded-[28px] border border-[#2A2A3D] bg-black shadow-2xl transition-all duration-200`}
      >
        {/* Android Status Bar */}
        <div className="flex items-center justify-between bg-black px-5 pt-2.5 pb-1 text-[11px] font-mono tabular-nums text-[#9494A8]">
          <span>{config.appName}</span>
          <span>arm64-v8a · Q4_K_M / Q8_0 ASM</span>
        </div>

        {/* Persistent RamTelemetryBar */}
        <div className="border-b border-[#1E1E2B] bg-black px-3.5 py-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold text-[#F4F4F8]">
                {runtime.activeModelName ?? 'Ferrite ASM Standby'}
              </div>
              <div className="truncate whitespace-nowrap font-mono text-[10.5px] tabular-nums text-[#9494A8]">
                {runtime.activeEngineLabel} · {runtime.activeBackendLabel} · {runtime.ramUsedMb}/
                {runtime.ramCeilingMb} MB
                {runtime.tokensPerSec > 0.1 ? ` · ${runtime.tokensPerSec.toFixed(1)} tok/s` : ''}
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleCopyDiagnostics}
                title="Copy Diagnostics Report"
                className="rounded-md p-1.5 text-[#9494A8] transition-colors hover:bg-[#12121B] hover:text-[#F4F4F8]"
              >
                <Copy
                  className={`h-3.5 w-3.5 ${diagCopied ? 'text-[#22C55E]' : ''}`}
                  aria-hidden="true"
                />
              </button>
              {runtime.activeModelId && (
                <button
                  type="button"
                  onClick={onUnloadModel}
                  title="Unload Active Model"
                  className="rounded-md p-1.5 text-[#F59E0B] transition-colors hover:bg-[#12121B]"
                >
                  <Power className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[#12121B]">
            <div
              className={`h-full transition-all duration-200 ${ramBarColor}`}
              style={{ width: `${ramPercent}%` }}
            />
          </div>

          {runtime.lastError && (
            <div className="mt-1.5 rounded border border-[#EF4444]/40 bg-[#160B0B] px-2 py-1 text-[10.5px] text-[#EF4444]">
              {runtime.lastError}
            </div>
          )}
        </div>

        {/* Screen Body (Strictly 2 Tabs: Chat + Models) */}
        <div className="relative flex-1 overflow-hidden bg-black">
          {/* TAB 1: CHAT + SAVED HISTORY + OPTIONAL NATIVE TOOLS */}
          <div className={activeTab === 'chat' ? 'flex h-full flex-col' : 'hidden'}>
            {/* Compact Thread Header Bar */}
            <div className="flex items-center justify-between gap-1 border-b border-[#1E1E2B] bg-[#06060A] px-2 py-1">
              <button
                type="button"
                onClick={() => {
                  setTogglesSheetOpen(false);
                  setImagePickerOpen(false);
                  setHistoryDrawerOpen(true);
                }}
                aria-label="Open chat history"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[#D4D4E4] transition-colors hover:bg-[#12121E] hover:text-white shrink-0"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>

              <div className="min-w-0 flex-1 text-center">
                <div className="truncate text-xs font-semibold text-[#F4F4F8]">
                  {activeSession?.title ?? 'New Chat'}
                </div>
                <div className="font-mono text-[10px] tabular-nums text-[#7E7E96]">
                  {sessions.length} saved · {visibleTurnCount} msgs · {activeFeatureCount}/4 tools
                </div>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setHistoryDrawerOpen(false);
                    setImagePickerOpen(false);
                    setTogglesSheetOpen(true);
                  }}
                  aria-label="Feature toggles"
                  title="Feature Toggles (Camera, Mic, .txt, TTS)"
                  className="flex h-10 w-10 items-center justify-center rounded-lg text-[#D4D4E4] transition-colors hover:bg-[#12121E] hover:text-[#818CF8]"
                >
                  <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={handleCreateNewSession}
                  aria-label="Start new chat"
                  title="New Chat"
                  className="flex h-10 w-10 items-center justify-center rounded-lg text-[#818CF8] transition-colors hover:bg-[#12121E] hover:text-[#A78BFA]"
                >
                  <SquarePen className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* One-Click Download Prompt Banner if no GGUF installed yet */}
            {bannerModel && !hasAnyInstalled && (
              <div className="flex items-center justify-between gap-2 border-b border-[#1E1E2B] bg-[#0B0B14] px-3 py-2">
                <div className="min-w-0">
                  <div className="truncate text-[11px] font-medium text-[#F4F4F8]">
                    {bannerModel.fileName.replace(/\.gguf$/i, '')} ({bannerModel.fileSizeMb} MB)
                  </div>
                  <div className="font-mono text-[10px] text-[#9494A8]">
                    {bannerModel.downloadState === 'downloading'
                      ? `Downloading ${bannerModel.downloadProgress}% · public direct`
                      : bannerModel.downloadState === 'verifying'
                        ? 'Verifying GGUF magic header...'
                        : 'Zero login · 1-click download'}
                  </div>
                </div>
                {bannerModel.downloadState === 'downloading' ? (
                  <button
                    type="button"
                    onClick={() => onPauseDownload(bannerModel.id)}
                    className="rounded-lg border border-[#2A2A3D] bg-black px-2.5 py-1.5 text-[11px] font-medium text-[#D4D4E4] shrink-0"
                  >
                    Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onStartDownload(bannerModel.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#818CF8] px-2.5 py-1.5 text-[11px] font-semibold text-[#090912] hover:bg-[#6366F1] shrink-0"
                  >
                    <Download className="h-3 w-3" aria-hidden="true" />
                    <span>{bannerModel.downloadState === 'paused' ? 'Resume' : 'Download'}</span>
                  </button>
                )}
              </div>
            )}

            {/* Message Feed */}
            <div ref={chatScrollRef} className="flex-1 space-y-2.5 overflow-y-auto px-3 py-3">
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                const isSystem = msg.role === 'system';
                const isThinkOpen = !!expandedThinkIds[msg.id];
                const isSpeaking = speakingMessageId === msg.id;
                return (
                  <div
                    key={msg.id}
                    className={`rounded-xl border px-3 py-2.5 text-xs leading-relaxed ${
                      isUser
                        ? 'border-[#818CF8]/40 bg-[#11111B] text-[#F4F4F8]'
                        : isSystem
                          ? 'border-[#1E1E2B] bg-[#08080D] text-[#9494A8]'
                          : 'border-[#1E1E2B] bg-[#0B0B11] text-[#F4F4F8]'
                    }`}
                  >
                    {msg.attachmentLabel && (
                      <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[10.5px] text-[#818CF8]">
                        <ImageIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{msg.attachmentLabel}</span>
                      </div>
                    )}

                    {msg.thinking && (
                      <div className="mb-2 overflow-hidden rounded-lg border border-[#A78BFA]/35 bg-black">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedThinkIds((prev) => ({
                              ...prev,
                              [msg.id]: !prev[msg.id],
                            }))
                          }
                          className="flex w-full items-center justify-between px-2.5 py-1.5 text-[11px] font-medium text-[#A78BFA]"
                        >
                          <span>Reasoning trace (&lt;think&gt;)</span>
                          {isThinkOpen ? (
                            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                        {isThinkOpen && (
                          <div className="border-t border-[#A78BFA]/20 px-2.5 py-2 font-mono text-[11px] leading-relaxed text-[#A78BFA]/90">
                            {msg.thinking}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="whitespace-pre-wrap">{msg.content || '...'}</div>

                    {msg.ragSources && msg.ragSources.length > 0 && (
                      <div className="mt-1.5 font-mono text-[10px] text-[#818CF8]">
                        Sources: {msg.ragSources.join(' · ')}
                      </div>
                    )}

                    {msg.role === 'assistant' &&
                      (msg.modelLabel || msg.tokensPerSec || (toggles.ttsAutoRead && msg.content)) && (
                        <div className="mt-2 flex items-center justify-between gap-2">
                          <div className="truncate font-mono text-[10px] tabular-nums text-[#9494A8]">
                            {[
                              msg.modelLabel,
                              msg.tokensPerSec ? `${msg.tokensPerSec.toFixed(1)} tok/s` : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                          {toggles.ttsAutoRead && msg.content.trim().length > 0 && (
                            <button
                              type="button"
                              onClick={() => speakMessage(msg.id, msg.content)}
                              aria-label={isSpeaking ? 'Stop reading reply' : 'Read reply aloud'}
                              title={isSpeaking ? 'Stop TTS' : 'Read aloud'}
                              className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[10px] transition-colors shrink-0 ${
                                isSpeaking
                                  ? 'bg-[#1D162E] text-[#A78BFA]'
                                  : 'text-[#9494A8] hover:bg-[#141422] hover:text-[#F4F4F8]'
                              }`}
                            >
                              {isSpeaking ? (
                                <VolumeX className="h-3 w-3" aria-hidden="true" />
                              ) : (
                                <Volume2 className="h-3 w-3" aria-hidden="true" />
                              )}
                              <span>{isSpeaking ? 'Stop' : 'Speak'}</span>
                            </button>
                          )}
                        </div>
                      )}
                  </div>
                );
              })}
            </div>

            {/* Inline Tool Notice (e.g. Web Speech fallback or empty file) */}
            {toolNotice && (
              <div className="flex items-center justify-between gap-2 border-t border-[#1E1E2B] bg-[#0B0B14] px-3 py-1.5 text-[10.5px] text-[#F59E0B]">
                <span className="min-w-0 truncate">{toolNotice}</span>
                <button
                  type="button"
                  onClick={() => setToolNotice(null)}
                  aria-label="Dismiss notice"
                  className="text-[#9494A8] hover:text-white shrink-0"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            )}

            {/* Conditional .txt Document RAG Strip */}
            {toggles.ragEnabled && (
              <div className="flex items-center justify-between gap-2 border-t border-[#1E1E2B] bg-[#07070D] px-3 py-1.5">
                <div className="flex min-w-0 items-center gap-1.5 font-mono text-[10px] tabular-nums text-[#9494A8]">
                  <FileText className="h-3 w-3 text-[#818CF8] shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {ragDocs.length > 0
                      ? `${ragDocs.length} .txt · ${totalRagChunks} chunks`
                      : 'Local .txt RAG'}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={handleImportSampleTxt}
                    className="rounded-md border border-[#1E1E2B] bg-black px-2 py-1 text-[10px] text-[#D4D4E4] hover:border-[#818CF8] hover:text-white whitespace-nowrap"
                  >
                    Sample .txt
                  </button>
                  <button
                    type="button"
                    onClick={() => txtInputRef.current?.click()}
                    className="rounded-md border border-[#818CF8]/45 bg-black px-2 py-1 text-[10px] font-medium text-[#818CF8] hover:bg-[#121222] whitespace-nowrap"
                  >
                    Import .txt
                  </button>
                  {ragDocs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setRagDocs([])}
                      aria-label="Clear indexed text documents"
                      className="rounded-md border border-[#1E1E2B] bg-black px-1.5 py-1 text-[10px] text-[#9494A8] hover:text-[#EF4444]"
                    >
                      Clear
                    </button>
                  )}
                  <input
                    ref={txtInputRef}
                    type="file"
                    accept=".txt,.md,text/plain"
                    className="hidden"
                    onChange={(e) => {
                      void handleImportTxtFile(e.target.files?.[0] ?? null);
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>
            )}

            {/* Pending Image OCR Attachment Preview */}
            {toggles.cameraEnabled && pendingImage && (
              <div className="flex items-center justify-between gap-2 border-t border-[#1E1E2B] bg-[#0D0D18] px-3 py-1.5">
                <div className="flex min-w-0 items-center gap-1.5 text-[10.5px] text-[#D4D4E4]">
                  <ImageIcon className="h-3.5 w-3.5 text-[#818CF8] shrink-0" aria-hidden="true" />
                  <span className="truncate font-mono">{pendingImage.summary}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingImage(null)}
                  aria-label="Remove attached image"
                  className="flex h-6 w-6 items-center justify-center rounded text-[#9494A8] hover:text-white shrink-0"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            {/* Composer Bar with Conditional Native Camera & Mic Controls */}
            <div className="flex items-center gap-1.5 border-t border-[#1E1E2B] bg-black px-2.5 py-2.5">
              {toggles.cameraEnabled && (
                <button
                  type="button"
                  onClick={() => setImagePickerOpen(true)}
                  aria-label="Attach camera or gallery image"
                  title="Camera / Gallery OCR"
                  className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#1E1E2B] bg-[#0A0A0F] text-[#D4D4E4] transition-colors hover:border-[#818CF8] hover:text-white shrink-0"
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                </button>
              )}

              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendChat();
                  }
                }}
                placeholder={
                  isListening
                    ? 'Listening via SpeechRecognizer...'
                    : pendingImage
                      ? 'Ask about attached image...'
                      : 'Prompt local GGUF model...'
                }
                className="h-10 min-w-0 flex-1 rounded-lg border border-[#1E1E2B] bg-[#0A0A0F] px-3 text-xs text-[#F4F4F8] placeholder-[#68687D] focus:border-[#818CF8] focus:outline-none"
              />

              {toggles.micEnabled && (
                <button
                  type="button"
                  onClick={handleToggleMic}
                  aria-label={isListening ? 'Stop voice dictation' : 'Start voice dictation'}
                  title={isListening ? 'Stop Listening' : 'Voice Input'}
                  className={`flex h-10 w-10 items-center justify-center rounded-lg border transition-colors shrink-0 ${
                    isListening
                      ? 'border-[#EF4444] bg-[#240B0E] text-[#EF4444]'
                      : 'border-[#1E1E2B] bg-[#0A0A0F] text-[#D4D4E4] hover:border-[#818CF8] hover:text-white'
                  }`}
                >
                  {isListening ? (
                    <MicOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Mic className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              )}

              {runtime.status === 'GENERATING' ? (
                <button
                  type="button"
                  onClick={stopStreaming}
                  aria-label="Stop generation"
                  className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#EF4444] text-white shrink-0"
                >
                  <Square className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleSendChat()}
                  aria-label="Send prompt"
                  className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#818CF8] text-[#090912] hover:bg-[#6366F1] shrink-0"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}

              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  handlePickLocalImage(e.target.files?.[0] ?? null);
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          {/* TAB 2: MODELS (ONE-CLICK PUBLIC DOWNLOAD, ZERO HF LOGIN UI) */}
          <div
            className={
              activeTab === 'models' ? 'h-full space-y-3 overflow-y-auto px-3 py-3' : 'hidden'
            }
          >
            {/* Runtime Spec & Local BYOM GGUF Import */}
            <div className="space-y-2.5 rounded-xl border border-[#1E1E2B] bg-[#0A0A0F] p-3">
              <div>
                <div className="text-xs font-semibold text-[#F4F4F8]">
                  Native ARM64 NEON Assembly Engine
                </div>
                <div className="mt-0.5 font-mono text-[10.5px] tabular-nums text-[#9494A8]">
                  Q4_K_M / Q6_K / Q8_0 GGUF · {config.contextWindow} ctx · {config.threadCount}{' '}
                  threads · {config.ramCeilingMb} MB ceiling
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => byomInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#818CF8]/45 bg-black px-2.5 py-1.5 text-[11px] font-medium text-[#818CF8] hover:bg-[#121222]"
                >
                  <Upload className="h-3 w-3" aria-hidden="true" />
                  <span>Import Local GGUF</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const validMagic = new Uint8Array([0x47, 0x47, 0x55, 0x46]);
                    setByomMessage(
                      onImportByomModel('SmolLM2-135M-Instruct-Q4_K_M.gguf', 105, validMagic),
                    );
                  }}
                  className="rounded-lg border border-[#1E1E2B] bg-black px-2 py-1.5 text-[10.5px] text-[#9494A8] hover:text-white"
                >
                  Test Valid Q4_K_M
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const badMagic = new Uint8Array([0x3c, 0x68, 0x74, 0x6d]);
                    setByomMessage(onImportByomModel('bad-file.gguf', 1, badMagic));
                  }}
                  className="rounded-lg border border-[#1E1E2B] bg-black px-2 py-1.5 text-[10.5px] text-[#9494A8] hover:text-[#EF4444]"
                >
                  Test Bad Header
                </button>
                <input
                  ref={byomInputRef}
                  type="file"
                  accept=".gguf"
                  className="hidden"
                  onChange={(e) => void handleByomFileChange(e.target.files?.[0] ?? null)}
                />
              </div>

              {byomMessage && (
                <div
                  className={`text-[10.5px] ${
                    byomMessage.startsWith('Invalid') || byomMessage.startsWith('Unsupported')
                      ? 'text-[#EF4444]'
                      : 'text-[#22C55E]'
                  }`}
                >
                  {byomMessage}
                </div>
              )}
            </div>

            {/* Model Cards */}
            {models.map((spec) => {
              const isLoaded = runtime.activeModelId === spec.id;
              const mirrorCount = spec.id === 'qwen3_0_6b_q8_asm' ? 3 : 2;
              const exceedsCeiling = 64 + spec.estimatedRamMb > config.ramCeilingMb;
              const isGemma4 = spec.id === 'gemma_4_e2b_q4_k_m_asm';
              return (
                <div
                  key={spec.id}
                  className={`space-y-2.5 rounded-xl border p-3 ${
                    isLoaded
                      ? 'border-[#818CF8] bg-[#0E0E18]'
                      : 'border-[#1E1E2B] bg-[#0A0A0F]'
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold text-[#F4F4F8]">{spec.displayName}</div>
                    <div className="mt-0.5 font-mono text-[10px] tabular-nums text-[#9494A8]">
                      {spec.fileName} · {spec.fileSizeMb} MB · ~{spec.estimatedRamMb} MB RAM ·{' '}
                      {isGemma4
                        ? 'Text + OCR · Auto-fit ctx'
                        : spec.supportsThinking
                          ? 'Thinking <think>'
                          : 'Instruct Chat'}
                    </div>
                    {isGemma4 && (
                      <div className="mt-1 font-mono text-[10px] text-[#A78BFA]">
                        Skips ~900 MB mmproj · PLE mmap streaming · 20/35 shared KV layers
                      </div>
                    )}
                  </div>

                  {spec.downloadState === 'downloading' || spec.downloadState === 'verifying' ? (
                    <div className="space-y-1.5">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-black">
                        <div
                          className="h-full bg-[#818CF8] transition-all duration-150"
                          style={{ width: `${spec.downloadProgress}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10.5px] font-mono tabular-nums text-[#818CF8]">
                        <span>
                          {spec.downloadState === 'verifying'
                            ? 'Verifying GGUF magic header...'
                            : `${spec.downloadProgress}% · Direct mirror 1/${mirrorCount}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => onPauseDownload(spec.id)}
                          className="inline-flex items-center gap-1 text-[#9494A8] hover:text-white"
                        >
                          <Pause className="h-3 w-3" aria-hidden="true" />
                          <span>Pause</span>
                        </button>
                      </div>
                    </div>
                  ) : spec.installed ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {isLoaded ? (
                        <button
                          type="button"
                          onClick={onUnloadModel}
                          className="rounded-lg border border-[#F59E0B]/50 bg-black px-3 py-1.5 text-[11px] font-semibold text-[#F59E0B]"
                        >
                          Unload
                        </button>
                      ) : exceedsCeiling ? (
                        <button
                          type="button"
                          onClick={() => void onLoadModel(spec, true)}
                          className="rounded-lg bg-[#818CF8] px-3 py-1.5 text-[11px] font-semibold text-[#090912] hover:bg-[#6366F1]"
                        >
                          Raise Ceiling &amp; Load
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void onLoadModel(spec, false)}
                          className="rounded-lg bg-[#818CF8] px-3 py-1.5 text-[11px] font-semibold text-[#090912] hover:bg-[#6366F1]"
                        >
                          Load Model
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteModel(spec.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#1E1E2B] bg-black px-2.5 py-1.5 text-[11px] text-[#9494A8] hover:text-[#EF4444]"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        <span>Remove</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => onStartDownload(spec.id)}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#818CF8] px-3 py-2 text-[11.5px] font-semibold text-[#090912] hover:bg-[#6366F1]"
                      >
                        <Play className="h-3 w-3" aria-hidden="true" />
                        <span>
                          {spec.downloadState === 'paused'
                            ? 'Resume Download (.part)'
                            : `One-Click Download (${spec.fileSizeMb} MB)`}
                        </span>
                      </button>
                      <div className="font-mono text-[10px] text-[#7E7E96]">
                        Public HTTPS · Auto-fallback across {mirrorCount} mirrors · No login or token
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* FEATURE TOGGLES BOTTOM SHEET */}
          {togglesSheetOpen && (
            <div className="absolute inset-0 z-30 flex flex-col justify-end bg-black/75">
              <button
                type="button"
                aria-label="Dismiss feature toggles"
                onClick={() => setTogglesSheetOpen(false)}
                className="flex-1"
              />
              <div
                role="dialog"
                aria-label="Ferrite ASM feature toggles"
                className="space-y-2.5 rounded-t-2xl border-t border-[#2A2A3D] bg-[#08080F] px-4 py-4 shadow-2xl"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-semibold text-[#F4F4F8]">
                      Optional Native Features
                    </div>
                    <div className="font-mono text-[10px] text-[#9494A8]">
                      Zero heavy SDKs · Turn any tool off to keep Chat minimal
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTogglesSheetOpen(false)}
                    aria-label="Close feature toggles"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9494A8] hover:bg-[#141422] hover:text-white"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                {(
                  [
                    {
                      key: 'cameraEnabled',
                      label: 'Camera & Gallery OCR',
                      detail: 'Attach photo or image text via native FileProvider & Play OCR',
                    },
                    {
                      key: 'micEnabled',
                      label: 'Voice Microphone',
                      detail: 'Dictate prompts via native Android SpeechRecognizer',
                    },
                    {
                      key: 'ragEnabled',
                      label: 'Document Chat (.txt)',
                      detail: 'Index local .txt notes in Room SQLite with BM25 retrieval',
                    },
                    {
                      key: 'ttsAutoRead',
                      label: 'Read Replies Aloud (TTS)',
                      detail: 'Native Android TextToSpeech auto-read & replay icon',
                    },
                  ] as Array<{ key: keyof AsmFeatureToggles; label: string; detail: string }>
                ).map((item) => {
                  const enabled = toggles[item.key];
                  return (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#1E1E2B] bg-black px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#F4F4F8]">{item.label}</div>
                        <div className="text-[10.5px] text-[#9494A8]">{item.detail}</div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        aria-label={item.label}
                        onClick={() => updateToggle(item.key, !enabled)}
                        className={`relative h-6 w-11 rounded-full transition-colors shrink-0 ${
                          enabled ? 'bg-[#818CF8]' : 'bg-[#1E1E2B]'
                        }`}
                      >
                        <span
                          className={`block h-4 w-4 rounded-full bg-black transition-transform ${
                            enabled ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* CAMERA & GALLERY IMAGE PICKER SHEET */}
          {imagePickerOpen && (
            <div className="absolute inset-0 z-30 flex flex-col justify-end bg-black/75">
              <button
                type="button"
                aria-label="Dismiss image picker"
                onClick={() => setImagePickerOpen(false)}
                className="flex-1"
              />
              <div
                role="dialog"
                aria-label="Attach image for OCR"
                className="space-y-2.5 rounded-t-2xl border-t border-[#2A2A3D] bg-[#08080F] px-4 py-4 shadow-2xl"
              >
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-[#F4F4F8]">
                    Camera &amp; Gallery Input
                  </div>
                  <button
                    type="button"
                    onClick={() => setImagePickerOpen(false)}
                    aria-label="Close image picker"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9494A8] hover:bg-[#141422] hover:text-white"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="flex w-full items-center gap-2.5 rounded-xl border border-[#818CF8]/45 bg-black px-3 py-2.5 text-left text-xs font-medium text-[#F4F4F8] hover:bg-[#121222]"
                >
                  <ImageIcon className="h-4 w-4 text-[#818CF8] shrink-0" aria-hidden="true" />
                  <div>
                    <div>Pick Local Image (Gallery / Camera)</div>
                    <div className="font-mono text-[10px] text-[#9494A8]">
                      Android uses TakePicture FileProvider + PickVisualMedia
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPendingImage(SAMPLE_OCR_ATTACHMENT);
                    setImagePickerOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl border border-[#1E1E2B] bg-black px-3 py-2.5 text-left text-xs font-medium text-[#D4D4E4] hover:border-[#818CF8] hover:text-white"
                >
                  <Camera className="h-4 w-4 text-[#A78BFA] shrink-0" aria-hidden="true" />
                  <div>
                    <div>Attach Sample Receipt OCR</div>
                    <div className="font-mono text-[10px] text-[#9494A8]">
                      Tests OCR text extraction into prompt immediately
                    </div>
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* SLIDE-OUT AMOLED CHAT HISTORY DRAWER */}
          {historyDrawerOpen && (
            <div className="absolute inset-0 z-30 flex">
              <div
                className="flex h-full w-[80%] max-w-[292px] flex-col border-r border-[#1E1E2B] bg-[#07070C] shadow-2xl"
                role="dialog"
                aria-label="Saved chat history"
              >
                <div className="flex items-center justify-between border-b border-[#1E1E2B] px-3.5 py-3">
                  <span className="text-xs font-semibold text-[#F4F4F8]">Chat History</span>
                  <button
                    type="button"
                    onClick={() => setHistoryDrawerOpen(false)}
                    aria-label="Close history drawer"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9494A8] hover:bg-[#141422] hover:text-white"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="p-3">
                  <button
                    type="button"
                    onClick={handleCreateNewSession}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#818CF8] px-3 py-2 text-xs font-semibold text-[#090912] hover:bg-[#6366F1]"
                  >
                    <SquarePen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>New Chat</span>
                  </button>
                </div>

                <div className="flex-1 space-y-1.5 overflow-y-auto px-3 pb-3">
                  {sessions.map((session) => {
                    const isCurrent = session.id === activeSession?.id;
                    const turnCount = session.messages.filter((m) => m.role !== 'system').length;
                    return (
                      <div
                        key={session.id}
                        className={`flex items-center gap-1 rounded-xl border transition-colors ${
                          isCurrent
                            ? 'border-[#818CF8]/60 bg-[#121222]'
                            : 'border-[#1E1E2B] bg-[#0A0A10] hover:border-[#2C2C42]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectSession(session.id)}
                          className="min-w-0 flex-1 px-3 py-2 text-left"
                        >
                          <div className="truncate text-xs font-medium text-[#F4F4F8]">
                            {session.title}
                          </div>
                          <div className="mt-0.5 font-mono text-[10px] tabular-nums text-[#8A8AA2]">
                            {turnCount} msgs · {formatSessionStamp(session.updatedAt)}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteSession(session.id);
                          }}
                          aria-label={`Delete ${session.title}`}
                          className="mr-1.5 flex h-8 w-8 items-center justify-center rounded-lg text-[#7E7E96] hover:bg-[#191016] hover:text-[#EF4444] shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                aria-label="Dismiss history drawer"
                onClick={() => setHistoryDrawerOpen(false)}
                className="flex-1 bg-black/75"
              />
            </div>
          )}
        </div>

        {/* Stateful 2-Tab Bottom Navigation Bar (Chat + Models) */}
        <nav
          aria-label="Simulated Ferrite ASM navigation"
          className="grid grid-cols-2 border-t border-[#1E1E2B] bg-[#0A0A0F] px-2 py-2"
        >
          {(
            [
              { id: 'chat', label: 'Chat', icon: MessageSquare },
              { id: 'models', label: 'Models', icon: Layers },
            ] as Array<{ id: PhoneTab; label: string; icon: typeof MessageSquare }>
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setHistoryDrawerOpen(false);
                  setTogglesSheetOpen(false);
                  setImagePickerOpen(false);
                  setActiveTab(tab.id);
                }}
                className={`flex flex-col items-center gap-1 rounded-lg py-1 text-[10.5px] font-medium transition-colors ${
                  active ? 'text-[#818CF8]' : 'text-[#9494A8] hover:text-[#F4F4F8]'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span className="whitespace-nowrap">{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
