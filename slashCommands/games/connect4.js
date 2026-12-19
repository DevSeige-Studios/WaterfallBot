const { SlashCommandBuilder, MessageFlags, ContainerBuilder, SectionBuilder, TextDisplayBuilder, ThumbnailBuilder, SeparatorBuilder, SeparatorSpacingSize, ButtonBuilder, ButtonStyle, ActionRowBuilder, AttachmentBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder } = require('discord.js');
const e = require("../../data/emoji.js");
const funcs = require("../../util/functions.js");
const commandMeta = require("../../util/i18n.js").getCommandMetadata();
const connect4AI = require("../../util/connect4_ai.js");
const connect4Render = require("../../util/connect4_render.js");
const taunts = require('../../util/connect4_taunts.js');
const workerPool = require('../../util/workerPool.js');
const logger = require('../../logger.js');
const User = require('../../schemas/users.js');

const activeGames = new Map();
const userToGame = new Map();
const GAME_TIMEOUT_MS = 15 * 60 * 1000;

const { EMPTY, HUMAN, AI, ROWS, COLS } = connect4AI;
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

const PLAYER_COLORS = [
    { name: 'Red', hex: '#ff3131', emoji: '🔴' },
    { name: 'Yellow', hex: '#ffde38', emoji: '🟡' },
    { name: 'Purple', hex: '#b537ff', emoji: '🟣' },
    { name: 'Green', hex: '#37ff4d', emoji: '🟢' },
    { name: 'Orange', hex: '#ff9337', emoji: '🟠' },
    { name: 'Cyan', hex: '#37ffff', emoji: '🔵' }
];

function getPlayerColors(isPVE = false, difficulty = 'normal') {
    let available = [...PLAYER_COLORS];
    let p1, p2;

    if (isPVE) {
        if (difficulty === 'nightmare') {
            p2 = { name: 'Nightmare', hex: '#8A00C2', hex2: '#FF0055', isNightmare: true, emoji: '🟣' };
            available = available.filter(c => c.name !== 'Purple');
            p1 = available[Math.floor(Math.random() * available.length)];
        } else {
            const prefs = available.filter(c => c.name === 'Red' || c.name === 'Purple');
            p2 = prefs[Math.floor(Math.random() * prefs.length)] || available[0];
            available = available.filter(c => c !== p2);
            p1 = available[Math.floor(Math.random() * available.length)];
        }
    } else {
        p1 = available.splice(Math.floor(Math.random() * available.length), 1)[0];
        p2 = available[Math.floor(Math.random() * available.length)];
    }

    return { p1, p2 };
}

setInterval(() => {
    const now = Date.now();
    for (const [gameId, game] of activeGames.entries()) {
        if (game.accepted && now - game.lastInteraction > GAME_TIMEOUT_MS) {
            void expireGame(game.bot, gameId, game);
        }
    }
}, 60000);

function isUserInGame(userId) {
    const gameId = userToGame.get(userId);
    if (!gameId) return null;
    if (!activeGames.has(gameId)) {
        userToGame.delete(userId);
        return null;
    }
    return gameId;
}

function removeGame(gameId) {
    const game = activeGames.get(gameId);
    if (game) {
        userToGame.delete(game.challengerId);
        if (game.opponentId) userToGame.delete(game.opponentId);
    } else {
        const parts = gameId.split('_');
        if (parts[0] === 'ai') {
            userToGame.delete(parts[1]);
        } else {
            userToGame.delete(parts[0]);
            userToGame.delete(parts[1]);
        }
    }
    activeGames.delete(gameId);
}

async function renderBoardAsync(board, colors, lastMove = null, gameId = null) {
    try {
        const result = await workerPool.execute('connect4', {
            type: 'render',
            board,
            colors,
            lastMove,
            gameId
        });
        return Buffer.from(result);
    } catch (err) {
        logger.warn(`[Connect4] Worker render failed, using main thread: ${err.message}`);
        return renderBoardLocal(board, colors, lastMove, gameId);
    }
}

async function renderBoardLocal(board, colors, lastMove = null, gameId = null) {
    return connect4Render.renderBoard(board, colors, lastMove, gameId);
}

async function getPlayerStreak(userId) {
    try {
        const doc = await User.findOne({ userID: userId }).select('connect4WinStreak').lean();
        return doc?.connect4WinStreak || 0;
    } catch {
        return 0;
    }
}

async function updateConnect4Streaks(winnerId, loserId) {
    try {
        if (winnerId) {
            const updated = await User.findOneAndUpdate(
                { userID: winnerId },
                { $inc: { connect4WinStreak: 1 } },
                { upsert: true, new: true }
            );
            if (updated && updated.connect4WinStreak > (updated.connect4BestStreak || 0)) {
                await User.updateOne(
                    { userID: winnerId },
                    { $set: { connect4BestStreak: updated.connect4WinStreak } }
                );
            }
        }
        if (loserId) {
            await User.updateOne(
                { userID: loserId },
                { $set: { connect4WinStreak: 0 } },
                { upsert: true }
            );
        }
    } catch (err) {
        logger.error("[Connect4] Failed to update winstreak:", err);
    }
}

