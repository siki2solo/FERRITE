import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_ID = 'gemini-4-hydrogen';

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Open Settings > Secrets to attach an API key.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY is not configured')) {
    return { status: 503, message: raw };
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Gemini API key was rejected. Check your API key in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Gemini rate limit reached. Please wait a moment and try again.',
    };
  }
  return {
    status: 500,
    message: raw || 'Failed to generate a response from Gemini.',
  };
}

interface ChatHistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

interface ChatRequestBody {
  message?: string;
  history?: ChatHistoryItem[];
  activeModelName?: string;
  activeEngineLabel?: string;
  workspaceLabel?: string;
  ragContext?: Array<{ docName: string; excerpt: string }>;
  imageBase64?: string;
  imageMimeType?: string;
  attachmentLabel?: string;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, app: 'ferrite-asm-studio', model: MODEL_ID });
  });

  app.post('/api/simulator/chat', async (req, res) => {
    const body = (req.body ?? {}) as ChatRequestBody;
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message) {
      res.status(400).json({ error: 'Prompt message is required.' });
      return;
    }

    let ai: GoogleGenAI;
    try {
      ai = createGeminiClient();
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
      return;
    }

    const activeModelName = body.activeModelName || 'Qwen3-0.6B Q8_0 (ARM64 ASM)';
    const workspaceLabel = body.workspaceLabel || 'Ferrite ASM';
    const ragContext = Array.isArray(body.ragContext) ? body.ragContext.slice(0, 4) : [];
    const history = Array.isArray(body.history) ? body.history.slice(-10) : [];

    const ragBlock =
      ragContext.length > 0
        ? `\n\nLocal indexed .txt notes retrieved via BM25:\n${ragContext
            .map((item) => `[${item.docName}] ${item.excerpt}`)
            .join('\n')}\nGround your answer in these excerpts when relevant.`
        : '';

    const systemInstruction =
      `You are the intelligent assistant inside Ferrite ASM Studio's Android phone simulator, currently simulating "${activeModelName}" (${workspaceLabel}). ` +
      `Answer the user's question directly, accurately, and concisely in natural plain text (avoid excessive markdown headers or boilerplate). ` +
      `Solve word problems, math, logic, trivia, coding, OCR excerpts, and document questions accurately without refusing or claiming you are a mock.${ragBlock}`;

    const contents: Array<{
      role: 'user' | 'model';
      parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
    }> = history
      .filter((item) => item && typeof item.content === 'string' && item.content.trim().length > 0)
      .map((item) => ({
        role: item.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: item.content.trim() }],
      }));

    const currentParts: Array<
      { text: string } | { inlineData: { mimeType: string; data: string } }
    > = [];

    if (
      typeof body.imageBase64 === 'string' &&
      body.imageBase64.length > 0 &&
      typeof body.imageMimeType === 'string' &&
      body.imageMimeType.startsWith('image/')
    ) {
      currentParts.push({
        inlineData: {
          mimeType: body.imageMimeType,
          data: body.imageBase64,
        },
      });
    }

    const promptText =
      body.attachmentLabel && currentParts.length === 0
        ? `[Attached image OCR: ${body.attachmentLabel}]\n${message}`
        : message;
    currentParts.push({ text: promptText });
    contents.push({ role: 'user', parts: currentParts });

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (payload: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      const stream = await ai.models.generateContentStream({
        model: MODEL_ID,
        contents,
        config: {
          systemInstruction,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
            includeThoughts: true,
          },
        },
      });

      for await (const chunk of stream) {
        if (res.writableEnded) break;
        const parts = chunk.candidates?.[0]?.content?.parts;
        if (Array.isArray(parts) && parts.length > 0) {
          for (const part of parts) {
            const text = typeof part.text === 'string' ? part.text : '';
            if (!text) continue;
            const isThought = Boolean((part as { thought?: boolean }).thought);
            sendEvent({ type: isThought ? 'thought' : 'token', text });
          }
        } else if (typeof chunk.text === 'string' && chunk.text.length > 0) {
          sendEvent({ type: 'token', text: chunk.text });
        }
      }

      sendEvent({ type: 'done' });
      res.end();
    } catch (err) {
      const formatted = formatGeminiError(err);
      sendEvent({ type: 'error', message: formatted.message });
      res.end();
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ferrite ASM Studio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Ferrite ASM Studio server:', err);
  process.exit(1);
});
