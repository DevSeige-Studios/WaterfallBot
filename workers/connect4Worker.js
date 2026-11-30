const { parentPort, workerData } = require('worker_threads');
const { getAIMove } = require('../util/connect4_engine.js');
const { renderBoard } = require('../util/connect4_render.js');
//
if (parentPort && workerData) {
    (async () => {
        try {
            const { type, ...options } = workerData;
            let result;

            switch (type) {
                case 'ai':
                    result = getAIMove(options.board, options.difficulty || 'hard');
                    break;
                case 'render':
                    result = await renderBoard(options.board, options.colors, options.lastMove || null, options.gameId || null);
                    break;
                default:
                    throw new Error(`Unknown task type: ${type}`);
            }

            parentPort.postMessage({ data: result });
        } catch (error) {
            parentPort.postMessage({ error: error.message });
        }
    })();
}

// contributors: @relentiousdragon
