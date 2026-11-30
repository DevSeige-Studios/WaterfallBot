const ROWS = 6;
const COLS = 7;
const EMPTY = 0;
const HUMAN = 1;
const AI = 2;

const COLUMN_ORDER = [3, 2, 4, 1, 5, 0, 6];

const POSITION_WEIGHTS = [
    [3, 4, 5, 7, 5, 4, 3],
    [4, 6, 8, 10, 8, 6, 4],
    [5, 8, 11, 14, 11, 8, 5],
    [5, 8, 11, 14, 11, 8, 5],
    [4, 6, 8, 10, 8, 6, 4],
    [3, 4, 5, 7, 5, 4, 3]
];
//
function createBoard() {
    return Array.from({ length: ROWS }, () => Array(COLS).fill(EMPTY));
}

function copyBoard(board) {
    return board.map(row => [...row]);
}

function isValidMove(board, col) {
    return board[0][col] === EMPTY;
}

function getValidMoves(board) {
    return COLUMN_ORDER.filter(col => isValidMove(board, col));
}

function dropPiece(board, col, piece) {
    for (let r = ROWS - 1; r >= 0; r--) {
        if (board[r][col] === EMPTY) {
            board[r][col] = piece;
            return r;
        }
    }
    return -1;
}

function undoPiece(board, col, row) {
    board[row][col] = EMPTY;
}

function checkWin(board, piece) {
    for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS - 3; c++) {
            if (board[r][c] === piece && board[r][c + 1] === piece && board[r][c + 2] === piece && board[r][c + 3] === piece) return true;
        }
    }
    for (let r = 0; r < ROWS - 3; r++) {
        for (let c = 0; c < COLS; c++) {
            if (board[r][c] === piece && board[r + 1][c] === piece && board[r + 2][c] === piece && board[r + 3][c] === piece) return true;
        }
    }
    for (let r = 3; r < ROWS; r++) {
        for (let c = 0; c < COLS - 3; c++) {
            if (board[r][c] === piece && board[r - 1][c + 1] === piece && board[r - 2][c + 2] === piece && board[r - 3][c + 3] === piece) return true;
        }
    }
    for (let r = 0; r < ROWS - 3; r++) {
        for (let c = 0; c < COLS - 3; c++) {
            if (board[r][c] === piece && board[r + 1][c + 1] === piece && board[r + 2][c + 2] === piece && board[r + 3][c + 3] === piece) return true;
        }
    }
    return false;
}

function getWinningCoords(board, piece) {
    for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS - 3; c++) {
            if (board[r][c] === piece && board[r][c + 1] === piece && board[r][c + 2] === piece && board[r][c + 3] === piece) {
                return [{ r, c }, { r, c: c + 1 }, { r, c: c + 2 }, { r, c: c + 3 }];
            }
        }
    }
    for (let r = 0; r < ROWS - 3; r++) {
        for (let c = 0; c < COLS; c++) {
            if (board[r][c] === piece && board[r + 1][c] === piece && board[r + 2][c] === piece && board[r + 3][c] === piece) {
                return [{ r, c }, { r: r + 1, c }, { r: r + 2, c }, { r: r + 3, c }];
            }
        }
    }
    for (let r = 0; r < ROWS - 3; r++) {
        for (let c = 0; c < COLS - 3; c++) {
            if (board[r][c] === piece && board[r + 1][c + 1] === piece && board[r + 2][c + 2] === piece && board[r + 3][c + 3] === piece) {
                return [{ r, c }, { r: r + 1, c: c + 1 }, { r: r + 2, c: c + 2 }, { r: r + 3, c: c + 3 }];
            }
        }
    }
    for (let r = 3; r < ROWS; r++) {
        for (let c = 0; c < COLS - 3; c++) {
            if (board[r][c] === piece && board[r - 1][c + 1] === piece && board[r - 2][c + 2] === piece && board[r - 3][c + 3] === piece) {
                return [{ r, c }, { r: r - 1, c: c + 1 }, { r: r - 2, c: c + 2 }, { r: r - 3, c: c + 3 }];
            }
        }
    }
    return [];
}

