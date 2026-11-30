const Canvas = require('canvas');
const GIFEncoder = require('gifencoder');
const { EMPTY, HUMAN, AI, ROWS, COLS, checkWin, getWinningCoords, createBoard } = require('./connect4_engine.js');

const PLAYER_1 = HUMAN;
const PLAYER_2 = AI;

const CELL_SIZE = 72;
const PADDING = 8;
const COL_NUM_HEIGHT = 40;
const BOARD_INNER_WIDTH = COLS * CELL_SIZE + (COLS + 1) * PADDING;
const BOARD_INNER_HEIGHT = ROWS * CELL_SIZE + (ROWS + 1) * PADDING + COL_NUM_HEIGHT;
const SIGNATURE_WIDTH = 64;
const BOARD_WIDTH = BOARD_INNER_WIDTH + SIGNATURE_WIDTH;
const BOARD_HEIGHT = BOARD_INNER_HEIGHT;
const BOARD_OFFSET_X = 0;
const BOARD_OFFSET_Y = 0;
const BALL_RADIUS = (CELL_SIZE / 2) - 4;

const darkenedColorCache = new Map();
//
function darkenColor(hex, percent) {
    const key = `${hex}_${percent}`;
    if (darkenedColorCache.has(key)) return darkenedColorCache.get(key);
    if (!hex || typeof hex !== 'string' || !hex.startsWith('#')) return hex;
    let r = parseInt(hex.slice(1, 3), 16);
    let g = parseInt(hex.slice(3, 5), 16);
    let b = parseInt(hex.slice(5, 7), 16);
    r = Math.floor(r * (100 - percent) / 100);
    g = Math.floor(g * (100 - percent) / 100);
    b = Math.floor(b * (100 - percent) / 100);
    const result = `#${(1 << 24 | r << 16 | g << 8 | b).toString(16).slice(1)}`;
    darkenedColorCache.set(key, result);
    return result;
}

function drawSideSignature(ctx, gameId) {
    if (!gameId) return;

    const startX = BOARD_INNER_WIDTH;
    const width = SIGNATURE_WIDTH;
    const height = BOARD_HEIGHT;

    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(startX, 0, 2, height);

    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(startX + 2, 0, width - 2, height);

    let hash = 0;
    for (let i = 0; i < gameId.length; i++) {
        hash = ((hash << 5) - hash) + gameId.charCodeAt(i);
        hash |= 0;
    }

    const seededFunc = (s) => {
        let t = s += 0x6D2B79F5;
        t = Math.imul(t ^ t >>> 15, t | 1);
        t ^= t + Math.imul(t ^ t >>> 7, t | 61);
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };

    let rnd = hash;

    ctx.save();
    for (let i = 0; i < 20; i++) {
        const barY = seededFunc(rnd++) * height;
        const barH = 4 + seededFunc(rnd++) * 25;
        const barW = 2 + seededFunc(rnd++) * (width - 12);
        const opacity = 0.3 + seededFunc(rnd++) * 0.5;

        const palette = ['#ff9d00', '#00ffcc', '#ffffff', '#ff37ff', '#37ffff'];
        ctx.fillStyle = palette[Math.floor(seededFunc(rnd++) * palette.length)];
        ctx.globalAlpha = opacity;

        ctx.fillRect(startX + 6 + (width - 12 - barW) / 2, barY, barW, barH);

        if (seededFunc(rnd++) > 0.7) {
            ctx.fillStyle = 'rgba(255,255,255,0.5)';
            ctx.fillRect(startX + 4, barY, width - 8, 1);
        }
    }
    ctx.restore();
}

