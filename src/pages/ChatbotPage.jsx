import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    Send, Bot, User, HelpCircle, Package,
    RotateCcw, ImagePlus, X, AlertCircle
} from 'lucide-react';
import {
    isGeminiConfigured,
    generateGeminiContent,
    dataUrlToGenerativePart,
} from '../services/gemini';

/* ─── Mode System Prompts ─── */
const SYSTEM_PROMPTS = {
    product: `You are GreenGrid AI — an expert circular-economy, e-waste, and recycling material evaluator for India.
When the user describes a product/material (or sends an image of one), analyze it and reply concisely using this clear format:
🧪 **AI Material Analysis: <Item Name>**
📊 **Condition:** <Assess or state assumed condition>
⚠️ **Hazard Level:** <None / Low / Medium / High + brief reason>
🔬 **Recoverable Materials:** <Key metals/polymers/components>
💰 **Estimated Recovery Value:** <Realistic Indian market range in ₹, or ₹/kg>
📈 **Recyclability Grade:** <A+ / A / B+ / B / C>
🌍 **CO₂ Impact:** <Estimated kg CO₂ saved by recycling vs landfill>
🚀 **Recommended GreenGrid Route:** <Material Exchange (Bidding) / Smart Deal / NGO Donation / Certified Hazardous Recycling / Composting>
💡 **Preparation Tip:** <1–2 practical tips before pickup or drop-off>

If the user asks a follow-up question about that item, answer directly and practically without repeating the full template unless asked about a new item.`,

    doubt: `You are GreenGrid AI — the helpful assistant for the GreenGrid Smart Recycling & Circular Value Platform (India).
Answer user questions clearly, accurately, and concisely. Keep responses structured with emojis and short bullet points.

Platform knowledge you should use when answering GreenGrid-specific questions:
- **What is GreenGrid?** An AI-powered circular economy & waste recovery platform connecting waste owners with verified recyclers and NGOs. Unlike P2P resale sites (like OLX) for usable goods, GreenGrid focuses on end-of-life resource recovery, hazard detection, and verified recycling.
- **AI Material Evaluator (Scan):** Users capture/upload a photo; Gemini Vision identifies materials, condition, hazard level, estimated ₹ value, and routes items to NGO Donation (reusable/fresh food) or Material Exchange Bidding (e-waste, plastics, metals, paper).
- **Material Exchange (Live Bidding) & Smart Deal:** Certified merchants compete via live bids for posted materials, or users negotiate 1-on-1 via Smart Deal (Accept, Counter-offer, or Inspection).
- **Rewards (₹ + GreenCoins + Green Score):** Users earn real ₹ payouts from accepted recycler bids plus GreenCoins for scans, donations, and composting, redeemable in the Eco Shop. Green Credit Score (0–900) reflects items recycled, donations, and GreenCoins.
- **Food Rescue & Zero Waste Chef:** Connects edible surplus food with nearby NGOs, includes an AI Fridge Tracker & Zero Waste Chef for Indian leftovers, and a Compost Wizard for organic scraps.`,
};

const WELCOME_MESSAGES = {
    product:
        '🧪 **Product Testing Mode (Gemini AI)**\n\nDescribe any item or attach a photo, and I\'ll evaluate its materials, hazard level, ₹ recovery value, and best GreenGrid route.\n\nTry: "Broken Samsung phone" or "5kg PET bottles"',
    doubt:
        '💬 **Ask Me Anything (Gemini AI)**\n\nAsk any question about GreenGrid, recycling rules, e-waste safety, bidding, GreenCoins, or sustainability!\n\nTry: "How does bidding work?" or "Is Lithium battery hazardous?"',
};

/* ─── Quick Suggestions ─── */
const productSuggestions = [
    '📱 Broken smartphone value?',
    '💻 Old laptop PCB recovery?',
    '🔋 Is a swollen Li-ion battery safe?',
    '🧴 5kg PET plastic bottle rate?',
    '📰 10kg old newspaper value?',
    '🥫 Aluminium cans recycling price?',
];