function evaluateWindowCoords(board, coords, piece, aiThreatSquares, humanThreatSquares) {
    let score = 0;
    const oppPiece = piece === AI ? HUMAN : AI;
    let pieceCount = 0;
    let emptyCount = 0;
    let oppCount = 0;
    let emptyCoord = null;

    for (let i = 0; i < 4; i++) {
        const [r, c] = coords[i];
        const val = board[r][c];
        if (val === piece) pieceCount++;
        else if (val === EMPTY) {
            emptyCount++;
            emptyCoord = coords[i];
        } else if (val === oppPiece) oppCount++;
    }

    if (pieceCount === 4) {
        score += 100000;
    } else if (pieceCount === 3 && emptyCount === 1) {
        const [er, ec] = emptyCoord;
        const isPlayableNow = er === ROWS - 1 || board[er + 1][ec] !== EMPTY;
        // (r=5) 1st-from-bottom (odd) r=4 even.
        const fromBottom = ROWS - er; // 1..6
        const parityBonus = (fromBottom % 2 === 1) ? 35 : 0;
        score += (isPlayableNow ? 220 : 110) + parityBonus;
        aiThreatSquares.add(`${er},${ec}`);
    } else if (pieceCount === 2 && emptyCount === 2) {
        score += 14;
    }

    if (oppCount === 3 && emptyCount === 1) {
        const [er, ec] = emptyCoord;
        const isPlayableNow = er === ROWS - 1 || board[er + 1][ec] !== EMPTY;
        const fromBottom = ROWS - er;
        const parityPenalty = (fromBottom % 2 === 0) ? 40 : 0;
        score -= (isPlayableNow ? 260 : 130) + parityPenalty;
        humanThreatSquares.add(`${er},${ec}`);
    } else if (oppCount === 2 && emptyCount === 2) {
        score -= 18;
    }

    return score;
}

function scorePosition(board, piece) {
    let score = 0;
    const oppPiece = piece === AI ? HUMAN : AI;

    for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
            if (board[r][c] === piece) score += POSITION_WEIGHTS[r][c];
            else if (board[r][c] === oppPiece) score -= POSITION_WEIGHTS[r][c];
        }
    }

    const aiThreats = new Set();
    const humanThreats = new Set();

    for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS - 3; c++) {
            score += evaluateWindowCoords(board, [[r, c], [r, c + 1], [r, c + 2], [r, c + 3]], piece, aiThreats, humanThreats);
        }
    }
    for (let c = 0; c < COLS; c++) {
        for (let r = 0; r < ROWS - 3; r++) {
            score += evaluateWindowCoords(board, [[r, c], [r + 1, c], [r + 2, c], [r + 3, c]], piece, aiThreats, humanThreats);
        }
    }
    for (let r = 0; r < ROWS - 3; r++) {
        for (let c = 0; c < COLS - 3; c++) {
            score += evaluateWindowCoords(board, [[r, c], [r + 1, c + 1], [r + 2, c + 2], [r + 3, c + 3]], piece, aiThreats, humanThreats);
        }
    }
    for (let r = 0; r < ROWS - 3; r++) {
        for (let c = 0; c < COLS - 3; c++) {
            score += evaluateWindowCoords(board, [[r + 3, c], [r + 2, c + 1], [r + 1, c + 2], [r, c + 3]], piece, aiThreats, humanThreats);
        }
    }
//
    for (const key of aiThreats) {
        const [r, c] = key.split(',').map(Number);
        if (r > 0 && aiThreats.has(`${r - 1},${c}`)) score += 450;
    }
    for (const key of humanThreats) {
        const [r, c] = key.split(',').map(Number);
        if (r > 0 && humanThreats.has(`${r - 1},${c}`)) score -= 500;
    }

    if (aiThreats.size >= 2) score += aiThreats.size * 70;
    if (humanThreats.size >= 2) score -= humanThreats.size * 85;

    return score;
}

function findImmediateWin(board, piece) {
    const validMoves = getValidMoves(board);
    for (const col of validMoves) {
        const row = dropPiece(board, col, piece);
        const win = checkWin(board, piece);
        undoPiece(board, col, row);
        if (win) return col;
    }
    return -1;
}

function countThreats(board, piece) {
    let threats = 0;
    for (const col of getValidMoves(board)) {
        const row = dropPiece(board, col, piece);
        if (checkWin(board, piece)) threats++;
        undoPiece(board, col, row);
    }
    return threats;
}

