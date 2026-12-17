import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    Gavel, Shield, Star, MapPin, ChevronRight,
    CheckCircle, TrendingUp, Truck, ArrowRight,
    Coins, X, Loader2, Sparkles, Package, Send
} from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import {
    getListedItems,
    listenToItem,
    placeBidOnItem,
    acceptBidOnItem,
} from '../services/database';

const fadeUp = (d = 0) => ({
    initial: { opacity: 0, y: 18 },
    animate: { opacity: 1, y: 0 },
    transition: { delay: d, duration: 0.4 },
});

const DEMO_MERCHANTS = [
    { merchant: 'GreenTech Recyclers', location: 'Mumbai', rating: 4.9, reviews: 312, pickup: '2 hours', method: 'Certified smelting & material recovery', speciality: 'E-Waste Specialist' },
    { merchant: 'EcoCircuit Solutions', location: 'Pune', rating: 4.7, reviews: 245, pickup: '4 hours', method: 'Component-level recovery', speciality: 'PCB & Component Recovery' },
    { merchant: 'UrbanMine Technologies', location: 'Bangalore', rating: 4.8, reviews: 278, pickup: '3 hours', method: 'Advanced pyrometallurgy', speciality: 'Smart Device Recycling' },
];

function formatMaterialsText(materials) {
    if (!materials) return 'Assessed by GreenGrid AI';
    if (typeof materials === 'string') return materials;
    if (Array.isArray(materials) && materials.length > 0) {
        return materials.map(m => `${m.name}${m.weight ? ` (${m.weight})` : ''}`).join(', ');
    }
    return 'Assessed by GreenGrid AI';
}

function estimateBasePrice(recoveryValue) {
    const match = String(recoveryValue || '').match(/\d+/g);
    if (!match || match.length === 0) return 450;
    const nums = match.map(Number);
    return Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);
}