const doubtSuggestions = [
    '❓ What is GreenGrid?',
    '💰 How do I earn ₹ and GreenCoins?',
    '🤝 How does live bidding work?',
    '🆚 How is GreenGrid different from OLX?',
    '📊 How is Green Credit Score calculated?',
    '♻️ Which materials can I recycle?',
];

/* ─── Safe Inline Formatting (**bold**) ─── */
function renderFormattedLine(line) {
    const parts = line.split(/(\*\*.*?\*\*)/g);
    return parts.map((part, idx) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
            return <strong key={idx}>{part.slice(2, -2)}</strong>;
        }
        return <span key={idx}>{part}</span>;
    });
}

/* ─── Component ─── */
export default function ChatbotPage() {
    const [mode, setMode] = useState('product'); // 'product' | 'doubt'
    const [messages, setMessages] = useState([]);
    const [input, setInput] = useState('');
    const [photo, setPhoto] = useState(null);
    const [typing, setTyping] = useState(false);
    const chatRef = useRef(null);
    const fileRef = useRef(null);
    const historyRef = useRef([]);
    const apiReady = isGeminiConfigured();

    const resetChat = (targetMode = mode) => {
        historyRef.current = [];
        setPhoto(null);
        setMessages([{ from: 'bot', text: WELCOME_MESSAGES[targetMode] }]);
    };

    useEffect(() => {
        resetChat(mode);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mode]);

    useEffect(() => {
        if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight;
    }, [messages, typing]);

    const handlePhotoSelect = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => setPhoto(ev.target.result);
        reader.readAsDataURL(file);
        e.target.value = '';
    };

    const handleSend = async (textOverride) => {
        const msg = (textOverride ?? input).trim();
        const attachedPhoto = textOverride ? null : photo;
        if (!msg && !attachedPhoto) return;
        if (typing) return;

        if (!textOverride) {
            setInput('');
            setPhoto(null);
        }

        const userMsg = {
            from: 'user',
            text: msg || 'Analyze this item photo for recycling and value.',
            photo: attachedPhoto,
        };
        setMessages(prev => [...prev, userMsg]);
        setTyping(true);

        try {
            const recentHistory = historyRef.current.slice(-10);
            const conversationContext = recentHistory.length
                ? `Previous conversation:\n${recentHistory.map(h => `${h.role}: ${h.text}`).join('\n')}\n\n`
                : '';

            const promptText = `${conversationContext}User: ${userMsg.text}`;
            const parts = [promptText];
            if (attachedPhoto) {
                parts.push(dataUrlToGenerativePart(attachedPhoto));
            }

            const result = await generateGeminiContent(parts, SYSTEM_PROMPTS[mode]);
            const replyText = result.response.text().trim();

            historyRef.current.push(
                { role: 'User', text: attachedPhoto ? `${userMsg.text} [attached photo]` : userMsg.text },
                { role: 'Assistant', text: replyText }
            );

            setMessages(prev => [
                ...prev,
                { from: 'bot', text: replyText, isResult: mode === 'product' },
            ]);
        } catch (err) {
            console.error('Chatbot Gemini error:', err);
            const hint = !apiReady
                ? '⚠️ **Gemini API key not configured.**\n\nAdd `VITE_GEMINI_API_KEY=your_key` to the `.env` file in the project root and restart `npm run dev`.'
                : `⚠️ **AI request failed:** ${err.message || 'Please check your API key, quota, or internet connection.'}`;
            setMessages(prev => [...prev, { from: 'bot', text: hint }]);
        } finally {
            setTyping(false);
        }
    };

    const suggestions = mode === 'product' ? productSuggestions : doubtSuggestions;

    return (
        <div className="page-container" style={{ display: 'flex', flexDirection: 'column', height: '100dvh', paddingTop: 'calc(var(--header-height) + 12px)', paddingBottom: 'calc(var(--nav-height) + 10px)' }}>

            {/* Mode Tabs + Reset */}
            <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} style={s.tabRow}>
                <button
                    className={`tab-pill ${mode === 'product' ? 'active' : ''}`}
                    style={{ flex: 1, justifyContent: 'center' }}
                    onClick={() => setMode('product')}
                >
                    <Package size={14} /> Product Test
                </button>
                <button
                    className={`tab-pill ${mode === 'doubt' ? 'active' : ''}`}
                    style={{ flex: 1, justifyContent: 'center' }}
                    onClick={() => setMode('doubt')}
                >
                    <HelpCircle size={14} /> Ask Doubts
                </button>
                <button
                    className="tab-pill"
                    style={{ padding: '8px 10px' }}
                    onClick={() => resetChat(mode)}
                    title="Reset conversation"
                >
                    <RotateCcw size={14} />
                </button>
            </motion.div>

            {/* Missing API Key Banner */}
            {!apiReady && (
                <div style={s.warnBanner}>
                    <AlertCircle size={14} color="#f59e0b" style={{ flexShrink: 0 }} />
                    <span>Gemini API key missing — add <code>VITE_GEMINI_API_KEY</code> in <code>.env</code> and restart Vite.</span>
                </div>
            )}

            {/* Chat Messages */}
            <div ref={chatRef} style={s.chatArea}>
                <AnimatePresence>
                    {messages.map((msg, i) => (
                        <motion.div
                            key={i}
                            initial={{ opacity: 0, y: 10, scale: 0.95 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            transition={{ duration: 0.3 }}
                            style={{ display: 'flex', justifyContent: msg.from === 'user' ? 'flex-end' : 'flex-start', marginBottom: 10 }}
                        >
                            {msg.from === 'bot' && (
                                <div style={s.botIcon}>
                                    <Bot size={14} color="#10b981" />
                                </div>
                            )}
                            <div style={{
                                ...s.bubble,
                                ...(msg.from === 'user' ? s.userBubble : s.botBubble),
                                ...(msg.isResult ? s.resultBubble : {}),
                            }}>
                                {msg.photo && (
                                    <img
                                        src={msg.photo}
                                        alt="Uploaded item"
                                        style={{ width: '100%', maxHeight: 160, objectFit: 'cover', borderRadius: 10, marginBottom: 8 }}
                                    />
                                )}
                                {msg.text.split('\n').map((line, j) => (
                                    <p key={j} style={{ margin: line === '' ? 6 : 2 }}>
                                        {renderFormattedLine(line)}
                                    </p>
                                ))}
                            </div>
                            {msg.from === 'user' && (
                                <div style={s.userIcon}>
                                    <User size={14} color="#3b82f6" />
                                </div>
                            )}
                        </motion.div>
                    ))}
                </AnimatePresence>

                {/* Typing Indicator */}
                {typing && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}
                    >
                        <div style={s.botIcon}>
                            <Bot size={14} color="#10b981" />
                        </div>
                        <div style={{ ...s.bubble, ...s.botBubble, display: 'flex', gap: 4, padding: '12px 18px' }}>
                            <motion.span animate={{ opacity: [0.3, 1, 0.3] }} transition={{ repeat: Infinity, duration: 1, delay: 0 }} style={s.dot} />
                            <motion.span animate={{ opacity: [0.3, 1, 0.3] }} transition={{ repeat: Infinity, duration: 1, delay: 0.2 }} style={s.dot} />
                            <motion.span animate={{ opacity: [0.3, 1, 0.3] }} transition={{ repeat: Infinity, duration: 1, delay: 0.4 }} style={s.dot} />
                        </div>
                    </motion.div>
                )}
            </div>

            {/* Quick Suggestions */}
            {messages.length <= 1 && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }} style={s.suggestRow}>
                    {suggestions.map((sug, i) => (
                        <motion.button
                            key={i}
                            className="tab-pill"
                            style={{ fontSize: '0.72rem', whiteSpace: 'nowrap' }}
                            onClick={() => handleSend(sug)}
                            whileTap={{ scale: 0.95 }}
                        >
                            {sug}
                        </motion.button>
                    ))}
                </motion.div>
            )}

            {/* Attached Photo Preview */}
            {photo && (
                <div style={s.photoPreviewRow}>
                    <img src={photo} alt="Preview" style={s.photoThumb} />
                    <span style={{ fontSize: '0.75rem', color: '#94a3b8', flex: 1 }}>Photo attached for AI analysis</span>
                    <button onClick={() => setPhoto(null)} style={s.removePhotoBtn} title="Remove photo">
                        <X size={14} color="#94a3b8" />
                    </button>
                </div>
            )}

            {/* Input Bar */}
            <div style={s.inputBar}>
                <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={handlePhotoSelect}
                />
                {mode === 'product' && (
                    <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        style={s.attachBtn}
                        title="Attach item photo"
                        disabled={typing}
                    >
                        <ImagePlus size={18} color="#94a3b8" />
                    </button>
                )}
                <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                    placeholder={mode === 'product' ? 'Describe your item or attach a photo...' : 'Ask any question about GreenGrid...'}
                    style={s.input}
                    disabled={typing}
                />
                <motion.button
                    style={s.sendBtn}
                    onClick={() => handleSend()}
                    whileTap={{ scale: 0.9 }}
                    disabled={typing || (!input.trim() && !photo)}
                >
                    <Send size={18} color={(input.trim() || photo) && !typing ? '#10b981' : '#475569'} />
                </motion.button>
            </div>
        </div>
    );
}

