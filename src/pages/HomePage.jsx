import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
    Apple, Cpu, Recycle, Coins, TrendingUp,
    ChevronRight, Leaf, ArrowRight, Sparkles, Gavel,
    Shield, Package, Users, Bot
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { getUserTransactions, getListedItems, calculateGreenScore } from '../services/database';

const fadeUp = (d = 0) => ({
    initial: { opacity: 0, y: 18 },
    animate: { opacity: 1, y: 0 },
    transition: { delay: d, duration: 0.4 },
});

export default function HomePage() {
    const navigate = useNavigate();
    const { currentUser, userProfile } = useAuth();
    const [recentActivity, setRecentActivity] = useState([]);
    const [liveStats, setLiveStats] = useState({ totalListings: 0, openListings: 0 });

    const displayName = userProfile?.name || currentUser?.displayName || 'Green Hero';
    const greenCoins = userProfile?.greenCoins ?? 0;
    const greenScore = calculateGreenScore(userProfile);
    const co2Reduced = userProfile?.co2Reduced ?? 0;
    const itemsRecycled = userProfile?.itemsRecycled ?? 0;

    // Load recent transactions & live platform listing count
    useEffect(() => {
        async function loadRecent() {
            if (!currentUser) return;
            try {
                const [txs, items] = await Promise.all([
                    getUserTransactions(currentUser.uid),
                    getListedItems(),
                ]);
                setRecentActivity(txs.slice(0, 5));
                setLiveStats({
                    totalListings: items.length,
                    openListings: items.filter(i => i.status !== 'sold').length,
                });
            } catch (err) {
                console.error('Failed to load activity:', err);
            }
        }
        loadRecent();
    }, [currentUser, userProfile]);

    return (
        <div className="page-container">
            {/* Greeting */}
            <motion.div {...fadeUp(0)} style={s.greeting}>
                <p style={s.hello}>Hello, <span style={s.name}>{displayName}</span> 🌿</p>
                <p style={s.subtitle}>Smart Recycling Exchange — AI-powered circular material recovery</p>
            </motion.div>

            {/* Quick Stats */}
            <motion.div {...fadeUp(0.1)} style={s.statsRow}>
                <div className="card card-sm" style={s.statCard}>
                    <div style={{ ...s.statIcon, background: 'rgba(16,185,129,0.15)' }}>
                        <Coins size={18} color="#10b981" />
                    </div>
                    <div>
                        <div className="stat-value gradient-text" style={{ fontSize: '1.3rem' }}>{greenCoins.toLocaleString()}</div>
                        <div className="stat-label">GreenCoins</div>
                    </div>
                </div>
                <div className="card card-sm" style={s.statCard}>
                    <div style={{ ...s.statIcon, background: 'rgba(245,158,11,0.15)' }}>
                        <TrendingUp size={18} color="#f59e0b" />
                    </div>
                    <div>
                        <div className="stat-value gradient-gold-text" style={{ fontSize: '1.3rem' }}>{greenScore}</div>
                        <div className="stat-label">Green Score</div>
                    </div>
                </div>
            </motion.div>

            {/* Platform Stats */}
            <motion.div {...fadeUp(0.15)} className="card card-sm" style={{ marginBottom: 16, background: 'rgba(16,185,129,0.04)', border: '1px solid rgba(16,185,129,0.12)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-around', textAlign: 'center' }}>
                    {[
                        { val: String(itemsRecycled), label: 'Items Recycled', icon: Package },
                        { val: `${co2Reduced} kg`, label: 'CO₂ Saved', icon: Leaf },
                        { val: `${liveStats.openListings}/${liveStats.totalListings}`, label: 'Live Exchange', icon: Shield },
                    ].map((stat, i) => (
                        <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                            <stat.icon size={16} color="#10b981" />
                            <span style={{ fontWeight: 800, fontSize: '1rem', color: '#34d399' }}>{stat.val}</span>
                            <span style={{ fontSize: '0.6rem', color: '#64748b', lineHeight: 1.2 }}>{stat.label}</span>
                        </div>
                    ))}
                </div>
            </motion.div>

            {/* AI Material Evaluator CTA */}
            <motion.div
                {...fadeUp(0.2)}
                className="card"
                style={s.scanCta}
                onClick={() => navigate('/scan')}
            >
                <div style={s.scanLeft}>
                    <div style={s.scanIcon}>
                        <Sparkles size={24} color="#fff" />
                    </div>
                    <div>
                        <h3 style={s.scanTitle}>AI Material Evaluator</h3>
                        <p style={s.scanDesc}>Scan → Evaluate → Route to Exchange</p>
                    </div>
                </div>
                <ArrowRight size={20} color="#10b981" />
            </motion.div>

            {/* Resource Categories */}
            <motion.div {...fadeUp(0.3)}>
                <div className="section-header">
                    <span className="section-title">Resource Categories</span>
                </div>
                <div style={s.categories}>
                    {[
                        { icon: Apple, label: 'Food &\nOrganics', color: '#10b981', bg: 'rgba(16,185,129,0.12)', to: '/food' },
                        { icon: Cpu, label: 'Electronics\n& E-Waste', color: '#3b82f6', bg: 'rgba(59,130,246,0.12)', to: '/electronics' },
                        { icon: Recycle, label: 'Recyclable\nMaterials', color: '#f59e0b', bg: 'rgba(245,158,11,0.12)', to: '/recyclables' },
                    ].map((cat) => (
                        <motion.div
                            key={cat.label}
                            className="card card-sm"
                            style={s.catCard}
                            onClick={() => navigate(cat.to)}
                            whileTap={{ scale: 0.96 }}
                        >
                            <div style={{ ...s.catIcon, background: cat.bg }}>
                                <cat.icon size={26} color={cat.color} />
                            </div>
                            <p style={s.catLabel}>{cat.label}</p>
                            <ChevronRight size={16} color="#475569" style={{ marginTop: 6 }} />
                        </motion.div>
                    ))}
                </div>
            </motion.div>

            {/* AI Chatbot CTA */}
            <motion.div {...fadeUp(0.32)}>
                <div className="card" style={{ cursor: 'pointer', background: 'linear-gradient(135deg, rgba(139,92,246,0.08), rgba(59,130,246,0.06))', border: '1px solid rgba(139,92,246,0.15)' }} onClick={() => navigate('/chatbot')}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                        <div className="icon-circle" style={{ background: 'rgba(139,92,246,0.12)' }}>
                            <Bot size={24} color="#8b5cf6" />
                        </div>
                        <div style={{ flex: 1 }}>
                            <p style={{ fontWeight: 700, fontSize: '0.95rem' }}>AI Assistant</p>
                            <p style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: 2 }}>Test products & ask doubts</p>
                        </div>
                        <span className="badge" style={{ background: 'rgba(139,92,246,0.12)', color: '#a78bfa', border: '1px solid rgba(139,92,246,0.2)', fontSize: '0.65rem' }}>✨ NEW</span>
                        <ChevronRight size={16} color="#8b5cf6" />
                    </div>
                </div>
            </motion.div>

            {/* Quick Actions */}
            <motion.div {...fadeUp(0.35)}>
                <div className="section-header" style={{ marginTop: 8 }}>
                    <span className="section-title">Quick Actions</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {[
                        { icon: Gavel, label: 'Material Exchange', desc: 'View live recycler bids', to: '/bidding', color: '#f59e0b' },
                        { icon: Coins, label: 'GreenCoins Wallet', desc: 'Earn & spend eco rewards', to: '/wallet', color: '#10b981' },
                        { icon: TrendingUp, label: 'Green Credit Score', desc: 'Track your sustainability rating', to: '/credit-score', color: '#3b82f6' },
                        { icon: Leaf, label: 'Circular Marketplace', desc: 'Shop with GreenCoins', to: '/marketplace', color: '#34d399' },
                    ].map((item) => (
                        <motion.div
                            key={item.label}
                            className="list-item"
                            style={{ cursor: 'pointer' }}
                            onClick={() => navigate(item.to)}
                            whileTap={{ scale: 0.98 }}
                        >
                            <div className="icon-circle-sm" style={{ background: `${item.color}18` }}>
                                <item.icon size={18} color={item.color} />
                            </div>
                            <div style={{ flex: 1 }}>
                                <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{item.label}</div>
                                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{item.desc}</div>
                            </div>
                            <ChevronRight size={16} color="#475569" />
                        </motion.div>
                    ))}
                </div>
            </motion.div>

            {/* Recent Activity */}
            <motion.div {...fadeUp(0.5)}>
                <div className="section-header" style={{ marginTop: 8 }}>
                    <span className="section-title">Recent Activity</span>
                    <span className="section-link" style={{ cursor: 'pointer' }} onClick={() => navigate('/activity')}>View all</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {recentActivity.length === 0 ? (
                        <div className="list-item" style={{ textAlign: 'center', justifyContent: 'center', color: '#64748b', fontSize: '0.85rem' }}>
                            No activity yet — scan an item to get started! 🌿
                        </div>
                    ) : (
                        recentActivity.map((tx, i) => (
                            <div key={tx.id} className="list-item" style={{ opacity: 1 - i * 0.1 }}>
                                <span style={{ fontSize: '1.5rem' }}>{tx.emoji || '🪙'}</span>
                                <div style={{ flex: 1 }}>
                                    <div style={{ fontWeight: 500, fontSize: '0.85rem' }}>{tx.reason}</div>
                                    <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                                        {new Date(tx.createdAt).toLocaleDateString()}
                                    </div>
                                </div>
                                <span className={`badge ${tx.type === 'spend' ? 'badge-gold' : 'badge-green'}`}>
                                    {tx.type === 'spend' ? `-${Math.abs(tx.coins)}` : `+${tx.coins}`} 🪙
                                </span>
                            </div>
                        ))
                    )}
                </div>
            </motion.div>
        </div>
    );
}

