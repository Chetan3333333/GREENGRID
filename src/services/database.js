/**
 * database.js — The "toolbox" for all database operations
 * 
 * Think of this file as a waiter in a restaurant:
 * - Pages (customers) tell the waiter what they want
 * - The waiter (this file) goes to the kitchen (Firebase database)
 * - Gets the data and brings it back
 * 
 * Every page uses functions from this file instead of
 * talking to Firebase directly.
 */

import { ref, push, set, get, update, query, orderByChild, equalTo, onValue, off } from 'firebase/database';
import { database } from '../firebase';

// ============================================
// 📦 ITEMS — Save & retrieve scanned items
// ============================================

/**
 * Save a scanned item to the database
 * Called after AI finishes analyzing an image
 */
export async function saveItem(userId, itemData) {
    const itemsRef = ref(database, 'items');
    const newItemRef = push(itemsRef);
    const item = {
        userId,
        sellerName: itemData.sellerName || 'Green User',
        title: itemData.title || 'Unknown Item',
        category: itemData.category || 'general',
        aiAnalysis: {
            condition: itemData.condition || '',
            hazard: itemData.hazard || 'None',
            recoveryValue: itemData.recoveryValue || null,
            conditionPct: itemData.conditionPct || 0,
            materials: itemData.materials || null,
            detail: itemData.detail || '',
            route: itemData.route || 'bidding',
            routeLabel: itemData.routeLabel || '',
            icon: itemData.icon || '📦',
            coins: itemData.coins || '+0',
            color: itemData.color || '#10b981',
        },
        status: 'scanned', // scanned → listed → bidding → sold → completed
        createdAt: new Date().toISOString(),
    };
    await set(newItemRef, item);

    // Award coins for scanning
    const coinsEarned = parseInt(itemData.coins?.replace('+', '') || '0');
    if (coinsEarned > 0) {
        await addTransaction(userId, {
            type: 'earn',
            coins: coinsEarned,
            reason: `Scanned: ${item.title}`,
            emoji: itemData.icon || '📦',
        });
        await updateUserStats(userId, { greenCoins: coinsEarned, itemsRecycled: 1 });
    }

    return { id: newItemRef.key, ...item };
}

/**
 * Get all items for a specific user
 */