const s = {
    tabRow: { display: 'flex', gap: 8, marginBottom: 10 },
    warnBanner: {
        display: 'flex', alignItems: 'center', gap: 8,
        padding: '8px 12px', marginBottom: 10, borderRadius: 10,
        background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.25)',
        fontSize: '0.72rem', color: '#fbbf24',
    },
    chatArea: {
        flex: 1, overflowY: 'auto', paddingRight: 4,
        scrollBehavior: 'smooth',
    },
    bubble: {
        maxWidth: '80%', padding: '10px 14px',
        borderRadius: 16, fontSize: '0.82rem', lineHeight: 1.55,
        wordBreak: 'break-word',
    },
    userBubble: {
        background: 'linear-gradient(135deg, #10b981, #059669)',
        color: '#fff', borderBottomRightRadius: 4,
    },
    botBubble: {
        background: 'rgba(255,255,255,0.06)',
        border: '1px solid rgba(255,255,255,0.08)',
        color: '#e2e8f0', borderBottomLeftRadius: 4,
    },
    resultBubble: {
        background: 'rgba(16,185,129,0.06)',
        border: '1px solid rgba(16,185,129,0.15)',
    },
    botIcon: {
        width: 28, height: 28, borderRadius: '50%',
        background: 'rgba(16,185,129,0.1)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        flexShrink: 0, marginRight: 6, marginTop: 2,
    },
    userIcon: {
        width: 28, height: 28, borderRadius: '50%',
        background: 'rgba(59,130,246,0.1)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        flexShrink: 0, marginLeft: 6, marginTop: 2,
    },
    dot: {
        width: 6, height: 6, borderRadius: '50%',
        background: '#10b981',
    },
    suggestRow: {
        display: 'flex', gap: 6, overflowX: 'auto',
        paddingBottom: 8, marginBottom: 4,
    },
    photoPreviewRow: {
        display: 'flex', alignItems: 'center', gap: 10,
        padding: '6px 10px', marginBottom: 6, borderRadius: 12,
        background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)',
    },
    photoThumb: {
        width: 36, height: 36, borderRadius: 8, objectFit: 'cover',
    },
    removePhotoBtn: {
        background: 'none', border: 'none', cursor: 'pointer', padding: 4,
    },
    inputBar: {
        display: 'flex', alignItems: 'center', gap: 8,
        padding: '8px 12px',
        background: 'rgba(255,255,255,0.04)',
        borderRadius: 16, border: '1px solid rgba(255,255,255,0.08)',
    },
    attachBtn: {
        width: 36, height: 36, borderRadius: '50%',
        background: 'rgba(255,255,255,0.05)', border: 'none',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        cursor: 'pointer', flexShrink: 0,
    },
    input: {
        flex: 1, background: 'none', border: 'none', outline: 'none',
        color: '#f1f5f9', fontSize: '0.88rem', fontFamily: 'inherit',
    },
    sendBtn: {
        width: 40, height: 40, borderRadius: '50%',
        background: 'rgba(16,185,129,0.1)', border: 'none',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        cursor: 'pointer', flexShrink: 0,
    },
};