function drawNightmareCracks(ctx, board, gameId) {
    const totalPieces = board.flat().filter(c => c !== EMPTY).length;
    if (totalPieces < 8) return;

    const isLate = totalPieces >= 24;
    const crackCount = isLate ? 22 : 9;

    let hash = 0;
    const str = (gameId || 'nightmare_c4') + '_cracks';
    for (let i = 0; i < str.length; i++) {
        hash = ((hash << 5) - hash) + str.charCodeAt(i);
        hash |= 0;
    }
    const pseudoRnd = (s) => {
        let t = s += 0x6D2B79F5;
        t = Math.imul(t ^ t >>> 15, t | 1);
        t ^= t + Math.imul(t ^ t >>> 7, t | 61);
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };

    let rndSeed = hash;

    ctx.save();
    for (let i = 0; i < crackCount; i++) {
        const startX = BOARD_OFFSET_X + pseudoRnd(rndSeed++) * BOARD_INNER_WIDTH;
        const startY = BOARD_OFFSET_Y + COL_NUM_HEIGHT + pseudoRnd(rndSeed++) * (BOARD_INNER_HEIGHT - COL_NUM_HEIGHT);
        const segments = 4 + Math.floor(pseudoRnd(rndSeed++) * (isLate ? 6 : 4));
        const length = (isLate ? 40 : 22) + pseudoRnd(rndSeed++) * (isLate ? 60 : 35);
        let angle = pseudoRnd(rndSeed++) * Math.PI * 2;

        let currX = startX;
        let currY = startY;

        const pts = [{ x: currX, y: currY }];
        for (let s = 0; s < segments; s++) {
            angle += (pseudoRnd(rndSeed++) - 0.5) * 1.5;
            const segLen = length / segments;
            currX += Math.cos(angle) * segLen;
            currY += Math.sin(angle) * segLen;
            pts.push({ x: currX, y: currY });
        }

        ctx.strokeStyle = 'rgba(12, 0, 20, 0.9)';
        ctx.lineWidth = isLate ? 3.5 : 2.0;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let p = 1; p < pts.length; p++) ctx.lineTo(pts[p].x, pts[p].y);
        ctx.stroke();

        ctx.strokeStyle = isLate ? 'rgba(255, 0, 85, 0.75)' : 'rgba(180, 0, 255, 0.5)';
        ctx.lineWidth = isLate ? 1.5 : 0.9;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let p = 1; p < pts.length; p++) ctx.lineTo(pts[p].x, pts[p].y);
        ctx.stroke();
    }
    ctx.restore();
}

function drawBoardBackground(ctx, board = null, isNightmare = false, gameId = null) {
    const boardGrad = ctx.createLinearGradient(0, 0, 0, BOARD_HEIGHT);
    if (isNightmare) {
        boardGrad.addColorStop(0, '#1d003b');
        boardGrad.addColorStop(0.5, '#0b0620');
        boardGrad.addColorStop(1, '#30001b');
    } else {
        boardGrad.addColorStop(0, '#0b5ed7');
        boardGrad.addColorStop(0.55, '#084298');
        boardGrad.addColorStop(1, '#04275c');
    }
    ctx.fillStyle = boardGrad;
    ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);

    ctx.fillStyle = isNightmare ? 'rgba(0, 0, 0, 0.35)' : 'rgba(0, 15, 45, 0.28)';
    ctx.fillRect(0, 0, BOARD_INNER_WIDTH, COL_NUM_HEIGHT);

    for (let c = 0; c < COLS; c++) {
        const colLeft = BOARD_OFFSET_X + PADDING + c * (CELL_SIZE + PADDING);
        const cx = colLeft + CELL_SIZE / 2;

        if (c % 2 === 1) {
            ctx.fillStyle = isNightmare ? 'rgba(255, 0, 120, 0.03)' : 'rgba(255, 255, 255, 0.025)';
            ctx.fillRect(colLeft - PADDING / 2, COL_NUM_HEIGHT, CELL_SIZE + PADDING, BOARD_INNER_HEIGHT - COL_NUM_HEIGHT);
        }

        const cy = BOARD_OFFSET_Y + COL_NUM_HEIGHT / 2;
        ctx.fillStyle = isNightmare ? 'rgba(157, 0, 255, 0.25)' : 'rgba(255, 255, 255, 0.14)';
        ctx.beginPath();
        ctx.arc(cx, cy, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isNightmare ? 'rgba(255, 70, 160, 0.55)' : 'rgba(255, 255, 255, 0.28)';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.fillStyle = isNightmare ? 'rgba(255, 175, 215, 0.95)' : 'rgba(255, 255, 255, 0.92)';
        ctx.font = 'bold 20px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${c + 1}`, cx, cy + 1);
    }

    ctx.strokeStyle = isNightmare ? 'rgba(255, 0, 100, 0.35)' : 'rgba(120, 190, 255, 0.3)';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, BOARD_INNER_WIDTH - 3, BOARD_INNER_HEIGHT - 3);

    if (isNightmare && board) {
        drawNightmareCracks(ctx, board, gameId);
    }
}