function getStreakBadge(streak) {
    if (!streak || streak < 2) return '';
    return ` • 🔥 **${streak} Win Streak**`;
}

function buildGameComponents(gameId, t, board, aiThinking = false, isGameOver = false) {
    const row1 = new ActionRowBuilder();
    const row2 = new ActionRowBuilder();

    const validMoves = connect4AI.getValidMoves(board);

    for (let c = 0; c < COLS; c++) {
        const btn = new ButtonBuilder()
            .setCustomId(`c4_move_${gameId}_${c}`)
            .setLabel(`${c + 1}`)
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(isGameOver || aiThinking || !validMoves.includes(c));

        if (c < 4) row1.addComponents(btn);
        else row2.addComponents(btn);
    }

    return [row1, row2];
}

function buildForfeitButton(gameId, t, disabled = false) {
    return new ButtonBuilder()
        .setCustomId(`c4_forfeit_${gameId}`)
        .setLabel(t('common:games.forfeit'))
        .setStyle(ButtonStyle.Danger)
        .setEmoji('🏳️')
        .setDisabled(disabled);
}

function buildExpiredGameComponents(gameId, game) {
    const t = game.t;
    const container = new ContainerBuilder()
        .setAccentColor(game.difficulty === 'nightmare' ? 0x9D00FF : 0x99AAB5);

    if (game.type === 'PVE') {
        container.addSectionComponents(
            new SectionBuilder()
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`## ${e.discord_orbs} ${t('commands:connect4.title')}${getStreakBadge(game.playerStreaks?.[game.userSide])}`),
                    new TextDisplayBuilder().setContent(t('commands:connect4.game_vs_ai_diff', {
                        difficulty: t(`commands:connect4.difficulty_${game.difficulty || 'hard'}`),
                        playerColor: game.colors.p1.emoji,
                        aiColor: game.colors.p2.emoji
                    }))
                )
                .setButtonAccessory(buildForfeitButton(gameId, t, true))
        );
    } else {
        container.addSectionComponents(
            new SectionBuilder()
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`## ${e.discord_orbs} ${t('commands:connect4.title')}`),
                    new TextDisplayBuilder().setContent(`-# ${game.colors.p1.emoji} <@${game.challengerId}> vs ${game.colors.p2.emoji} <@${game.opponentId}>`)
                )
                .setButtonAccessory(buildForfeitButton(gameId, t, true))
        );
    }

    container.addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true));
    if (game.lastInfo?.attachmentName) {
        container.addMediaGalleryComponents(
            new MediaGalleryBuilder().addItems(
                new MediaGalleryItemBuilder()
                    .setURL(`attachment://${game.lastInfo.attachmentName}`)
                    .setDescription(t('commands:connect4.title'))
            )
        );
        container.addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true));
    }
    container.addActionRowComponents(buildGameComponents(gameId, t, game.board, false, true));
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent('-# • Game Expired'));

    return game.type === 'PVP'
        ? [new TextDisplayBuilder().setContent(`<@${game.challengerId}> <@${game.opponentId}>`), container]
        : [container];
}

