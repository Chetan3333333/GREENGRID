const apiKey = (import.meta.env.VITE_GEMINI_API_KEY || '').trim();

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

const GEMINI_ENDPOINTS = [
    `https://generativelanguage.googleapis.com/v1/models/${DEFAULT_GEMINI_MODEL}:generateContent`,
    `https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_GEMINI_MODEL}:generateContent`,
];

export function isGeminiConfigured() {
    return Boolean(apiKey);
}

function toRestParts(parts, systemInstruction) {
    const rawParts = Array.isArray(parts) ? parts : [parts];
    const mapped = rawParts.map((part) => {
        if (typeof part === 'string') {
            return { text: part };
        }
        if (part?.inlineData) {
            return {
                inline_data: {
                    mime_type: part.inlineData.mimeType,
                    data: part.inlineData.data,
                },
            };
        }
        return part;
    });

    if (systemInstruction) {
        mapped.unshift({ text: `SYSTEM INSTRUCTIONS:\n${systemInstruction}\n\n` });
    }
    return mapped;
}

/**
 * Call Gemini REST API directly using gemini-3.5-flash-lite (v1 with v1beta fallback).
 * Returns an object compatible with `{ response: { text: () => string } }`.
 */
export async function generateGeminiContent(parts, systemInstruction) {
    if (!apiKey) {
        throw new Error('Gemini API key not configured. Set VITE_GEMINI_API_KEY in .env (or Vercel Environment Variables) and redeploy.');
    }

    const body = JSON.stringify({
        contents: [
            {
                role: 'user',
                parts: toRestParts(parts, systemInstruction),
            },
        ],
    });

    let lastError;
    for (const url of GEMINI_ENDPOINTS) {
        const res = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': apiKey,
            },
            body,
        });

        const payload = await res.json().catch(() => ({}));
        if (res.ok) {
            const text = (payload.candidates?.[0]?.content?.parts || [])
                .map((p) => p.text || '')
                .join('');
            return {
                response: {
                    text: () => text,
                },
            };
        }

        const errMsg = payload?.error?.message || `HTTP ${res.status} from ${url}`;
        lastError = new Error(`[${res.status}] ${errMsg}`);
        if (res.status !== 404) {
            throw lastError;
        }
    }

    throw lastError;
}

/**
 * Convert a browser FileReader data URL (e.g. data:image/png;base64,...)
 * into the inlineData object expected by Gemini.
 */
export function dataUrlToGenerativePart(dataUrl) {
    const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl || '');
    if (!match) {
        throw new Error('Invalid image data URL.');
    }
    return {
        inlineData: {
            mimeType: match[1],
            data: match[2],
        },
    };
}

/**
 * Strip markdown fences and parse JSON returned by Gemini.
 */
export function parseGeminiJson(text) {
    const stripped = (text || '')
        .replace(/```json/gi, '')
        .replace(/```/g, '')
        .trim();

    try {
        return JSON.parse(stripped);
    } catch {
        const objMatch = stripped.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
        if (objMatch) {
            return JSON.parse(objMatch[1]);
        }
        throw new Error('AI returned an unexpected response format.');
    }
}
