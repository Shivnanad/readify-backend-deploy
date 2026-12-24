import { findBookByIdOrSlug } from './bookController.js';

const DEFAULT_MODEL = 'gemini-2.5-flash';
const FALLBACK_MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite'];

async function callGemini({ contents, systemInstruction, modelName }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error('GEMINI_API_KEY is not configured in backend/.env');
    err.status = 503;
    throw err;
  }

  const preferred = modelName || process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const candidates = [preferred, ...FALLBACK_MODELS.filter((m) => m !== preferred)];

  let lastError = null;
  for (const model of candidates) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const body = {
      contents,
      ...(systemInstruction
        ? { systemInstruction: { parts: [{ text: systemInstruction }] } }
        : {}),
      generationConfig: {
        temperature: 0.55,
        maxOutputTokens: 1024,
      },
    };

    let res;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(25000),
        });
        break;
      } catch (netErr) {
        lastError = netErr;
        if (attempt === 1) throw netErr;
      }
    }

    if (res.ok) {
      const data = await res.json();
      const text =
        data?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || '')
          .join('')
          .trim() || '';

      return {
        text,
        model,
        usage: data?.usageMetadata || null,
      };
    }

    const errPayload = await res.json().catch(() => ({}));
    lastError = new Error(errPayload?.error?.message || `Gemini API returned ${res.status}`);
    lastError.status = res.status;

    // Only retry next fallback model when model ID is unsupported/not found
    if (res.status !== 404) {
      throw lastError;
    }
  }

  throw lastError || new Error('Gemini API request failed');
}

function buildIndexedPagesContext(pages) {
  if (!Array.isArray(pages) || pages.length === 0) return 'No indexed page text provided.';
  let totalChars = 0;
  const maxChars = 18000;
  const chunks = [];

  for (const p of pages) {
    const pageNum = p.pageNumber || chunks.length + 1;
    const text = String(p.text || '').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const line = `[Page ${pageNum}]: ${text}`;
    if (totalChars + line.length > maxChars) break;
    chunks.push(line);
    totalChars += line.length;
  }

  return chunks.length > 0 ? chunks.join('\n\n') : 'No readable text extracted from pages.';
}

// @desc    Check if live Gemini AI is enabled
// @route   GET /api/ai/status
export const getAiStatus = (req, res) => {
  res.json({
    enabled: Boolean(process.env.GEMINI_API_KEY),
    provider: 'gemini',
    model: process.env.GEMINI_MODEL || DEFAULT_MODEL,
  });
};

// @desc    Chat with Gemini AI Reading Assistant grounded in open book
// @route   POST /api/ai/chat
export const chatWithAssistant = async (req, res) => {
  try {
    const {
      prompt,
      currentPage = 1,
      bookTitle = 'Untitled Book',
      bookAuthor = 'Unknown Author',
      bookGenre = '',
      bookDescription = '',
      totalPages = 1,
      pages = [],
      history = [],
      attachmentText = null,
    } = req.body || {};

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return res.status(400).json({ error: 'prompt is required' });
    }

    const indexedText = buildIndexedPagesContext(pages);
    const maxPage = Math.max(1, Number(totalPages) || pages.length || 1);

    const systemInstruction = [
      'You are Readify AI Reading Assistant — a calm, scholarly, and concise literary companion inside an online digital reader.',
      `Current book: "${bookTitle}" by ${bookAuthor}${bookGenre ? ` (${bookGenre})` : ''}.`,
      bookDescription ? `Catalog synopsis: ${bookDescription}` : '',
      `The reader is currently viewing Page ${currentPage} of ${maxPage}.`,
      attachmentText ? `The reader explicitly attached context from: ${attachmentText}.` : '',
      'Guidelines:',
      `- Format responses in crisp, readable Markdown (use ### headings, **bold**, bullet points with "- ", and occasional > blockquotes).`,
      `- Whenever referring to concepts or passages from the reader's pages, insert exact clickable citations formatted as [[page:N]] (where N is an integer between 1 and ${maxPage}).`,
      '- Keep answers focused, accurate, and easy to scan inside a 365px reading sidebar (120–260 words unless asked for deeper detail).',
      '- Distinguish clearly between verbatim text on the open reader pages and general knowledge of the published work if asked about chapters beyond the preview.',
      '',
      '--- INDEXED READER PAGES ---',
      indexedText,
    ]
      .filter(Boolean)
      .join('\n');

    const contents = [];
    if (Array.isArray(history)) {
      for (const msg of history.slice(-8)) {
        if (!msg?.content) continue;
        contents.push({
          role: msg.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: String(msg.content) }],
        });
      }
    }

    contents.push({
      role: 'user',
      parts: [{ text: prompt.trim() }],
    });

    const result = await callGemini({ contents, systemInstruction });

    res.json({
      markdown: result.text || 'I could not generate a response for that question.',
      model: result.model,
      usage: result.usage,
    });
  } catch (error) {
    console.error('AI chat error:', error.message);
    res.status(error.status || 500).json({
      error: error.message || 'Failed to get AI response',
    });
  }
};

// @desc    Generate structured AI key takeaways for a book
// @route   POST /api/ai/summarize
export const summarizeBook = async (req, res) => {
  try {
    const { bookId, title, author, genre, description } = req.body || {};
    let resolvedBook = null;

    if (bookId) {
      resolvedBook = await findBookByIdOrSlug(bookId);
    }

    const finalTitle = resolvedBook?.title || title;
    const finalAuthor = resolvedBook?.author || author || 'Unknown Author';
    const finalGenre = resolvedBook?.genre || genre || 'Literature';
    const finalDescription = resolvedBook?.description || description || '';

    if (!finalTitle) {
      return res.status(400).json({ error: 'bookId or title is required' });
    }

    const prompt = [
      `Create a crisp editorial summary card for "${finalTitle}" by ${finalAuthor} (Genre: ${finalGenre}).`,
      finalDescription ? `Synopsis: ${finalDescription}` : '',
      'Include exactly three sections in clean Markdown:',
      '### Core Thesis',
      '(2 concise sentences)',
      '### 3 Key Takeaways',
      '- Bullet 1',
      '- Bullet 2',
      '- Bullet 3',
      '### Best Read When',
      '(1 sentence on who benefits most from reading this book)',
    ]
      .filter(Boolean)
      .join('\n');

    const result = await callGemini({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      systemInstruction: 'You are an editorial literary curator for Readify. Write insightful, spoiler-free, tight Markdown.',
    });

    res.json({
      summary: result.text,
      bookTitle: finalTitle,
      model: result.model,
    });
  } catch (error) {
    console.error('AI summarize error:', error.message);
    res.status(error.status || 500).json({
      error: error.message || 'Failed to summarize book',
    });
  }
};