export async function getUserItems(userId) {
    const itemsRef = ref(database, 'items');
    const snapshot = await get(itemsRef);
    if (!snapshot.exists()) return [];

    const items = [];
    snapshot.forEach((child) => {
        const item = child.val();
        if (item.userId === userId) {
            items.push({ id: child.key, ...item });
        }
    });
    return items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

/**
 * Get all listed items (for marketplace — items from ALL users)
 */
export async function getListedItems() {
    const itemsRef = ref(database, 'items');
    const snapshot = await get(itemsRef);
    if (!snapshot.exists()) return [];

    const items = [];
    snapshot.forEach((child) => {
        const item = child.val();
        items.push({ id: child.key, ...item });
    });
    return items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

/**
 * Update item status (e.g., scanned → listed → sold)
 */
export async function updateItemStatus(itemId, newStatus) {
    const itemRef = ref(database, `items/${itemId}`);
    await update(itemRef, { status: newStatus, updatedAt: new Date().toISOString() });
}

/**
 * Get a single item by ID
 */
export async function getItemById(itemId) {
    if (!itemId) return null;
    const itemRef = ref(database, `items/${itemId}`);
    const snapshot = await get(itemRef);
    if (!snapshot.exists()) return null;
    return { id: itemId, ...snapshot.val() };
}

/**
 * Listen to a single item (and its bids) in real time
 */
export function listenToItem(itemId, callback) {
    if (!itemId) return () => {};
    const itemRef = ref(database, `items/${itemId}`);
    onValue(itemRef, (snapshot) => {
        if (!snapshot.exists()) {
            callback(null);
            return;
        }
        const val = snapshot.val();
        const bidsMap = val.bids || {};
        const bidsList = Object.entries(bidsMap)
            .map(([id, b]) => ({ id, ...b }))
            .sort((a, b) => (b.bid || 0) - (a.bid || 0));
        callback({ id: itemId, ...val, bidsList });
    });
    return () => off(itemRef);
}

/**
 * Place a real merchant (or demo) bid on an item in Firebase
 */
export async function placeBidOnItem(itemId, bidData) {
    const bidsRef = ref(database, `items/${itemId}/bids`);
    const newBidRef = push(bidsRef);
    const bid = {
        merchantId: bidData.merchantId || 'demo',
        merchant: bidData.merchant || 'Certified Recycler',
        location: bidData.location || 'India',
        rating: bidData.rating || 4.8,
        reviews: bidData.reviews || 120,
        verified: true,
        bid: Number(bidData.bid) || 0,
        pickup: bidData.pickup || '2 hours',
        method: bidData.method || 'Certified material recovery',
        speciality: bidData.speciality || 'Verified Recycler',
        isDemo: Boolean(bidData.isDemo),
        createdAt: new Date().toISOString(),
    };
    await set(newBidRef, bid);
    await update(ref(database, `items/${itemId}`), {
        status: 'bidding',
        updatedAt: new Date().toISOString(),
    });
    return { id: newBidRef.key, ...bid };
}

/**
 * Accept a bid on an item: mark sold and credit seller wallet
 */
export async function acceptBidOnItem(itemId, itemTitle, sellerId, bid, bonusCoins = 200) {
    await update(ref(database, `items/${itemId}`), {
        status: 'sold',
        acceptedBid: bid,
        soldAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
    });

    if (sellerId) {
        await addTransaction(sellerId, {
            type: 'earn',
            coins: bonusCoins,
            reason: `Bid accepted: ${itemTitle} → ${bid.merchant} (₹${bid.bid})`,
            emoji: '⚡',
        });
        await updateUserStats(sellerId, {
            greenCoins: bonusCoins,
            co2Reduced: 2,
        });
    }
}

// ============================================
// 💰 TRANSACTIONS — Track all money/coin movements
// ============================================

/**
 * Add a new transaction record
 */
export async function addTransaction(userId, txData) {
    const txRef = ref(database, 'transactions');
    const newTxRef = push(txRef);
    const transaction = {
        userId,
        type: txData.type || 'earn', // earn, spend, exchange
        coins: txData.coins || 0,
        amount: txData.amount || null, // ₹ amount if applicable
        reason: txData.reason || '',
        emoji: txData.emoji || '🪙',
        createdAt: new Date().toISOString(),
    };
    await set(newTxRef, transaction);
    return { id: newTxRef.key, ...transaction };
}

/**
 * Get all transactions for a specific user
 */
export async function getUserTransactions(userId) {
    const txRef = ref(database, 'transactions');
    const snapshot = await get(txRef);
    if (!snapshot.exists()) return [];

    const transactions = [];
    snapshot.forEach((child) => {
        const tx = child.val();
        if (tx.userId === userId) {
            transactions.push({ id: child.key, ...tx });
        }
    });
    return transactions.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

// ============================================
// 👤 USER STATS — Update user profile data
// ============================================

/**
 * Update user stats incrementally
 * e.g., updateUserStats(userId, { greenCoins: 50, itemsRecycled: 1 })
 * This ADDS to existing values, doesn't replace them
 */
export async function updateUserStats(userId, increments) {
    const userRef = ref(database, `users/${userId}`);
    const snapshot = await get(userRef);

    // If user profile doesn't exist, create a minimal one first
    const current = snapshot.exists() ? snapshot.val() : { greenCoins: 0, itemsRecycled: 0, co2Reduced: 0, donations: 0, greenScore: 0 };

    const updates = {};

    if (increments.greenCoins) {
        updates.greenCoins = (current.greenCoins || 0) + increments.greenCoins;
    }
    if (increments.itemsRecycled) {
        updates.itemsRecycled = (current.itemsRecycled || 0) + increments.itemsRecycled;
    }
    if (increments.co2Reduced) {
        updates.co2Reduced = (current.co2Reduced || 0) + increments.co2Reduced;
    }
    if (increments.donations) {
        updates.donations = (current.donations || 0) + increments.donations;
    }
    if (increments.greenScore !== undefined) {
        updates.greenScore = increments.greenScore;
    }

    await update(userRef, updates);
}

/**
 * Redeem / spend GreenCoins in Eco Shop or Wallet
 */
export async function spendGreenCoins(userId, itemName, cost, emoji = '🛍️') {
    const userRef = ref(database, `users/${userId}`);
    const snapshot = await get(userRef);
    const current = snapshot.exists() ? snapshot.val() : { greenCoins: 0 };
    const currentCoins = current.greenCoins || 0;
    if (currentCoins < cost) {
        throw new Error(`Not enough GreenCoins (need ${cost}, have ${currentCoins}).`);
    }
    const remainingCoins = currentCoins - cost;
    await update(userRef, { greenCoins: remainingCoins });
    await addTransaction(userId, {
        type: 'spend',
        coins: cost,
        reason: `Redeemed: ${itemName}`,
        emoji,
    });
    return { remainingCoins };
}

/**
 * Get user profile data
 */
export async function getUserProfile(userId) {
    const userRef = ref(database, `users/${userId}`);
    const snapshot = await get(userRef);
    if (snapshot.exists()) {
        return { id: userId, ...snapshot.val() };
    }
    return null;
}

/**
 * Calculate green score from user activity
 * Score = items recycled * 5 + donations * 10 + coins / 100
 * Max 900
 */
export function calculateGreenScore(userProfile) {
    if (!userProfile) return 0;
    const items = userProfile.itemsRecycled || 0;
    const donations = userProfile.donations || 0;
    const coins = userProfile.greenCoins || 0;
    const rawScore = (items * 15) + (donations * 25) + (coins / 10);
    return Math.min(900, Math.round(rawScore));
}

// ============================================
// 🍎 DONATIONS — Save food donation records
// ============================================

/**
 * Save a food donation record
 */
export async function saveDonation(userId, donationData) {
    const donation = {
        userId,
        foodType: donationData.foodType || '',
        quantity: donationData.quantity || '',
        expiry: donationData.expiry || '',
        photoURL: donationData.photoURL || null,
        notes: donationData.notes || [],
        ngoName: donationData.ngoName || '',
        pickupMode: donationData.pickupMode || 'pickup',
        address: donationData.address || '',
        timeSlot: donationData.timeSlot || '',
        status: 'submitted',
        createdAt: new Date().toISOString(),
    };
    try {
        const donRef = ref(database, 'donations');
        const newRef = push(donRef);
        await set(newRef, donation);
        return { id: newRef.key, ...donation };
    } catch (err) {
        if (!isPermissionDenied(err)) throw err;
        const key = `greengrid_donations_${userId}`;
        const list = readLocalList(key);
        const created = { id: `local_${Date.now()}`, ...donation };
        list.push(created);
        writeLocalList(key, list);
        return created;
    }
}

/**
 * Get all donations for a specific user
 */
export async function getUserDonations(userId) {
    try {
        const donRef = ref(database, 'donations');
        const snapshot = await get(donRef);
        if (!snapshot.exists()) return [];
        const donations = [];
        snapshot.forEach((child) => {
            const don = child.val();
            if (don.userId === userId) {
                donations.push({ id: child.key, ...don });
            }
        });
        return donations.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    } catch (err) {
        if (!isPermissionDenied(err)) throw err;
        return readLocalList(`greengrid_donations_${userId}`)
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }
}

/**
 * Update donation status
 */
export async function updateDonationStatus(donationId, newStatus) {
    try {
        const donRef = ref(database, `donations/${donationId}`);
        await update(donRef, { status: newStatus, updatedAt: new Date().toISOString() });
    } catch (err) {
        if (!isPermissionDenied(err)) throw err;
    }
}

// ============================================
// 🧊 FRIDGE TRACKER — Zero Waste Chef
// ============================================

function isPermissionDenied(err) {
    const msg = String(err?.message || err?.code || '').toLowerCase();
    return msg.includes('permission_denied') || msg.includes('permission denied');
}

function readLocalList(key) {
    try {
        return JSON.parse(localStorage.getItem(key) || '[]');
    } catch {
        return [];
    }
}

function writeLocalList(key, items) {
    try {
        localStorage.setItem(key, JSON.stringify(items));
    } catch {
        // Ignore quota errors
    }
}

function notifyFridgeLocal(userId) {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('greengrid:fridge-updated', { detail: { userId } }));
    }
}

export async function saveFridgeItem(userId, itemData) {
    const item = {
        ...itemData,
        addedAt: new Date().toISOString(),
        status: 'active',
    };
    try {
        const fridgeRef = ref(database, `fridge/${userId}`);
        const newRef = push(fridgeRef);
        await set(newRef, item);
        return { id: newRef.key, ...item };
    } catch (err) {
        if (!isPermissionDenied(err)) throw err;
        const key = `greengrid_fridge_${userId}`;
        const list = readLocalList(key);
        const created = { id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, ...item };
        list.push(created);
        writeLocalList(key, list);
        notifyFridgeLocal(userId);
        return created;
    }
}

export async function getFridgeItems(userId) {
    try {
        const fridgeRef = ref(database, `fridge/${userId}`);
        const snapshot = await get(fridgeRef);
        if (!snapshot.exists()) return [];
        const items = [];
        snapshot.forEach((child) => {
            items.push({ id: child.key, ...child.val() });
        });
        return items.sort((a, b) => new Date(a.expiryDate) - new Date(b.expiryDate));
    } catch (err) {
        if (!isPermissionDenied(err)) throw err;
        return readLocalList(`greengrid_fridge_${userId}`)
            .sort((a, b) => new Date(a.expiryDate) - new Date(b.expiryDate));
    }
}

export async function deleteFridgeItem(userId, itemId) {
    try {
        const itemRef = ref(database, `fridge/${userId}/${itemId}`);
        await set(itemRef, null);
    } catch (err) {
        if (!isPermissionDenied(err)) throw err;
        const key = `greengrid_fridge_${userId}`;
        const filtered = readLocalList(key).filter((i) => i.id !== itemId);
        writeLocalList(key, filtered);
        notifyFridgeLocal(userId);
    }
}

export async function updateFridgeItem(userId, itemId, updates) {
    try {
        const itemRef = ref(database, `fridge/${userId}/${itemId}`);
        await update(itemRef, updates);
    } catch (err) {
        if (!isPermissionDenied(err)) throw err;
        const key = `greengrid_fridge_${userId}`;
        const next = readLocalList(key).map((i) => (i.id === itemId ? { ...i, ...updates } : i));
        writeLocalList(key, next);
        notifyFridgeLocal(userId);
    }
}

export function listenToFridgeItems(userId, callback, onError) {
    if (!userId) return () => {};
    const fridgeRef = ref(database, `fridge/${userId}`);
    const emitLocal = () => {
        const local = readLocalList(`greengrid_fridge_${userId}`)
            .sort((a, b) => new Date(a.expiryDate) - new Date(b.expiryDate));
        callback(local);
    };
    const onLocalEvent = (ev) => {
        if (!ev?.detail?.userId || ev.detail.userId === userId) {
            emitLocal();
        }
    };
    if (typeof window !== 'undefined') {
        window.addEventListener('greengrid:fridge-updated', onLocalEvent);
    }

    onValue(
        fridgeRef,
        (snapshot) => {
            const items = [];
            if (snapshot.exists()) {
                snapshot.forEach((child) => {
                    items.push({ id: child.key, ...child.val() });
                });
            }
            callback(items.sort((a, b) => new Date(a.expiryDate) - new Date(b.expiryDate)));
        },
        (err) => {
            if (isPermissionDenied(err)) {
                emitLocal();
                return;
            }
            if (onError) onError(err);
        }
    );
    return () => {
        off(fridgeRef);
        if (typeof window !== 'undefined') {
            window.removeEventListener('greengrid:fridge-updated', onLocalEvent);
        }
    };
}

// ============================================
// 📊 WASTE STATS — Track food saved/wasted
// ============================================

export async function saveWasteLog(userId, logData) {
    const log = {
        ...logData,
        createdAt: new Date().toISOString(),
    };
    try {
        const wasteRef = ref(database, `wasteStats/${userId}`);
        const newRef = push(wasteRef);
        await set(newRef, log);
        return { id: newRef.key, ...log };
    } catch (err) {
        if (!isPermissionDenied(err)) throw err;
        const key = `greengrid_waste_${userId}`;
        const list = readLocalList(key);
        const created = { id: `local_${Date.now()}`, ...log };
        list.push(created);
        writeLocalList(key, list);
        return created;
    }
}

export async function getWasteStats(userId) {
    try {
        const wasteRef = ref(database, `wasteStats/${userId}`);
        const snapshot = await get(wasteRef);
        if (!snapshot.exists()) return [];
        const logs = [];
        snapshot.forEach((child) => {
            logs.push({ id: child.key, ...child.val() });
        });
        return logs.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    } catch (err) {
        if (!isPermissionDenied(err)) throw err;
        return readLocalList(`greengrid_waste_${userId}`)
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }
}

// ============================================
// 🔄 REAL-TIME LISTENERS — For live updates
// ============================================

/**
 * Listen for changes to user profile (real-time)
 * Returns an unsubscribe function
 */
export function listenToUserProfile(userId, callback) {
    const userRef = ref(database, `users/${userId}`);
    onValue(userRef, (snapshot) => {
        if (snapshot.exists()) {
            callback({ id: userId, ...snapshot.val() });
        }
    });
    return () => off(userRef);
}

/**
 * Listen for new items (real-time, for marketplace)
 * Returns an unsubscribe function
 */
export function listenToItems(callback) {
    const itemsRef = ref(database, 'items');
    onValue(itemsRef, (snapshot) => {
        const items = [];
        if (snapshot.exists()) {
            snapshot.forEach((child) => {
                items.push({ id: child.key, ...child.val() });
            });
        }
        callback(items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
    });
    return () => off(itemsRef);
}

// ============================================
// 🌱 COMPOST — Save & manage compost entries
// ============================================

/**
 * Save a new compost entry
 */
export async function saveCompostEntry(userId, data) {
    const entry = {
        ...data,
        status: data.status || 'active',
        createdAt: new Date().toISOString(),
    };
    try {
        const compostRef = ref(database, `compost/${userId}`);
        const newRef = push(compostRef);
        await set(newRef, entry);
        return newRef.key;
    } catch (err) {
        if (!isPermissionDenied(err)) throw err;
        const key = `greengrid_compost_${userId}`;
        const list = readLocalList(key);
        const id = `local_${Date.now()}`;
        list.push({ id, ...entry });
        writeLocalList(key, list);
        return id;
    }
}

/**
 * Get all compost entries for a user
 */
export async function getCompostEntries(userId) {
    try {
        const compostRef = ref(database, `compost/${userId}`);
        const snapshot = await get(compostRef);
        const entries = [];
        if (snapshot.exists()) {
            snapshot.forEach((child) => {
                entries.push({ id: child.key, ...child.val() });
            });
        }
        return entries.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    } catch (err) {
        if (!isPermissionDenied(err)) throw err;
        return readLocalList(`greengrid_compost_${userId}`)
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }
}

/**
 * Update compost entry status (e.g., from 'processing' to 'ready')
 */
export async function updateCompostStatus(userId, entryId, status) {
    try {
        const entryRef = ref(database, `compost/${userId}/${entryId}`);
        await update(entryRef, { status, updatedAt: new Date().toISOString() });
    } catch (err) {
        if (!isPermissionDenied(err)) throw err;
        const key = `greengrid_compost_${userId}`;
        const next = readLocalList(key).map((e) => (e.id === entryId ? { ...e, status, updatedAt: new Date().toISOString() } : e));
        writeLocalList(key, next);
    }
}