function drawHole(ctx, x, y, isNightmare = false) {
    const holeGrad = ctx.createRadialGradient(x, y + 3, BALL_RADIUS * 0.2, x, y, BALL_RADIUS);
    holeGrad.addColorStop(0, isNightmare ? '#07030f' : '#090d16');
    holeGrad.addColorStop(0.78, isNightmare ? '#100720' : '#111827');
    holeGrad.addColorStop(1, '#020305');
    ctx.fillStyle = holeGrad;
    ctx.beginPath();
    ctx.arc(x, y, BALL_RADIUS, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x, y, BALL_RADIUS + 1.5, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.strokeStyle = isNightmare ? 'rgba(200, 80, 255, 0.2)' : 'rgba(140, 205, 255, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
}

function drawPiece(ctx, x, y, colorData, isWinning = false, shineRatio = -1, isLastMove = false) {
    const isNightmare = (typeof colorData === 'object' && colorData?.isNightmare) || colorData === '#8A00C2' || colorData?.name === 'Nightmare';
    const baseHex = (typeof colorData === 'object') ? (colorData.hex || '#ff3131') : colorData;

    if (isWinning) {
        ctx.shadowColor = isNightmare ? '#FF0055' : '#fff';
        ctx.shadowBlur = 18;
        ctx.strokeStyle = isNightmare ? '#FF0055' : '#fff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, y, BALL_RADIUS + 2.5, 0, Math.PI * 2);
        ctx.stroke();
    } else if (isLastMove) {
        ctx.save();
        ctx.strokeStyle = isNightmare ? 'rgba(255, 110, 200, 0.8)' : 'rgba(255, 255, 255, 0.65)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, BALL_RADIUS + 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
    }

    if (isNightmare) {
        const nightmareGrad = ctx.createLinearGradient(x - BALL_RADIUS, y - BALL_RADIUS, x + BALL_RADIUS, y + BALL_RADIUS);
        nightmareGrad.addColorStop(0, '#9D00FF');
        nightmareGrad.addColorStop(0.45, '#6A00A8');
        nightmareGrad.addColorStop(0.75, '#D6004B');
        nightmareGrad.addColorStop(1, '#FF0055');

        const sphereShading = ctx.createRadialGradient(x - BALL_RADIUS / 3, y - BALL_RADIUS / 3, BALL_RADIUS / 10, x, y, BALL_RADIUS);
        sphereShading.addColorStop(0, 'rgba(255, 255, 255, 0.3)');
        sphereShading.addColorStop(0.6, 'rgba(0, 0, 0, 0)');
        sphereShading.addColorStop(1, 'rgba(15, 0, 25, 0.7)');

        ctx.fillStyle = nightmareGrad;
        ctx.beginPath();
        ctx.arc(x, y, BALL_RADIUS, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = sphereShading;
        ctx.beginPath();
        ctx.arc(x, y, BALL_RADIUS, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(255, 120, 220, 0.3)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x, y, BALL_RADIUS * 0.68, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(40, 0, 60, 0.8)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x, y, BALL_RADIUS, 0, Math.PI * 2);
        ctx.stroke();

        if (shineRatio >= 0 && shineRatio < 1.0) {
            const shineAlpha = Math.sin(shineRatio * Math.PI) * 0.9;
            if (shineAlpha > 0.02) {
                ctx.save();
                ctx.beginPath();
                ctx.arc(x, y, BALL_RADIUS, 0, Math.PI * 2);
                ctx.clip();

                const beamOffset = (shineRatio * 2.2 - 0.6) * BALL_RADIUS * 2;
                const bx = x - BALL_RADIUS + beamOffset;
                const by = y - BALL_RADIUS + beamOffset;

                const beamGrad = ctx.createLinearGradient(bx - 20, by - 20, bx + 20, by + 20);
                beamGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
                beamGrad.addColorStop(0.5, `rgba(255, 240, 255, ${shineAlpha})`);
                beamGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');

                ctx.fillStyle = beamGrad;
                ctx.fillRect(x - BALL_RADIUS, y - BALL_RADIUS, BALL_RADIUS * 2, BALL_RADIUS * 2);

                const glintGrad = ctx.createRadialGradient(bx, by, 0, bx, by, BALL_RADIUS * 0.5);
                glintGrad.addColorStop(0, `rgba(255, 255, 255, ${shineAlpha})`);
                glintGrad.addColorStop(0.4, `rgba(255, 100, 220, ${shineAlpha * 0.5})`);
                glintGrad.addColorStop(1, 'rgba(255, 0, 100, 0)');
                ctx.fillStyle = glintGrad;
                ctx.beginPath();
                ctx.arc(bx, by, BALL_RADIUS * 0.5, 0, Math.PI * 2);
                ctx.fill();

                ctx.restore();
            }
        }

        if (shineRatio < 0 || shineRatio >= 0.95) {
            ctx.beginPath();
            ctx.arc(x - BALL_RADIUS / 3.5, y - BALL_RADIUS / 3.5, BALL_RADIUS / 2.2, 0, Math.PI * 2);
            const glossGrad = ctx.createLinearGradient(x - BALL_RADIUS, y - BALL_RADIUS, x, y);
            glossGrad.addColorStop(0, 'rgba(255, 255, 255, 0.45)');
            glossGrad.addColorStop(0.5, 'rgba(255, 150, 220, 0.15)');
            glossGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
            ctx.fillStyle = glossGrad;
            ctx.fill();
        }
    } else {
        const pieceGrad = ctx.createRadialGradient(x - BALL_RADIUS / 3, y - BALL_RADIUS / 3, BALL_RADIUS / 10, x, y, BALL_RADIUS);
        pieceGrad.addColorStop(0, baseHex);
        pieceGrad.addColorStop(0.75, darkenColor(baseHex, 18));
        pieceGrad.addColorStop(1, darkenColor(baseHex, 42));

        ctx.fillStyle = pieceGrad;
        ctx.beginPath();
        ctx.arc(x, y, BALL_RADIUS, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(0, 0, 0, 0.25)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(x, y, BALL_RADIUS * 0.66, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.arc(x, y, BALL_RADIUS * 0.62, 0, Math.PI * 2);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(x - BALL_RADIUS / 4, y - BALL_RADIUS / 4, BALL_RADIUS / 2, 0, Math.PI * 2);
        const shineGrad = ctx.createLinearGradient(x - BALL_RADIUS, y - BALL_RADIUS, x, y);
        shineGrad.addColorStop(0, 'rgba(255,255,255,0.42)');
        shineGrad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = shineGrad;
        ctx.fill();
    }

    ctx.shadowBlur = 0;
}

function drawFullBoard(ctx, board, colors, winningCoords = [], gameId = null, lastMove = null) {
    const isNightmare = Boolean(colors.p2?.isNightmare || colors.p1?.isNightmare || colors.isNightmare);
    drawBoardBackground(ctx, board, isNightmare, gameId);
    if (gameId) drawSideSignature(ctx, gameId);

    for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
            const x = BOARD_OFFSET_X + PADDING + c * (CELL_SIZE + PADDING) + CELL_SIZE / 2;
            const y = BOARD_OFFSET_Y + COL_NUM_HEIGHT + PADDING + r * (CELL_SIZE + PADDING) + CELL_SIZE / 2;
            const cell = board[r][c];
            const isWinning = winningCoords.some(coord => coord.r === r && coord.c === c);
            const isLast = Boolean(lastMove && lastMove.row === r && lastMove.col === c);

            if (cell === EMPTY) {
                drawHole(ctx, x, y, isNightmare);
            } else {
                drawPiece(ctx, x, y, cell === PLAYER_1 ? colors.p1 : colors.p2, isWinning, -1, isLast);
            }
        }
    }
}

function getFlamePalette(streak) {
    if (streak >= 10) {
        return {
            core: '#f8edeb',
            mid: '#a855f7',
            outer: 'rgba(88, 28, 135, 0)',
            emberA: '#e9d5ff',
            emberB: '#9333ea',
            plumeCount: 7,
            emberCount: 5
        };
    }
    if (streak >= 7) {
        return {
            core: '#e0fbfc',
            mid: '#00b4d8',
            outer: 'rgba(3, 4, 94, 0)',
            emberA: '#90e0ef',
            emberB: '#0077b6',
            plumeCount: 7,
            emberCount: 5
        };
    }
    if (streak >= 4) {
        return {
            core: '#ffe5ec',
            mid: '#ff1e56',
            outer: 'rgba(180, 0, 40, 0)',
            emberA: '#ff85a1',
            emberB: '#d90429',
            plumeCount: 6,
            emberCount: 4
        };
    }
    return {
        core: '#fff3b0',
        mid: '#ff7b00',
        outer: 'rgba(255, 30, 0, 0)',
        emberA: '#ffd166',
        emberB: '#ff5400',
        plumeCount: 5,
        emberCount: 3
    };
}

function drawStreakTrail(ctx, x, y, streak, frameIndex) {
    if (!streak || streak < 2) return;
    const palette = getFlamePalette(streak);

    ctx.save();

    for (let i = 1; i <= palette.plumeCount; i++) {
        const ty = y - i * 13;
        const radius = Math.max(4, BALL_RADIUS * (1 - i * 0.12));
        const grad = ctx.createRadialGradient(x, ty, 0, x, ty, radius);
        grad.addColorStop(0, palette.core);
        grad.addColorStop(0.45, palette.mid);
        grad.addColorStop(1, palette.outer);
        ctx.globalAlpha = 0.8 * (1 - i / (palette.plumeCount + 1));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, ty, radius, 0, Math.PI * 2);
        ctx.fill();
    }

    ctx.globalAlpha = 0.88;
    for (let em = 0; em < palette.emberCount; em++) {
        const ex = x + Math.sin(frameIndex * 1.4 + em * 1.8) * (BALL_RADIUS * 0.78);
        const ey = y - 16 - em * 14;
        ctx.fillStyle = em % 2 === 0 ? palette.emberA : palette.emberB;
        ctx.beginPath();
        ctx.arc(ex, ey, 2.6, 0, Math.PI * 2);
        ctx.fill();
    }

    ctx.restore();
}

function drawShockwaveRing(ctx, x, y, frame, color = '#ffffff') {
    ctx.save();
    const radius = BALL_RADIUS + frame * 16;
    const alpha = Math.max(0, 0.75 - frame * 0.18);
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = Math.max(1, 4 - frame * 0.7);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
}

function drawFlames(ctx, x, y, frame) {
    const flameCount = 12;
    for (let i = 0; i < flameCount; i++) {
        const angle = (i / flameCount) * Math.PI * 2;
        const distance = 10 + frame * 5;
        const fx = x + Math.cos(angle) * distance;
        const fy = y + Math.sin(angle) * distance;
        const size = Math.max(0, 15 - frame * 2);

        const grad = ctx.createRadialGradient(fx, fy, 0, fx, fy, size);
        grad.addColorStop(0, '#ffcc00');
        grad.addColorStop(0.5, '#ff6600');
        grad.addColorStop(1, 'rgba(255,0,0,0)');

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(fx, fy, size, 0, Math.PI * 2);
        ctx.fill();
    }
}

function drawGlassShatter(ctx, impactX, impactY, frame, maxFrames = 10, isNightmare = false) {
    ctx.save();

    const progress = Math.min(1.0, (frame + 1) / Math.max(1, maxFrames));
    const alpha = Math.min(1.0, 0.4 + progress * 0.6);

    const rayCount = 10;
    for (let i = 0; i < rayCount; i++) {
        const baseAngle = (i / rayCount) * Math.PI * 2 + 0.15;
        const maxDist = 280 * progress;

        ctx.beginPath();
        ctx.moveTo(impactX, impactY);
        let currX = impactX;
        let currY = impactY;
        let segDist = 0;
        let ang = baseAngle;

        while (segDist < maxDist) {
            const step = 25 + (i * 7) % 20;
            segDist += step;
            ang += ((i * 13 + segDist) % 7 - 3) * 0.08;
            currX = impactX + Math.cos(ang) * segDist;
            currY = impactY + Math.sin(ang) * segDist;
            ctx.lineTo(currX, currY);
        }

        ctx.strokeStyle = isNightmare ? `rgba(255, 180, 230, ${alpha * 0.85})` : `rgba(220, 245, 255, ${alpha * 0.85})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();

        if (i % 2 === 0 && segDist > 60) {
            const branchAng = ang + ((i % 4 === 0) ? 0.6 : -0.6);
            ctx.beginPath();
            ctx.moveTo(currX - Math.cos(ang) * 30, currY - Math.sin(ang) * 30);
            ctx.lineTo(currX + Math.cos(branchAng) * 45, currY + Math.sin(branchAng) * 45);
            ctx.strokeStyle = isNightmare ? `rgba(255, 100, 200, ${alpha * 0.6})` : `rgba(200, 235, 255, ${alpha * 0.6})`;
            ctx.lineWidth = 1.0;
            ctx.stroke();
        }
    }

    const ringRadii = [35 * progress, 75 * progress, 130 * progress];
    for (let r of ringRadii) {
        if (r < 10) continue;
        ctx.beginPath();
        for (let a = 0; a <= rayCount; a++) {
            const ang = (a / rayCount) * Math.PI * 2 + 0.15;
            const jitter = ((a * 17) % 10) - 5;
            const px = impactX + Math.cos(ang) * (r + jitter);
            const py = impactY + Math.sin(ang) * (r + jitter);
            if (a === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.strokeStyle = isNightmare ? `rgba(255, 150, 220, ${alpha * 0.5})` : `rgba(210, 240, 255, ${alpha * 0.5})`;
        ctx.lineWidth = 1.0;
        ctx.stroke();
    }

    ctx.restore();
}

async function renderAnimatedBoard(board, colors, lastMove, gameId = null) {
    return new Promise((resolve, reject) => {
        const encoder = new GIFEncoder(BOARD_WIDTH, BOARD_HEIGHT);
        const stream = encoder.createReadStream();
        encoder.start();
        encoder.setRepeat(-1);
        encoder.setDelay(50);
        encoder.setQuality(19);

        const chunks = [];
        stream.on('data', (chunk) => chunks.push(chunk));
        stream.on('end', () => resolve(Buffer.concat(chunks)));
        stream.on('error', (err) => reject(err));

        const canvas = Canvas.createCanvas(BOARD_WIDTH, BOARD_HEIGHT);
        const ctx = canvas.getContext('2d');

        const staticCanvas = Canvas.createCanvas(BOARD_WIDTH, BOARD_HEIGHT);
        const staticCtx = staticCanvas.getContext('2d');
        const prevBoard = createBoard();
        for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
                if (r === lastMove.row && c === lastMove.col) prevBoard[r][c] = EMPTY;
                else prevBoard[r][c] = board[r][c];
            }
        }
        drawFullBoard(staticCtx, prevBoard, colors, [], gameId, null);

        const endY = BOARD_OFFSET_Y + COL_NUM_HEIGHT + PADDING + lastMove.row * (CELL_SIZE + PADDING) + CELL_SIZE / 2;
        const x = BOARD_OFFSET_X + PADDING + lastMove.col * (CELL_SIZE + PADDING) + CELL_SIZE / 2;
        const startY = -BALL_RADIUS;
        let currentY = startY;
        const speed = 50;
        const totalDist = endY - startY;
        const playerColorData = lastMove.player === PLAYER_1 ? colors.p1 : colors.p2;
        const streak = lastMove.streak || 0;

        let frameIndex = 0;
        while (currentY < endY) {
            currentY += speed;
            if (currentY > endY) currentY = endY;

            const shineProgress = Math.min(1.0, Math.max(0.0, (currentY - startY) / totalDist));

            ctx.drawImage(staticCanvas, 0, 0);
            drawStreakTrail(ctx, x, currentY, streak, frameIndex, playerColorData);
            drawPiece(ctx, x, currentY, playerColorData, false, shineProgress, true);
            encoder.addFrame(ctx);
            frameIndex++;
            if (currentY === endY) break;
        }

        const isWinMove = checkWin(board, lastMove.player);
        const isNightmare = Boolean(colors.p2?.isNightmare || colors.p1?.isNightmare || colors.isNightmare);
        const totalPieces = board.flat().filter(c => c !== EMPTY).length;
        const isLate = totalPieces >= 24;

        if (isWinMove) {
            const winningCoords = getWinningCoords(board, lastMove.player);
            const shakeFrames = isNightmare ? 14 : 8;
            const shakeMag = isNightmare ? 18 : 10;
            for (let i = 0; i < shakeFrames; i++) {
                const decay = (shakeFrames - i) / shakeFrames;
                const shakeX = (Math.random() - 0.5) * shakeMag * decay;
                const shakeY = (Math.random() - 0.5) * shakeMag * decay;

                ctx.save();
                ctx.translate(shakeX, shakeY);
                drawFullBoard(ctx, board, colors, winningCoords, gameId, lastMove);
                drawFlames(ctx, x, endY, i);
                drawGlassShatter(ctx, x, endY, i, shakeFrames, isNightmare);
                encoder.addFrame(ctx);
                ctx.restore();
            }
            for (let i = 0; i < 5; i++) {
                drawFullBoard(ctx, board, colors, winningCoords, gameId, lastMove);
                drawGlassShatter(ctx, x, endY, shakeFrames, shakeFrames, isNightmare);
                encoder.addFrame(ctx);
            }
        } else {
            if (streak >= 10) {
                for (let i = 0; i < 4; i++) {
                    drawFullBoard(ctx, board, colors, [], gameId, lastMove);
                    drawShockwaveRing(ctx, x, endY, i, '#c77dff');
                    encoder.addFrame(ctx);
                }
            }

            let impactFrames = 0;
            let impactMag = 0;

            if (isNightmare) {
                if (lastMove.player === PLAYER_2) {
                    impactFrames = isLate ? 5 : 3;
                    impactMag = isLate ? 9 : 4.5;
                } else if (isLate) {
                    impactFrames = 3;
                    impactMag = 3;
                }
            }

            if (impactFrames > 0) {
                for (let i = 0; i < impactFrames; i++) {
                    const decay = (impactFrames - i) / impactFrames;
                    const shakeX = (Math.random() - 0.5) * impactMag * decay;
                    const shakeY = (Math.random() - 0.5) * impactMag * decay;

                    ctx.save();
                    ctx.translate(shakeX, shakeY);
                    drawFullBoard(ctx, board, colors, [], gameId, lastMove);
                    encoder.addFrame(ctx);
                    ctx.restore();
                }
            }

            drawFullBoard(ctx, board, colors, [], gameId, lastMove);
            encoder.addFrame(ctx);
        }

        encoder.finish();
    });
}

async function renderBoard(board, colors, lastMove = null, gameId = null) {
    if (lastMove) {
        return await renderAnimatedBoard(board, colors, lastMove, gameId);
    }

    const canvas = Canvas.createCanvas(BOARD_WIDTH, BOARD_HEIGHT);
    const ctx = canvas.getContext('2d');
    const winningCoords = checkWin(board, PLAYER_1)
        ? getWinningCoords(board, PLAYER_1)
        : (checkWin(board, PLAYER_2) ? getWinningCoords(board, PLAYER_2) : []);

    drawFullBoard(ctx, board, colors, winningCoords, gameId, lastMove);
    return canvas.toBuffer('image/png');
}
//
module.exports = {
    renderBoard,
    renderAnimatedBoard,
    drawFullBoard
};