async function expireGame(bot, gameId, game) {
    if (activeGames.get(gameId) !== game) return;
    removeGame(gameId);

    try {
        const channel = await bot.channels.fetch(game.channelId);
        if (!channel?.isTextBased()) {
            logger.warn(`[Connect4] Could not update expired game ${gameId}: channel is unavailable.`);
            return;
        }

        const message = await channel.messages.fetch(game.messageId);
        await message.edit({ components: buildExpiredGameComponents(gameId, game) });
    } catch (error) {
        logger.error(`[Connect4] Failed to update expired game ${gameId}:`, error);
    }
}
//
module.exports = {
    data: new SlashCommandBuilder()
        .setName('connect4')
        .setNameLocalizations(commandMeta.connect4?.name || {})
        .setDescription('Play Connect 4 against Waterfall or a friend')
        .setDescriptionLocalizations(commandMeta.connect4?.description || {})
        .addUserOption(opt =>
            opt.setName('opponent')
                .setNameLocalizations(commandMeta.connect4?.option_opponent_name || {})
                .setDescription('Challenge another player (optional)')
                .setDescriptionLocalizations(commandMeta.connect4?.option_opponent_description || {})
                .setRequired(false)
        ),
    integration_types: [0, 1],
    contexts: [0, 1, 2],
    activeGames,
    dev: false,
    mod: false,
    beta: false,
    explicit: false,
    async execute(bot, interaction, funcs, settings, logger, t) {
        try {
            const opponent = interaction.options.getUser('opponent');
            const userId = interaction.user.id;

            const existingGameId = isUserInGame(userId);
            if (existingGameId) {
                const game = activeGames.get(existingGameId);
                let messageExists = false;

                if (game && game.interaction) {
                    try {
                        await game.interaction.fetchReply();
                        messageExists = true;
                    } catch (err) {
                        messageExists = false;
                    }
                }

                const container = new ContainerBuilder().setAccentColor(0xED4245);

                if (messageExists) {
                    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`${e.pixel_cross} ${t('common:games.already_in_game')}`));
                } else {
                    container.addSectionComponents(
                        new SectionBuilder()
                            .addTextDisplayComponents(new TextDisplayBuilder().setContent(`${e.pixel_cross} ${t('common:games.already_in_game')}`))
                            .setButtonAccessory(
                                new ButtonBuilder()
                                    .setCustomId(`c4_forfeit_${existingGameId}`)
                                    .setLabel(t('common:games.forfeit'))
                                    .setStyle(ButtonStyle.Danger)
                                    .setEmoji('🏳️')
                            )
                    );
                }

                return interaction.reply({
                    components: [container],
                    flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2
                });
            }

            if (opponent) {
                if (opponent.id === userId) {
                    return interaction.reply({
                        content: `${e.pixel_cross} ${t('common:games.cant_play_self')}`,
                        flags: MessageFlags.Ephemeral
                    });
                }

                for (const [gId, g] of activeGames.entries()) {
                    if (!g.accepted && g.challengerId === userId) {
                        return interaction.reply({
                            content: `${e.pixel_cross} ${t('common:games.already_challenged')}`,
                            flags: MessageFlags.Ephemeral
                        });
                    }
                }

                if (opponent.bot) {
                    return interaction.reply({
                        content: `${e.pixel_cross} ${t('common:games.cant_play_bot')}`,
                        flags: MessageFlags.Ephemeral
                    });
                }

                const gameId = `${userId}_${opponent.id}_${Date.now()}`;

                const challengeContainer = new ContainerBuilder()
                    .setAccentColor(0x5865F2)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`# ${e.discord_orbs} ${t('commands:connect4.title')}`),
                        new TextDisplayBuilder().setContent(
                            t('commands:connect4.challenge_desc', {
                                challenger: `<@${userId}>`,
                                opponent: `<@${opponent.id}>`
                            })
                        )
                    )
                    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`-# ${t('commands:connect4.challenge_timeout')}`)
                    )
                    .addActionRowComponents(
                        new ActionRowBuilder().addComponents(
                            new ButtonBuilder().setCustomId(`c4_accept_${gameId}`).setLabel(t('common:games.accept')).setStyle(ButtonStyle.Success),
                            new ButtonBuilder().setCustomId(`c4_decline_${gameId}`).setLabel(t('common:games.decline')).setStyle(ButtonStyle.Danger)
                        )
                    );

                await interaction.reply({ components: [new TextDisplayBuilder().setContent(`<@${opponent.id}>`), challengeContainer], flags: MessageFlags.IsComponentsV2 });
                const reply = await interaction.fetchReply();

                const colors = getPlayerColors(false);
                activeGames.set(gameId, {
                    type: 'PVP',
                    challengerId: userId,
                    opponentId: opponent.id,
                    board: connect4AI.createBoard(),
                    turn: PLAYER_1,
                    lastInteraction: Date.now(),
                    accepted: false,
                    messageId: reply.id,
                    channelId: interaction.channelId,
                    interaction: interaction,
                    colors: colors,
                    bot,
                    t
                });
                userToGame.set(userId, gameId);
                userToGame.set(opponent.id, gameId);

                setTimeout(async () => {
                    const g = activeGames.get(gameId);
                    if (g && !g.accepted) {
                        userToGame.delete(g.challengerId);
                        if (g.opponentId) userToGame.delete(g.opponentId);
                        activeGames.delete(gameId);
                        try {
                            const expiredContainer = new ContainerBuilder()
                                .setAccentColor(0x99AAB5)
                                .addTextDisplayComponents(new TextDisplayBuilder().setContent(t('common:games.challenge_expired')));
                            await interaction.editReply({ components: [expiredContainer], flags: MessageFlags.IsComponentsV2 });
                        } catch (e) { }
                    }
                }, 600000);

                return;
            }

            const normalBtn = new ButtonBuilder()
                .setCustomId(`c4_diff_${userId}_normal`)
                .setLabel(t('commands:connect4.difficulty_normal'))
                .setStyle(ButtonStyle.Success);

            const hardBtn = new ButtonBuilder()
                .setCustomId(`c4_diff_${userId}_hard`)
                .setLabel(t('commands:connect4.difficulty_hard'))
                .setStyle(ButtonStyle.Primary);

            const nightmareBtn = new ButtonBuilder()
                .setCustomId(`c4_diff_${userId}_nightmare`)
                .setLabel(t('commands:connect4.difficulty_nightmare'))
                .setStyle(ButtonStyle.Danger);

            const diffContainer = new ContainerBuilder()
                .setAccentColor(0x5865F2)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`# ${e.discord_orbs} ${t('commands:connect4.title')}`),
                    new TextDisplayBuilder().setContent(t('commands:connect4.difficulty_select'))
                )
                .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
                .addActionRowComponents(
                    new ActionRowBuilder().addComponents(normalBtn, hardBtn, nightmareBtn)
                );

            return interaction.reply({
                components: [diffContainer],
                flags: MessageFlags.IsComponentsV2
            });

        } catch (error) {
            logger.error("[/Connect4] Error:", error);
            if (interaction.deferred || interaction.replied) {
                interaction.editReply({ content: t('common:error') }).catch(() => { });
            } else {
                interaction.reply({ content: t('common:error'), flags: MessageFlags.Ephemeral });
            }
        }
    },
    async handleButton(bot, interaction, t, logger) {
        const customId = interaction.customId;
        const userId = interaction.user.id;
        const parts = customId.split('_');
        const action = parts[1];

        if (action === 'diff') {
            const targetUserId = parts[2];
            const difficulty = parts[3];

            if (userId !== targetUserId) {
                return interaction.reply({
                    content: `${e.deny} ${t('common:pagination.only_user')}`,
                    flags: MessageFlags.Ephemeral
                });
            }

            const currentActiveGame = isUserInGame(userId);
            if (currentActiveGame) {
                return interaction.reply({
                    content: `${e.pixel_cross} ${t('common:games.already_in_game')}`,
                    flags: MessageFlags.Ephemeral
                });
            }

            const normalBtn = new ButtonBuilder()
                .setCustomId(`c4_diff_${userId}_normal`)
                .setLabel(t('commands:connect4.difficulty_normal'))
                .setStyle(difficulty === 'normal' ? ButtonStyle.Success : ButtonStyle.Secondary)
                .setDisabled(true);

            const hardBtn = new ButtonBuilder()
                .setCustomId(`c4_diff_${userId}_hard`)
                .setLabel(t('commands:connect4.difficulty_hard'))
                .setStyle(difficulty === 'hard' ? ButtonStyle.Primary : ButtonStyle.Secondary)
                .setDisabled(true);

            const nightmareBtn = new ButtonBuilder()
                .setCustomId(`c4_diff_${userId}_nightmare`)
                .setLabel(t('commands:connect4.difficulty_nightmare'))
                .setStyle(difficulty === 'nightmare' ? ButtonStyle.Danger : ButtonStyle.Secondary)
                .setDisabled(true);

            const loadingContainer = new ContainerBuilder()
                .setAccentColor(0x5865F2)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`# ${e.discord_orbs} ${t('commands:connect4.title')}`),
                    new TextDisplayBuilder().setContent(t('commands:connect4.difficulty_select'))
                )
                .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
                .addActionRowComponents(
                    new ActionRowBuilder().addComponents(normalBtn, hardBtn, nightmareBtn)
                );

            await interaction.update({
                components: [loadingContainer],
                flags: MessageFlags.IsComponentsV2
            });

            const gameId = `ai_${userId}_${Date.now()}`;
            const board = connect4AI.createBoard();
            const colors = getPlayerColors(true, difficulty);
            const userStarts = difficulty === 'nightmare' ? false : (Math.random() < 0.5);
            const userSide = PLAYER_1;
            let turn = userStarts ? PLAYER_1 : PLAYER_2;

            let lastMove = null;
            if (!userStarts) {
                const col = await connect4AI.getAIMoveAsync(board, difficulty);
                const row = connect4AI.dropPiece(board, col, PLAYER_2);
                lastMove = { col, row, player: PLAYER_2 };
                turn = PLAYER_1;
            }

            const buffer = await renderBoardAsync(board, colors, lastMove, gameId);
            logger.debug(`[/Connect4] Generated initial board buffer, size: ${buffer.length} bytes`);
            const attachName = `connect4_${Date.now()}_${Math.random().toString(36).slice(2)}.${lastMove ? 'gif' : 'png'}`;
            const attachment = new AttachmentBuilder(buffer, { name: attachName });

            const playerStreak = await getPlayerStreak(userId);

            activeGames.set(gameId, {
                type: 'PVE',
                difficulty,
                challengerId: userId,
                userSide,
                board,
                turn,
                lastInteraction: Date.now(),
                accepted: true,
                interaction,
                messageId: interaction.message.id,
                channelId: interaction.channelId,
                bot,
                t,
                lastInfo: { attachmentName: attachName },
                colors,
                playerStreaks: { [PLAYER_1]: playerStreak, [PLAYER_2]: 0 }
            });
            userToGame.set(userId, gameId);

            const game = activeGames.get(gameId);
            const diffName = t(`commands:connect4.difficulty_${difficulty}`);

            const tauntLine = difficulty === 'nightmare' ? `\n${taunts.getNightmareTaunt('start')}` : '';
            const streakBadge = getStreakBadge(playerStreak);
            const container = new ContainerBuilder()
                .setAccentColor(difficulty === 'nightmare' ? 0x9D00FF : 0x5865F2)
                .addSectionComponents(
                    new SectionBuilder()
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent(`## ${e.discord_orbs} ${t('commands:connect4.title')}${streakBadge}`),
                            new TextDisplayBuilder().setContent(`${t('commands:connect4.game_vs_ai_diff', {
                                difficulty: diffName,
                                playerColor: game.colors.p1.emoji,
                                aiColor: game.colors.p2.emoji
                            })}${tauntLine}`)
                        )
                        .setButtonAccessory(buildForfeitButton(gameId, t))
                )
                .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
                .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${attachName}`).setDescription(t('commands:connect4.title'))))
                .addTextDisplayComponents(new TextDisplayBuilder().setContent(t('common:games.turn_yours')))
                .addActionRowComponents(buildGameComponents(gameId, t, board));

            return interaction.editReply({
                components: [container],
                files: [attachment],
                flags: MessageFlags.IsComponentsV2
            });
        }

        const gameId = parts.slice(2, parts.length - (action === 'move' ? 1 : 0)).join('_');

        const game = activeGames.get(gameId);
        if (!game) {
            return interaction.reply({ content: `${e.pixel_cross} ${t('common:games.game_expired')}`, flags: MessageFlags.Ephemeral });
        }
        if (game.accepted && Date.now() - game.lastInteraction > GAME_TIMEOUT_MS) {
            await interaction.reply({ content: `${e.pixel_cross} ${t('common:games.game_expired')}`, flags: MessageFlags.Ephemeral });
            await expireGame(bot, gameId, game);
            return;
        }

        if (action === 'accept') {
            if (userId === game.challengerId) {
                return interaction.reply({ content: `${e.deny} ${t('commands:rps.cant_accept_own')}`, flags: MessageFlags.Ephemeral });
            }
            if (userId !== game.opponentId) {
                return interaction.reply({ content: `${e.deny} ${t('common:pagination.not_for_you')}`, flags: MessageFlags.Ephemeral });
            }
            const userCurrentGame = isUserInGame(userId);
            if (userCurrentGame && userCurrentGame !== gameId) {
                return interaction.reply({ content: `${e.pixel_cross} ${t('common:games.already_in_game')}`, flags: MessageFlags.Ephemeral });
            }
            const challengerCurrentGame = isUserInGame(game.challengerId);
            if (challengerCurrentGame && challengerCurrentGame !== gameId) {
                return interaction.reply({ content: `${e.pixel_cross} ${t('common:games.challenger_busy')}`, flags: MessageFlags.Ephemeral });
            }

            await interaction.deferUpdate();
            game.accepted = true;
            game.lastInteraction = Date.now();
            if (!game.lastInfo) game.lastInfo = {};
            const [s1, s2] = await Promise.all([
                getPlayerStreak(game.challengerId),
                getPlayerStreak(game.opponentId)
            ]);
            game.playerStreaks = { [PLAYER_1]: s1, [PLAYER_2]: s2 };

            const buffer = await renderBoardAsync(game.board, game.colors, null, gameId);
            logger.debug(`[Connect4] Generated accept board buffer, size: ${buffer.length} bytes`);
            const attachName = `connect4_${Date.now()}_${Math.random().toString(36).slice(2)}.png`;
            game.lastInfo.attachmentName = attachName;
            const attachment = new AttachmentBuilder(buffer, { name: attachName });

            const container = new ContainerBuilder()
                .setAccentColor(0x5865F2)
                .addSectionComponents(
                    new SectionBuilder()
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent(`## ${e.discord_orbs} ${t('commands:connect4.title')}`),
                            new TextDisplayBuilder().setContent(`-# ${game.colors.p1.emoji} <@${game.challengerId}> vs ${game.colors.p2.emoji} <@${game.opponentId}>`)
                        ).setButtonAccessory(buildForfeitButton(gameId, t))
                )
                .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
                .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${attachName}`).setDescription(t('commands:connect4.title'))))
                .addTextDisplayComponents(new TextDisplayBuilder().setContent(t('common:games.turn_user', { user: `<@${game.challengerId}>` })))
                .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
                .addActionRowComponents(buildGameComponents(gameId, t, game.board));

            return interaction.editReply({
                components: [new TextDisplayBuilder().setContent(`<@${game.challengerId}> <@${game.opponentId}>`), container],
                files: [attachment],
                flags: MessageFlags.IsComponentsV2
            });
        }

        if (action === 'decline') {
            if (userId !== game.opponentId && userId !== game.challengerId) {
                return interaction.reply({ content: `${e.deny} ${t('common:pagination.not_for_you')}`, flags: MessageFlags.Ephemeral });
            }
            removeGame(gameId);

            const container = new ContainerBuilder()
                .setAccentColor(0xED4245)
                .addTextDisplayComponents(new TextDisplayBuilder().setContent(t('common:games.declined', { user: `<@${userId}>` })));

            return interaction.update({ components: [container], flags: MessageFlags.IsComponentsV2 });
        }

        if (action === 'forfeit') {
            if (userId !== game.challengerId && userId !== game.opponentId) {
                return interaction.reply({ content: `${e.deny} ${t('common:pagination.not_for_you')}`, flags: MessageFlags.Ephemeral });
            }

            removeGame(gameId);

            const winnerId = userId === game.challengerId ? game.opponentId : game.challengerId;
            if (game.type === 'PVE') {
                updateConnect4Streaks(null, userId);
            } else {
                updateConnect4Streaks(winnerId, userId);
            }
            const winMsg = game.type === 'PVE'
                ? t('common:games.you_lose')
                : t('common:games.winner', { user: `<@${winnerId}>` });

            const tauntLine = (game.type === 'PVE' && game.difficulty === 'nightmare') ? `\n${taunts.getNightmareTaunt('forfeit')}` : '';
            const container = new ContainerBuilder()
                .setAccentColor(0xED4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`# 🏳️ ${t('common:games.forfeited', { user: `<@${userId}>` })}${tauntLine}`),
                    new TextDisplayBuilder().setContent(winMsg)
                );

            return interaction.update({ components: [container], flags: MessageFlags.IsComponentsV2 });
        }

        if (action === 'move') {
            const col = parseInt(parts[parts.length - 1]);
            const expectedUser = game.type === 'PVE' ? game.challengerId : (game.turn === PLAYER_1 ? game.challengerId : game.opponentId);
            const playerPiece = game.turn;

            if (userId !== expectedUser) {
                return interaction.reply({ content: t('common:games.not_your_turn'), flags: MessageFlags.Ephemeral });
            }

            if (!connect4AI.isValidMove(game.board, col)) {
                return interaction.reply({ content: t('commands:connect4.col_full'), flags: MessageFlags.Ephemeral });
            }

            game.lastInteraction = Date.now();
            const row = connect4AI.dropPiece(game.board, col, playerPiece);
            const playerStreak = game.playerStreaks?.[playerPiece] || 0;
            const lastMove = { col, row, player: playerPiece, streak: playerStreak };

            let winner = null;
            if (connect4AI.checkWin(game.board, playerPiece)) {
                winner = playerPiece;
            } else if (connect4AI.getValidMoves(game.board).length === 0) {
                winner = 'tie';
            }

            if (winner) {
                removeGame(gameId);
                if (game.type === 'PVE') {
                    if (winner !== 'tie') {
                        const isAiWin = (winner !== game.userSide);
                        connect4AI.recordGameResult(isAiWin ? AI : HUMAN);
                        updateConnect4Streaks(isAiWin ? null : game.challengerId, isAiWin ? game.challengerId : null);
                    }
                } else if (winner !== 'tie') {
                    const winUserId = winner === PLAYER_1 ? game.challengerId : game.opponentId;
                    const loseUserId = winner === PLAYER_1 ? game.opponentId : game.challengerId;
                    updateConnect4Streaks(winUserId, loseUserId);
                }

                await interaction.deferUpdate();
                const buffer = await renderBoardAsync(game.board, game.colors, lastMove, gameId);
                logger.debug(`[Connect4] Generated win board buffer, size: ${buffer.length} bytes`);
                const attachName = `connect4_${Date.now()}_${Math.random().toString(36).slice(2)}.gif`;
                const attachment = new AttachmentBuilder(buffer, { name: attachName });

                let winMsg;
                if (winner === 'tie') winMsg = t('common:games.tie');
                else if (game.type === 'PVE') winMsg = (winner === game.userSide) ? t('common:games.you_win') : t('common:games.you_lose');
                else winMsg = t('common:games.winner', { user: `<@${userId}>` });

                const lossTaunt = (game.type === 'PVE' && game.difficulty === 'nightmare' && winner === game.userSide)
                    ? `\n${taunts.getNightmareTaunt('loss', { playerCol: col })}`
                    : '';

                const container = new ContainerBuilder()
                    .setAccentColor(winner === 'tie' ? 0xFEE75C : 0x57F287)
                    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`# ${winner === 'tie' ? '🤝' : '🏆'} ${winMsg}${lossTaunt}`))
                    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
                    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${attachName}`).setDescription(t('commands:connect4.title'))))
                    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
                    .addActionRowComponents(buildGameComponents(gameId, t, game.board, false, true));

                return interaction.editReply({
                    components: [container],
                    files: [attachment],
                    flags: MessageFlags.IsComponentsV2
                });
            }

            game.turn = (game.turn === PLAYER_1) ? PLAYER_2 : PLAYER_1;

            if (game.type === 'PVE') {
                const thinkingContainer = new ContainerBuilder()
                    .setAccentColor(0x5865F2)
                    .addSectionComponents(
                        new SectionBuilder()
                            .addTextDisplayComponents(
                                new TextDisplayBuilder().setContent(`## ${e.discord_orbs} ${t('commands:connect4.title')}`),
                                new TextDisplayBuilder().setContent(`-# ${e.loading} ${t('commands:connect4.ai_thinking')}`)
                            ).setButtonAccessory(buildForfeitButton(gameId, t, true))
                    )
                    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
                    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${game.lastInfo?.attachmentName}`).setDescription(t('commands:connect4.title'))))
                    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
                    .addActionRowComponents(buildGameComponents(gameId, t, game.board, true));

                await interaction.update({
                    components: [thinkingContainer],
                    flags: MessageFlags.IsComponentsV2
                });

                const buffer = await renderBoardAsync(game.board, game.colors, lastMove, gameId);
                logger.debug(`[Connect4] Generated move board buffer, size: ${buffer.length} bytes`);
                const attachName1 = `connect4_${Date.now()}_${Math.random().toString(36).slice(2)}.gif`;
                game.lastInfo.attachmentName = attachName1;
                const attachment = new AttachmentBuilder(buffer, { name: attachName1 });

                const container = new ContainerBuilder()
                    .setAccentColor(0x5865F2)
                    .addSectionComponents(
                        new SectionBuilder()
                            .addTextDisplayComponents(
                                new TextDisplayBuilder().setContent(`## ${e.discord_orbs} ${t('commands:connect4.title')}`),
                                new TextDisplayBuilder().setContent(`-# ${e.loading} ${t('commands:connect4.ai_thinking')}`)
                            ).setButtonAccessory(buildForfeitButton(gameId, t, true))
                    )
                    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
                    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${attachName1}`).setDescription(t('commands:connect4.title'))))
                    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
                    .addActionRowComponents(buildGameComponents(gameId, t, game.board, true));

                await interaction.editReply({
                    components: [container],
                    files: [attachment],
                    flags: MessageFlags.IsComponentsV2
                });

                await funcs.sleep(100);
                const aiCol = await connect4AI.getAIMoveAsync(game.board, game.difficulty || 'hard');
                const aiRow = connect4AI.dropPiece(game.board, aiCol, game.turn);
                const aiMove = { col: aiCol, row: aiRow, player: game.turn };

                let aiWinner = null;
                if (connect4AI.checkWin(game.board, game.turn)) {
                    aiWinner = game.turn;
                } else if (connect4AI.getValidMoves(game.board).length === 0) {
                    aiWinner = 'tie';
                }

                if (aiWinner) {
                    removeGame(gameId);
                    if (aiWinner !== 'tie') {
                        connect4AI.recordGameResult(AI);
                        updateConnect4Streaks(null, game.challengerId);
                    }

                    const aiBuffer = await renderBoardAsync(game.board, game.colors, aiMove, gameId);
                    const attachName2 = `connect4_${Date.now()}_${Math.random().toString(36).slice(2)}.gif`;
                    const aiAttach = new AttachmentBuilder(aiBuffer, { name: attachName2 });
                    let winMsg = (aiWinner === 'tie') ? t('common:games.tie') : t('common:games.you_lose');
                    const winTaunt = (game.difficulty === 'nightmare' && aiWinner !== 'tie') ? `\n${taunts.getNightmareTaunt('win', { aiCol })}` : '';

                    const finalContainer = new ContainerBuilder()
                        .setAccentColor(aiWinner === 'tie' ? 0xFEE75C : 0xED4245)
                        .addTextDisplayComponents(new TextDisplayBuilder().setContent(`# ${aiWinner === 'tie' ? '🤝' : '🪦'} ${winMsg}${winTaunt}`))
                        .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
                        .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${attachName2}`).setDescription(t('commands:connect4.title'))))
                        .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
                        .addActionRowComponents(buildGameComponents(gameId, t, game.board, false, true));

                    return interaction.editReply({
                        components: [finalContainer],
                        files: [aiAttach],
                        flags: MessageFlags.IsComponentsV2
                    });
                }

                game.turn = game.userSide;
                const finalBuffer = await renderBoardAsync(game.board, game.colors, aiMove, gameId);
                const attachName3 = `connect4_${Date.now()}_${Math.random().toString(36).slice(2)}.gif`;
                game.lastInfo.attachmentName = attachName3;
                const finalAttach = new AttachmentBuilder(finalBuffer, { name: attachName3 });

                const diffName = t(`commands:connect4.difficulty_${game.difficulty || 'hard'}`);
                const moveCtx = game.difficulty === 'nightmare' ? connect4AI.analyzeMoveContext(game.board, aiCol, col) : null;
                const turnTaunt = moveCtx ? `\n${taunts.getNightmareTaunt('turn', moveCtx)}` : '';
                const streakBadge = getStreakBadge(game.playerStreaks?.[game.userSide]);
                const userContainer = new ContainerBuilder()
                    .setAccentColor(game.difficulty === 'nightmare' ? 0x9D00FF : 0x5865F2)
                    .addSectionComponents(
                        new SectionBuilder()
                            .addTextDisplayComponents(
                                new TextDisplayBuilder().setContent(`## ${e.discord_orbs} ${t('commands:connect4.title')}${streakBadge}`),
                                new TextDisplayBuilder().setContent(`${t('commands:connect4.game_vs_ai_diff', {
                                    difficulty: diffName,
                                    playerColor: game.colors.p1.emoji,
                                    aiColor: game.colors.p2.emoji
                                })}${turnTaunt}`)
                            ).setButtonAccessory(buildForfeitButton(gameId, t))
                    )
                    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
                    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${attachName3}`).setDescription(t('commands:connect4.title'))))
                    .addTextDisplayComponents(new TextDisplayBuilder().setContent(t('common:games.turn_yours')))
                    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
                    .addActionRowComponents(buildGameComponents(gameId, t, game.board));

                return interaction.editReply({
                    components: [userContainer],
                    files: [finalAttach],
                    flags: MessageFlags.IsComponentsV2
                });
            } else {
                const nextUser = (game.turn === PLAYER_1) ? game.challengerId : game.opponentId;

                const waitingContainer = new ContainerBuilder()
                    .setAccentColor(0x5865F2)
                    .addSectionComponents(
                        new SectionBuilder()
                            .addTextDisplayComponents(
                                new TextDisplayBuilder().setContent(`## ${e.discord_orbs} ${t('commands:connect4.title')}`),
                                new TextDisplayBuilder().setContent(`-# ${game.colors.p1.emoji} <@${game.challengerId}> vs ${game.colors.p2.emoji} <@${game.opponentId}>`)
                            ).setButtonAccessory(buildForfeitButton(gameId, t))
                    )
                    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
                    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${game.lastInfo?.attachmentName}`).setDescription(t('commands:connect4.title'))))
                    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`${e.loading} ${t('common:games.waiting_for', { user: `<@${nextUser}>` })}`))
                    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
                    .addActionRowComponents(buildGameComponents(gameId, t, game.board, false, true));

                await interaction.update({
                    components: [new TextDisplayBuilder().setContent(`<@${game.challengerId}> <@${game.opponentId}>`), waitingContainer],
                    flags: MessageFlags.IsComponentsV2
                });

                const buffer = await renderBoardAsync(game.board, game.colors, lastMove, gameId);
                logger.debug(`[Connect4] Generated PvP move board buffer, size: ${buffer.length} bytes`);
                const attachName4 = `connect4_${Date.now()}_${Math.random().toString(36).slice(2)}.gif`;
                game.lastInfo.attachmentName = attachName4;
                const attachment = new AttachmentBuilder(buffer, { name: attachName4 });

                const container = new ContainerBuilder()
                    .setAccentColor(0x5865F2)
                    .addSectionComponents(
                        new SectionBuilder()
                            .addTextDisplayComponents(
                                new TextDisplayBuilder().setContent(`## ${e.discord_orbs} ${t('commands:connect4.title')}`),
                                new TextDisplayBuilder().setContent(`-# ${game.colors.p1.emoji} <@${game.challengerId}> vs ${game.colors.p2.emoji} <@${game.opponentId}>`)
                            ).setButtonAccessory(buildForfeitButton(gameId, t))
                    )
                    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
                    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${attachName4}`).setDescription(t('commands:connect4.title'))))
                    .addTextDisplayComponents(new TextDisplayBuilder().setContent(t('common:games.turn_user', { user: `<@${nextUser}>` })))
                    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
                    .addActionRowComponents(buildGameComponents(gameId, t, game.board));

                return interaction.editReply({
                    components: [new TextDisplayBuilder().setContent(`<@${game.challengerId}> <@${game.opponentId}>`), container],
                    files: [attachment],
                    flags: MessageFlags.IsComponentsV2
                });
            }
        }
    },
    help: {
        name: "connect4",
        description: "Play Connect 4",
        category: "Games",
        permissions: [],
        botPermissions: [],
        created: 1766066848
    }
};

// contributors: @relentiousdragon
