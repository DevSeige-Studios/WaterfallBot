const Analytics = require("../schemas/analytics.js");
const workerPool = require('./workerPool.js');
const logger = require('../logger.js');
const engine = require('./connect4_engine.js');

const {
    ROWS,
    COLS,
    EMPTY,
    HUMAN,
    AI,
    createBoard,
    copyBoard,
    isValidMove,
    getValidMoves,
    dropPiece,
    undoPiece,
    checkWin,
    getWinningCoords,
    findImmediateWin,
    countThreats,
    getAIMove,
    analyzeMoveContext
} = engine;

let globalWaterfallWins = 0;
let globalHumanWins = 0;
let pendingWaterfallWins = 0;
let pendingHumanWins = 0;
const BATCH_SIZE = 5;
//
(async () => {
    try {
        const mongoose = require('mongoose');
        if (mongoose.connection.readyState !== 1) {
            await new Promise((resolve, reject) => {
                const timeout = setTimeout(() => reject(new Error('Connection timeout')), 15000);
                mongoose.connection.once('connected', () => { clearTimeout(timeout); resolve(); });
            });
        }
        const stats = await Analytics.findOne({ timestamp: new Date(0) }).maxTimeMS(5000);
        globalWaterfallWins = stats?.connect4WaterfallWins || 0;
        globalHumanWins = stats?.connect4HumanWins || 0;
    } catch (err) {
        console.error("[C4 AI] Error loading global stats:", err);
    }
})();

async function syncWithDB() {
    if (pendingWaterfallWins === 0 && pendingHumanWins === 0) return;

    const w = pendingWaterfallWins;
    const h = pendingHumanWins;
    pendingWaterfallWins = 0;
    pendingHumanWins = 0;

    try {
        const updated = await Analytics.findOneAndUpdate(
            { timestamp: new Date(0) },
            {
                $inc: {
                    connect4WaterfallWins: w,
                    connect4HumanWins: h
                }
            },
            { upsert: true, new: true }
        );
        if (updated) {
            globalWaterfallWins = updated.connect4WaterfallWins;
            globalHumanWins = updated.connect4HumanWins;
        }
    } catch (err) {
        pendingWaterfallWins += w;
        pendingHumanWins += h;
        console.error("[C4 AI] Error syncing with MongoDB:", err);
    }
}

function recordGameResult(winner) {
    if (winner === AI) {
        pendingWaterfallWins++;
    } else if (winner === HUMAN) {
        pendingHumanWins++;
    }

    if (pendingWaterfallWins + pendingHumanWins >= BATCH_SIZE) {
        syncWithDB();
    }
}

function getGlobalStats() {
    return {
        waterfallWins: globalWaterfallWins + pendingWaterfallWins,
        humanWins: globalHumanWins + pendingHumanWins
    };
}

async function getAIMoveAsync(board, difficulty = 'hard') {
    try {
        return await workerPool.execute('connect4', { type: 'ai', board, difficulty });
    } catch (err) {
        logger.warn(`[Connect4 AI] Worker failed, using main thread: ${err.message}`);
        return getAIMove(board, difficulty);
    }
}
//
module.exports = {
    getAIMove,
    getAIMoveAsync,
    checkWin,
    getWinningCoords,
    dropPiece,
    undoPiece,
    copyBoard,
    findImmediateWin,
    recordGameResult,
    getGlobalStats,
    EMPTY,
    HUMAN,
    AI,
    ROWS,
    COLS,
    isValidMove,
    createBoard,
    getValidMoves,
    countThreats,
    analyzeMoveContext
};

// contributors: @relentiousdragon
