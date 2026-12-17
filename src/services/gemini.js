import { GoogleGenerativeAI } from '@google/generative-ai';

const apiKey = (import.meta.env.VITE_GEMINI_API_KEY || '').trim();
const genAI = apiKey ? new GoogleGenerativeAI(apiKey) : null;

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

export function isGeminiConfigured() {
    return Boolean(genAI);
}

export function getGeminiModel(modelName = DEFAULT_GEMINI_MODEL, systemInstruction) {
    if (!genAI) {
        throw new Error('Gemini API key not configured. Set VITE_GEMINI_API_KEY in .env and restart the dev server.');
    }
    const config = { model: modelName };
    if (systemInstruction) {
        config.systemInstruction = systemInstruction;
    }
    return genAI.getGenerativeModel(config);
}

/**
 * Convert a browser FileReader data URL (e.g. data:image/png;base64,...)
 * into the inlineData object expected by @google/generative-ai.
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