function getBoardKey(board) {
    let key = '';
    for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
            key += board[r][c];
        }
    }
    return key;
}

function minimax(board, depth, alpha, beta, maximizingPlayer, memo, deadline = Infinity) {
    if (Date.now() > deadline) {
        return [null, scorePosition(board, AI), true];
    }

    const aiWon = checkWin(board, AI);
    const humanWon = checkWin(board, HUMAN);
    const validMoves = getValidMoves(board);

    if (aiWon) return [null, 10000000 + depth, false];
    if (humanWon) return [null, -10000000 - depth, false];
    if (validMoves.length === 0) return [null, 0, false];
    if (depth === 0) return [null, scorePosition(board, AI), false];

    const boardKey = `${getBoardKey(board)}_${maximizingPlayer ? 1 : 0}`;
    const alphaStart = alpha;
    const betaStart = beta;
    const cached = memo?.get(boardKey);
    let orderedMoves = validMoves;

    if (cached) {
        if (cached.depth >= depth) {
            if (cached.flag === 'exact') return [cached.column, cached.score, false];
            if (cached.flag === 'lower') alpha = Math.max(alpha, cached.score);
            if (cached.flag === 'upper') beta = Math.min(beta, cached.score);
            if (alpha >= beta) return [cached.column, cached.score, false];
        }
        if (cached.column !== null && validMoves.includes(cached.column)) {
            orderedMoves = [cached.column, ...validMoves.filter(c => c !== cached.column)];
        }
    }

    let bestColumn = orderedMoves[0];

    if (maximizingPlayer) {
        let value = -Infinity;
        for (const col of orderedMoves) {
            const row = dropPiece(board, col, AI);
            const [, newScore, timedOut] = minimax(board, depth - 1, alpha, beta, false, memo, deadline);
            undoPiece(board, col, row);
            if (timedOut) return [bestColumn, value === -Infinity ? scorePosition(board, AI) : value, true];
            if (newScore > value) {
                value = newScore;
                bestColumn = col;
            }
            alpha = Math.max(alpha, value);
            if (alpha >= beta) break;
        }
        const flag = value <= alphaStart ? 'upper' : value >= betaStart ? 'lower' : 'exact';
        if (memo) memo.set(boardKey, { depth, column: bestColumn, score: value, flag });
        return [bestColumn, value, false];
    } else {
        let value = Infinity;
        for (const col of orderedMoves) {
            const row = dropPiece(board, col, HUMAN);
            const [, newScore, timedOut] = minimax(board, depth - 1, alpha, beta, true, memo, deadline);
            undoPiece(board, col, row);
            if (timedOut) return [bestColumn, value === Infinity ? scorePosition(board, AI) : value, true];
            if (newScore < value) {
                value = newScore;
                bestColumn = col;
            }
            beta = Math.min(beta, value);
            if (alpha >= beta) break;
        }
        const flag = value <= alphaStart ? 'upper' : value >= betaStart ? 'lower' : 'exact';
        if (memo) memo.set(boardKey, { depth, column: bestColumn, score: value, flag });
        return [bestColumn, value, false];
    }
}