export default function BiddingPage() {
    const navigate = useNavigate();
    const { itemId: paramItemId } = useParams();
    const [searchParams] = useSearchParams();
    const queryItemId = searchParams.get('itemId');
    const requestedItemId = paramItemId || queryItemId;

    const { currentUser, userProfile, fetchUserProfile } = useAuth();

    const [activeItemId, setActiveItemId] = useState(requestedItemId || null);
    const [item, setItem] = useState(null);
    const [loading, setLoading] = useState(true);
    const [showConfirm, setShowConfirm] = useState(null);
    const [actionLoading, setActionLoading] = useState(false);

    // Merchant Bid Form state
    const [bidAmount, setBidAmount] = useState('');
    const [pickupTime, setPickupTime] = useState('2 hours');
    const [recoveryMethod, setRecoveryMethod] = useState('Certified material recovery');
    const [bidSubmittedMsg, setBidSubmittedMsg] = useState('');
    const [bidError, setBidError] = useState('');

    // Resolve itemId if none passed in URL
    useEffect(() => {
        if (requestedItemId) {
            setActiveItemId(requestedItemId);
            return;
        }
        let cancelled = false;
        async function resolveLatest() {
            setLoading(true);
            try {
                const items = await getListedItems();
                if (cancelled) return;
                const openItem = items.find(i => i.status !== 'sold') || items[0];
                if (openItem) {
                    setActiveItemId(openItem.id);
                } else {
                    setItem(null);
                    setLoading(false);
                }
            } catch (err) {
                console.error('Failed to load listings:', err);
                if (!cancelled) setLoading(false);
            }
        }
        resolveLatest();
        return () => { cancelled = true; };
    }, [requestedItemId]);

    // Real-time listener for the active item & its bids
    useEffect(() => {
        if (!activeItemId) return;
        setLoading(true);
        const unsub = listenToItem(activeItemId, (liveItem) => {
            setItem(liveItem);
            setLoading(false);
        });
        return unsub;
    }, [activeItemId]);

    const bids = item?.bidsList || [];
    const highestBid = bids.length ? Math.max(...bids.map(b => b.bid || 0)) : 0;
    const isOwner = Boolean(currentUser && item && item.userId === currentUser.uid);
    const isMerchant = userProfile?.role === 'merchant';
    const canPlaceBid = Boolean(item && item.status !== 'sold' && currentUser && (isMerchant || !isOwner));

    const handlePlaceBid = async (e) => {
        e.preventDefault();
        setBidError('');
        setBidSubmittedMsg('');
        const amount = Number(bidAmount);
        if (!amount || amount <= 0) {
            setBidError('Enter a valid bid amount in ₹.');
            return;
        }
        setActionLoading(true);
        try {
            await placeBidOnItem(item.id, {
                merchantId: currentUser.uid,
                merchant: userProfile?.name || currentUser.displayName || 'Certified Merchant',
                location: 'Verified Partner',
                rating: 4.9,
                reviews: 42,
                bid: amount,
                pickup: pickupTime,
                method: recoveryMethod.trim() || 'Certified material recovery',
                speciality: isMerchant ? 'Registered Merchant' : 'Verified Buyer',
                isDemo: false,
            });
            setBidAmount('');
            setBidSubmittedMsg(`Live bid of ₹${amount} submitted!`);
        } catch (err) {
            console.error('Place bid failed:', err);
            setBidError('Could not submit bid. Please try again.');
        }
        setActionLoading(false);
    };

    const handleSimulateDemoBid = async () => {
        if (!item || actionLoading) return;
        setActionLoading(true);
        try {
            const base = estimateBasePrice(item.aiAnalysis?.recoveryValue);
            const pick = DEMO_MERCHANTS[bids.length % DEMO_MERCHANTS.length];
            const amount = highestBid > 0 ? highestBid + Math.floor(Math.random() * 40) + 15 : base + Math.floor(Math.random() * 80);
            await placeBidOnItem(item.id, {
                ...pick,
                merchantId: `demo_${bids.length + 1}`,
                bid: amount,
                isDemo: true,
            });
        } catch (err) {
            console.error('Demo bid failed:', err);
        }
        setActionLoading(false);
    };

    const handleAccept = async (bid) => {
        if (!item || !currentUser || actionLoading) return;
        setActionLoading(true);
        try {
            await acceptBidOnItem(item.id, item.title, currentUser.uid, bid, 200);
            await fetchUserProfile(currentUser.uid);
            setShowConfirm(null);
        } catch (err) {
            console.error('Accept bid failed:', err);
        }
        setActionLoading(false);
    };

    if (loading) {
        return (
            <div className="page-container" style={{ textAlign: 'center', paddingTop: 80 }}>
                <Loader2 size={28} color="#10b981" style={{ animation: 'spin 1s linear infinite' }} />
                <p style={{ marginTop: 12, fontSize: '0.88rem', color: '#94a3b8' }}>Loading live Material Exchange...</p>
                <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
            </div>
        );
    }

    if (!item) {
        return (
            <div className="page-container" style={{ textAlign: 'center', paddingTop: 60 }}>
                <Package size={44} color="#64748b" style={{ margin: '0 auto 12px' }} />
                <h2 style={{ fontWeight: 800, fontSize: '1.25rem' }}>No Active Material Listings</h2>
                <p style={{ color: '#94a3b8', fontSize: '0.85rem', marginTop: 6, marginBottom: 20 }}>
                    Scan a recyclable or e-waste item first to open it for live merchant bidding.
                </p>
                <div style={{ display: 'flex', gap: 10 }}>
                    <button className="btn btn-secondary" style={{ flex: 1 }} onClick={() => navigate('/marketplace')}>
                        Browse Exchange
                    </button>
                    <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => navigate('/scan')}>
                        <Sparkles size={16} /> AI Scan
                    </button>
                </div>
            </div>
        );
    }

    // SOLD / ACCEPTED VIEW
    if (item.status === 'sold' && item.acceptedBid) {
        const accepted = item.acceptedBid;
        return (
            <div className="page-container">
                <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} style={{ textAlign: 'center' }}>
                    <motion.div
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        transition={{ type: 'spring', stiffness: 200, delay: 0.15 }}
                        style={s.successCircle}
                    >
                        <CheckCircle size={48} color="#10b981" />
                    </motion.div>
                    <h2 style={{ fontWeight: 800, fontSize: '1.5rem', marginTop: 20 }}>Bid Accepted!</h2>
                    <p style={{ color: '#94a3b8', marginTop: 8, fontSize: '0.9rem' }}>
                        {item.title} has been claimed by {accepted.merchant}
                    </p>

                    <div className="card" style={{ marginTop: 24, textAlign: 'left' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                            <div style={s.merchAvatar}>{accepted.merchant?.charAt(0) || 'M'}</div>
                            <div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                    <p style={{ fontWeight: 700 }}>{accepted.merchant}</p>
                                    <Shield size={14} color="#10b981" />
                                </div>
                                <p style={{ fontSize: '0.75rem', color: '#64748b' }}>{accepted.speciality || 'Certified Recycler'}</p>
                            </div>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            {[
                                { icon: Coins, label: 'Amount', value: `₹${accepted.bid}`, color: '#10b981' },
                                { icon: Truck, label: 'Pickup', value: accepted.pickup, color: '#3b82f6' },
                                { icon: Shield, label: 'Method', value: accepted.method, color: '#f59e0b' },
                            ].map((row, i) => (
                                <div key={i} style={s.confirmRow}>
                                    <row.icon size={16} color={row.color} />
                                    <span style={{ fontSize: '0.78rem', color: '#64748b', width: 60 }}>{row.label}</span>
                                    <span style={{ fontWeight: 600, fontSize: '0.85rem' }}>{row.value}</span>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="card card-sm" style={{ marginTop: 12, background: 'rgba(16,185,129,0.06)', border: '1px solid rgba(16,185,129,0.15)', display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ fontSize: '1.3rem' }}>🪙</span>
                        <div style={{ flex: 1, textAlign: 'left' }}>
                            <p style={{ fontWeight: 600, fontSize: '0.85rem' }}>₹{accepted.bid} + 200 GreenCoins</p>
                            <p style={{ fontSize: '0.72rem', color: '#64748b' }}>Recorded in seller Wallet & Activity</p>
                        </div>
                    </div>

                    <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
                        <button className="btn btn-secondary" style={{ flex: 1 }} onClick={() => navigate('/wallet')}>
                            <Coins size={16} /> Wallet
                        </button>
                        <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => navigate('/marketplace')}>
                            <ArrowRight size={16} /> Exchange
                        </button>
                    </div>
                </motion.div>
            </div>
        );
    }

    return (
        <div className="page-container">
            {/* Header */}
            <motion.div {...fadeUp(0)} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
                <div>
                    <h2 style={s.pageTitle}>Material Exchange</h2>
                    <p style={s.pageDesc}>
                        {isMerchant ? 'Merchant Portal — Submit a real-time bid' : 'Live bids from verified recyclers'}
                    </p>
                </div>
                <button
                    className="btn btn-sm btn-secondary"
                    onClick={() => navigate('/marketplace')}
                    style={{ fontSize: '0.72rem' }}
                >
                    All Listings
                </button>
            </motion.div>

            {/* Real Item Listing Card */}
            <motion.div {...fadeUp(0.08)} className="card" style={{ marginBottom: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <div style={s.listingEmoji}>
                        <span style={{ fontSize: '2rem' }}>{item.aiAnalysis?.icon || '📦'}</span>
                    </div>
                    <div style={{ flex: 1 }}>
                        <h3 style={{ fontWeight: 700, fontSize: '0.98rem' }}>{item.title}</h3>
                        <p style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 2 }}>
                            {formatMaterialsText(item.aiAnalysis?.materials)}
                        </p>
                        <p style={{ fontSize: '0.7rem', color: '#94a3b8', marginTop: 3 }}>
                            Posted by {isOwner ? 'You' : (item.sellerName || 'Green User')}
                            {item.aiAnalysis?.hazard && item.aiAnalysis.hazard !== 'None' ? ` · ⚠️ ${item.aiAnalysis.hazard}` : ''}
                        </p>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                            <span className="badge badge-blue">{item.category || 'general'}</span>
                            {item.aiAnalysis?.recoveryValue && (
                                <span className="badge badge-gold">AI Value: {item.aiAnalysis.recoveryValue}</span>
                            )}
                            <span className="badge badge-green">{item.status}</span>
                        </div>
                    </div>
                </div>
            </motion.div>

            {/* MERCHANT BIDDING FORM (for Merchant role or non-owner user) */}
            {canPlaceBid && (
                <motion.form
                    {...fadeUp(0.12)}
                    onSubmit={handlePlaceBid}
                    className="card"
                    style={{ marginBottom: 16, background: 'rgba(16,185,129,0.05)', border: '1px solid rgba(16,185,129,0.2)' }}
                >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                        <Gavel size={16} color="#10b981" />
                        <span style={{ fontWeight: 700, fontSize: '0.92rem' }}>Place Live Bid</span>
                        {isMerchant && <span className="badge badge-green" style={{ marginLeft: 'auto', fontSize: '0.62rem' }}>🏭 Merchant</span>}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div style={{ display: 'flex', gap: 8 }}>
                            <div style={s.inputWrap}>
                                <span style={{ color: '#10b981', fontWeight: 700 }}>₹</span>
                                <input
                                    type="number"
                                    min="1"
                                    placeholder={`Offer (e.g. ${highestBid ? highestBid + 25 : estimateBasePrice(item.aiAnalysis?.recoveryValue)})`}
                                    value={bidAmount}
                                    onChange={(e) => setBidAmount(e.target.value)}
                                    style={s.input}
                                />
                            </div>
                            <select
                                value={pickupTime}
                                onChange={(e) => setPickupTime(e.target.value)}
                                style={s.select}
                            >
                                <option value="2 hours">Pickup: 2h</option>
                                <option value="4 hours">Pickup: 4h</option>
                                <option value="Today 5 PM">Today 5 PM</option>
                                <option value="Next day">Next day</option>
                            </select>
                        </div>

                        <input
                            type="text"
                            placeholder="Recovery method (e.g. Certified PCB smelting)"
                            value={recoveryMethod}
                            onChange={(e) => setRecoveryMethod(e.target.value)}
                            style={s.textInput}
                        />

                        {bidError && <p style={{ fontSize: '0.75rem', color: '#f87171' }}>{bidError}</p>}
                        {bidSubmittedMsg && <p style={{ fontSize: '0.75rem', color: '#34d399' }}>✅ {bidSubmittedMsg}</p>}

                        <button
                            type="submit"
                            className="btn btn-primary"
                            disabled={actionLoading}
                            style={{ width: '100%' }}
                        >
                            <Send size={15} /> {actionLoading ? 'Submitting...' : 'Submit Live Bid'}
                        </button>
                    </div>
                </motion.form>
            )}

            {/* Live Bids Section */}
            <motion.div {...fadeUp(0.18)}>
                <div className="section-header">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="section-title">Live Bids</span>
                        <motion.div
                            animate={{ opacity: [1, 0.4, 1] }}
                            transition={{ repeat: Infinity, duration: 1.5 }}
                            style={s.liveDot}
                        />
                    </div>
                    <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>{bids.length} bid{bids.length === 1 ? '' : 's'}</span>
                </div>

                {bids.length === 0 ? (
                    <div className="card" style={{ textAlign: 'center', padding: 24 }}>
                        <p style={{ fontSize: '1.6rem', marginBottom: 6 }}>⏳</p>
                        <p style={{ fontWeight: 700, fontSize: '0.92rem' }}>Waiting for merchant bids...</p>
                        <p style={{ fontSize: '0.76rem', color: '#64748b', marginTop: 4, lineHeight: 1.45 }}>
                            {isOwner
                                ? 'Merchants logged into the Marketplace can bid on this item in real time.'
                                : 'Be the first verified merchant to submit an offer above!'}
                        </p>
                        {isOwner && (
                            <button
                                className="btn btn-sm btn-secondary"
                                style={{ marginTop: 14 }}
                                onClick={handleSimulateDemoBid}
                                disabled={actionLoading}
                            >
                                <Sparkles size={14} /> {actionLoading ? 'Posting...' : 'Simulate Demo Merchant Bid'}
                            </button>
                        )}
                    </div>
                ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <AnimatePresence>
                            {bids.map((bid, i) => (
                                <motion.div
                                    key={bid.id}
                                    className="card card-sm"
                                    initial={{ opacity: 0, x: -20, scale: 0.95 }}
                                    animate={{ opacity: 1, x: 0, scale: 1 }}
                                    transition={{ delay: i * 0.04 }}
                                    layout
                                    style={{ position: 'relative', overflow: 'visible' }}
                                >
                                    {bid.bid === highestBid && (
                                        <div style={s.highestTag}>
                                            <TrendingUp size={10} /> Highest
                                        </div>
                                    )}

                                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
                                        <div style={s.merchAvatar}>{bid.merchant?.charAt(0) || 'M'}</div>
                                        <div style={{ flex: 1 }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                                <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>{bid.merchant}</span>
                                                {bid.verified && <Shield size={13} color="#10b981" />}
                                                {bid.isDemo && (
                                                    <span style={{ fontSize: '0.6rem', padding: '1px 5px', borderRadius: 4, background: 'rgba(148,163,184,0.15)', color: '#94a3b8' }}>
                                                        Demo
                                                    </span>
                                                )}
                                            </div>
                                            <p style={{ fontSize: '0.7rem', color: '#64748b', marginTop: 2 }}>{bid.speciality}</p>
                                        </div>
                                        <div style={{ textAlign: 'right' }}>
                                            <p style={{ fontWeight: 800, fontSize: '1.2rem', color: bid.bid === highestBid ? '#10b981' : '#f1f5f9' }}>
                                                ₹{bid.bid}
                                            </p>
                                        </div>
                                    </div>

                                    <div style={{ display: 'flex', gap: 12, marginBottom: 10, paddingLeft: 52, flexWrap: 'wrap' }}>
                                        <span style={s.bidDetail}><Star size={11} color="#f59e0b" fill="#f59e0b" /> {bid.rating} ({bid.reviews})</span>
                                        <span style={s.bidDetail}><MapPin size={11} /> {bid.location}</span>
                                        <span style={s.bidDetail}><Truck size={11} /> {bid.pickup}</span>
                                    </div>

                                    <div style={{ paddingLeft: 52, display: 'flex', alignItems: 'center', gap: 6, marginBottom: isOwner ? 10 : 2 }}>
                                        <Shield size={11} color="#64748b" />
                                        <span style={{ fontSize: '0.72rem', color: '#64748b' }}>{bid.method}</span>
                                    </div>

                                    {isOwner && (
                                        showConfirm === bid.id ? (
                                            <motion.div
                                                initial={{ opacity: 0, height: 0 }}
                                                animate={{ opacity: 1, height: 'auto' }}
                                                style={{ padding: '12px', background: 'rgba(16,185,129,0.06)', borderRadius: 10, border: '1px solid rgba(16,185,129,0.15)', marginTop: 4 }}
                                            >
                                                <p style={{ fontSize: '0.82rem', fontWeight: 600, marginBottom: 8 }}>Accept ₹{bid.bid} from {bid.merchant}?</p>
                                                <p style={{ fontSize: '0.72rem', color: '#94a3b8', marginBottom: 12 }}>Pickup: {bid.pickup} · Method: {bid.method}</p>
                                                <div style={{ display: 'flex', gap: 8 }}>
                                                    <button className="btn btn-sm btn-secondary" style={{ flex: 1 }} onClick={() => setShowConfirm(null)} disabled={actionLoading}>
                                                        <X size={13} /> Cancel
                                                    </button>
                                                    <button className="btn btn-sm btn-primary" style={{ flex: 1 }} onClick={() => handleAccept(bid)} disabled={actionLoading}>
                                                        <CheckCircle size={13} /> {actionLoading ? 'Saving...' : 'Confirm'}
                                                    </button>
                                                </div>
                                            </motion.div>
                                        ) : (
                                            <button
                                                className="btn btn-sm"
                                                style={{
                                                    width: '100%',
                                                    background: bid.bid === highestBid ? 'linear-gradient(135deg, #10b981, #059669)' : 'rgba(255,255,255,0.05)',
                                                    color: bid.bid === highestBid ? '#fff' : '#94a3b8',
                                                    border: bid.bid === highestBid ? 'none' : '1px solid rgba(255,255,255,0.08)',
                                                }}
                                                onClick={() => setShowConfirm(bid.id)}
                                            >
                                                Accept Bid <ChevronRight size={14} />
                                            </button>
                                        )
                                    )}
                                </motion.div>
                            ))}
                        </AnimatePresence>

                        {isOwner && (
                            <button
                                className="btn btn-sm btn-secondary"
                                style={{ marginTop: 4 }}
                                onClick={handleSimulateDemoBid}
                                disabled={actionLoading}
                            >
                                <Sparkles size={13} /> + Add Demo Merchant Bid
                            </button>
                        )}
                    </div>
                )}
            </motion.div>

            {/* How It Works */}
            <motion.div {...fadeUp(0.25)} style={{ marginTop: 20 }}>
                <div className="section-header">
                    <span className="section-title">How It Works</span>
                </div>
                <div className="card card-sm" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {[
                        { step: '1', text: 'AI evaluates scanned item & publishes to Firebase', icon: Gavel, color: '#f59e0b' },
                        { step: '2', text: 'Verified merchants place live competing bids', icon: TrendingUp, color: '#3b82f6' },
                        { step: '3', text: 'Seller accepts best offer → doorstep pickup', icon: Truck, color: '#10b981' },
                        { step: '4', text: '₹ payout & +200 GreenCoins saved to Wallet', icon: Coins, color: '#fbbf24' },
                    ].map((row, i) => (
                        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <div style={{ ...s.stepCircle, background: `${row.color}18`, color: row.color }}>
                                {row.step}
                            </div>
                            <row.icon size={16} color={row.color} />
                            <span style={{ fontSize: '0.82rem', color: '#cbd5e1' }}>{row.text}</span>
                        </div>
                    ))}
                </div>
            </motion.div>
        </div>
    );
}

const s = {
    pageTitle: { fontSize: '1.4rem', fontWeight: 800 },
    pageDesc: { fontSize: '0.85rem', color: '#94a3b8', marginTop: 4 },
    listingEmoji: {
        width: 56, height: 56, borderRadius: 16,
        background: 'rgba(59,130,246,0.1)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        flexShrink: 0,
    },
    liveDot: {
        width: 8, height: 8, borderRadius: '50%', background: '#ef4444',
    },
    merchAvatar: {
        width: 40, height: 40, borderRadius: 12,
        background: 'linear-gradient(135deg, #10b981, #059669)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontWeight: 800, fontSize: '1rem', color: '#fff', flexShrink: 0,
    },
    highestTag: {
        position: 'absolute', top: -8, right: 12,
        padding: '3px 10px', borderRadius: 12,
        background: 'linear-gradient(135deg, #10b981, #059669)',
        color: '#fff', fontSize: '0.65rem', fontWeight: 700,
        display: 'flex', alignItems: 'center', gap: 3,
    },
    bidDetail: {
        display: 'flex', alignItems: 'center', gap: 3,
        fontSize: '0.72rem', color: '#94a3b8',
    },
    confirmRow: {
        display: 'flex', alignItems: 'center', gap: 10,
        padding: '8px 0', borderBottom: '1px solid rgba(255,255,255,0.04)',
    },
    successCircle: {
        width: 88, height: 88, borderRadius: '50%',
        background: 'rgba(16,185,129,0.1)', border: '2px solid rgba(16,185,129,0.3)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        margin: '20px auto 0',
    },
    stepCircle: {
        width: 28, height: 28, borderRadius: '50%',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: '0.75rem', fontWeight: 800,
    },
    inputWrap: {
        flex: 1, display: 'flex', alignItems: 'center', gap: 6,
        padding: '8px 12px', background: 'rgba(255,255,255,0.05)',
        borderRadius: 10, border: '1px solid rgba(255,255,255,0.1)',
    },
    input: {
        width: '100%', background: 'none', border: 'none', outline: 'none',
        color: '#f1f5f9', fontSize: '0.88rem', fontFamily: 'inherit',
    },
    select: {
        padding: '8px 10px', borderRadius: 10,
        background: '#111827', color: '#f1f5f9',
        border: '1px solid rgba(255,255,255,0.1)',
        fontSize: '0.8rem', fontFamily: 'inherit', outline: 'none',
    },
    textInput: {
        width: '100%', padding: '9px 12px', borderRadius: 10,
        background: 'rgba(255,255,255,0.05)',
        border: '1px solid rgba(255,255,255,0.1)',
        color: '#f1f5f9', fontSize: '0.82rem', fontFamily: 'inherit', outline: 'none',
    },
};