const s = {
    greeting: { marginBottom: 18 },
    hello: { fontSize: '1.4rem', fontWeight: 700 },
    name: { color: '#34d399' },
    subtitle: { fontSize: '0.82rem', color: '#94a3b8', marginTop: 4 },
    statsRow: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 },
    statCard: { display: 'flex', alignItems: 'center', gap: 12 },
    statIcon: { width: 40, height: 40, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center' },
    scanCta: {
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20, cursor: 'pointer',
        background: 'linear-gradient(135deg, rgba(16,185,129,0.12), rgba(5,150,105,0.06))',
        border: '1px solid rgba(16,185,129,0.2)',
    },
    scanLeft: { display: 'flex', alignItems: 'center', gap: 14 },
    scanIcon: {
        width: 48, height: 48, borderRadius: 14,
        background: 'linear-gradient(135deg, #10b981, #059669)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
    },
    scanTitle: { fontWeight: 700, fontSize: '1rem' },
    scanDesc: { fontSize: '0.78rem', color: '#94a3b8', marginTop: 2 },
    categories: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 10 },
    catCard: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, textAlign: 'center', cursor: 'pointer', padding: 16 },
    catIcon: { width: 52, height: 52, borderRadius: 16, display: 'flex', alignItems: 'center', justifyContent: 'center' },
    catLabel: { fontSize: '0.72rem', fontWeight: 600, whiteSpace: 'pre-line', lineHeight: 1.3, color: '#cbd5e1' },
};