function getAIMove(board, difficulty = 'hard') {
    const validMoves = getValidMoves(board);
    if (validMoves.length === 0) return 0;

    if (board.every(row => row.every(cell => cell === EMPTY))) {
        return 3;
    }

    const winningCol = findImmediateWin(board, AI);
    if (winningCol !== -1) return winningCol;

    const blockingCol = findImmediateWin(board, HUMAN);
    if (blockingCol !== -1) return blockingCol;

    const mode = (difficulty || 'hard').toLowerCase();

    if (mode === 'normal') {
        if (Math.random() < 0.15 && validMoves.length > 1) {
            const safeMoves = validMoves.filter(col => {
                const row = dropPiece(board, col, AI);
                let givesWin = false;
                if (row > 0) {
                    board[row - 1][col] = HUMAN;
                    if (checkWin(board, HUMAN)) givesWin = true;
                    board[row - 1][col] = EMPTY;
                }
                undoPiece(board, col, row);
                return !givesWin;
            });
            const candidates = safeMoves.length > 0 ? safeMoves : validMoves;
            return candidates[Math.floor(Math.random() * candidates.length)];
        }

        const memo = new Map();
        const [col] = minimax(board, 4, -Infinity, Infinity, true, memo);
        return col !== null ? col : validMoves[0];
    }

    if (mode === 'nightmare') {
        const emptyCount = board.reduce((acc, row) => acc + row.filter(c => c === EMPTY).length, 0);
        const maxDepth = emptyCount <= 18 ? 12 : (emptyCount <= 28 ? 10 : 9);
        const deadline = Date.now() + 1600;
        const memo = new Map();
//
        const safeCols = validMoves.filter(col => {
            const row = dropPiece(board, col, AI);
            const givesWin = countThreats(board, HUMAN) > 0;
            undoPiece(board, col, row);
            return !givesWin;
        });
        const candidateCols = safeCols.length > 0 ? safeCols : validMoves;
        if (candidateCols.length === 1) return candidateCols[0];

        let bestCol = candidateCols[0];
        for (let depth = 4; depth <= maxDepth; depth++) {
            let iterBestCol = candidateCols[0];
            let iterBestScore = -Infinity;
            let aborted = false;

            const ordered = [bestCol, ...candidateCols.filter(c => c !== bestCol)];
            for (const col of ordered) {
                const row = dropPiece(board, col, AI);
                const aiThreats = countThreats(board, AI);
                const [, mmScore, timedOut] = minimax(board, depth - 1, -Infinity, Infinity, false, memo, deadline);
                undoPiece(board, col, row);

                if (timedOut) {
                    aborted = true;
                    break;
                }
                const totalScore = mmScore + (aiThreats >= 2 ? 5000 : aiThreats * 600);
                if (totalScore > iterBestScore) {
                    iterBestScore = totalScore;
                    iterBestCol = col;
                }
            }

            if (!aborted) {
                bestCol = iterBestCol;
                if (iterBestScore >= 9000000) break; 
            } else {
                break;
            }
        }
        return bestCol;
    }

    // depth 6
    const memo = new Map();
    const scoredMoves = [];
    for (const col of validMoves) {
        const row = dropPiece(board, col, AI);
        const humanWinsNext = countThreats(board, HUMAN);
        const aiWinsNext = countThreats(board, AI);
        const score = minimax(board, 5, -Infinity, Infinity, false, memo)[1];
        undoPiece(board, col, row);
        scoredMoves.push({ col, score: score + aiWinsNext * 2500 - humanWinsNext * 100000 });
    }
    scoredMoves.sort((a, b) => b.score - a.score);
    return scoredMoves[0].col;
}

function analyzeMoveContext(board, aiCol, playerCol) {
    const totalPieces = board.flat().filter(c => c !== EMPTY).length;
    const aiThreats = countThreats(board, AI);
    const humanThreats = countThreats(board, HUMAN);

    let blocked = false;
    let aiRow = -1;
    for (let r = ROWS - 1; r >= 0; r--) {
        if (board[r][aiCol] === AI) { aiRow = r; break; }
    }
    if (aiRow >= 0) {
        const testBoard = board.map(r => [...r]);
        testBoard[aiRow][aiCol] = HUMAN;
        if (checkWin(testBoard, HUMAN)) blocked = true;
    }

    let playerBlocked = false;
    let playerRow = -1;
    for (let r = ROWS - 1; r >= 0; r--) {
        if (board[r][playerCol] === HUMAN) { playerRow = r; break; }
    }
    if (playerRow >= 0) {
        const testBoard = board.map(r => [...r]);
        testBoard[playerRow][playerCol] = AI;
        if (checkWin(testBoard, AI)) playerBlocked = true;
    }

    let createdThreat = false;
    if (aiRow >= 0) {
        const beforeMove = board.map(row => [...row]);
        beforeMove[aiRow][aiCol] = EMPTY;
        createdThreat = aiThreats > countThreats(beforeMove, AI);
    }

    const tookCenter = aiCol === 3;

    return { blocked, playerBlocked, createdThreat, tookCenter, aiThreats, humanThreats, aiCol, playerCol, totalPieces };
}
//
module.exports = {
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
};
