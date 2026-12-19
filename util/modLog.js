
const { WebhookClient, EmbedBuilder, AttachmentBuilder, ChannelType } = require('discord.js');
const { Server } = require('../schemas/servers.js');
const logger = require('../logger.js');
const { i18n } = require('../util/i18n.js');
const { settings } = require('../util/settingsModule.js');
const funcs = require("../util/functions.js");

const WE = {
    add: "<:add:1442938199524769902>",
    ban: "<:ban:1442932975544307732>",
    channel: "<:channel:1446165448105132113>",
    discord: "<:discord:1445406166015279145>",
    emote: "<:emote:1446165501092036741>",
    forum: "<:forum:1446165529462181898>",
    invite: "<:invite:1446165389099798729>",
    join: "<:join:1442933171099275377>",
    leave: "<:leave:1442933112370761759>",
    locked: "<:locked_channel:1446165267859374140>",
    settings: "<:settings:1446165879388901530>",
    stage: "<:stage:1446165573171155025>",
    trash: "<:trash:1446165645967491292>",
    voice: "<:voice_channel:1446165331839025334>",
    warn: "⚠️",
    role: "<:role:1446165389099798729>"
};


function formatUser(user, includeId = true) {
    if (!user) return "Unknown";
    if (typeof user === "string") {
        if (/^\d+$/.test(user)) {
            return `<@${user}> (${user})`;
        }
        return user;
    }
    const id = user.id || user.user?.id || user.userID;
    if (id) {
        return `<@${id}> (${id})`;
    }
    return user.tag || user.username || user.displayName || "Unknown";
}

function formatMentionUser(user, includeId = true) {
    if (!user) return "Unknown";
    let id = null;
    let tag = "Unknown";
    if (typeof user === "string") {
        if (/^\d+$/.test(user)) {
            id = user;
            tag = user;
        } else {
            return user;
        }
    } else {
        id = user.id || user.user?.id || user.userID;
        tag = user.tag || user.user?.tag || user.username || user.user?.username || user.displayName || (id ? String(id) : "Unknown");
    }

    if (id) {
        return `<@${id}> (${id})`;
    }
    return tag;
}

function formatChannel(channel, guildId = null) {
    if (!channel) return "Unknown";
    const id = channel.id || (typeof channel === "string" && /^\d+$/.test(channel) ? channel : null);
    const name = channel.name || (id ? id : "channel");
    const gId = guildId || channel.guildId || channel.guild?.id;
    if (id) {
        const url = gId ? `https://discord.com/channels/${gId}/${id}` : `https://discord.com/channels/@me/${id}`;
        return `[#${name}](${url}) (${id})`;
    }
    return typeof channel === "string" ? channel : `#${name}`;
}

function getServerAvatarURL(bot, guild, size = 2048) {
    if (!guild) return bot.user.displayAvatarURL({ size });
    const botMember = guild.members.me;
    if (botMember?.avatar) {
        return botMember.displayAvatarURL({ size });
    }
    return bot.user.displayAvatarURL({ size });
}

const EVENT_TO_LOG_GROUP = {
    'messageDelete': 'messages',
    'messageDeleteBulk': 'messages',
    'messageEdit': 'messages',
    'memberJoin': 'members',
    'memberLeave': 'members',
    'memberRoleAdd': 'members',
    'memberRoleRemove': 'members',
    'memberNicknameChange': 'members',
    'memberBan': 'moderation',
    'memberUnban': 'moderation',
    'memberKick': 'moderation',
    'memberTimeout': 'moderation',
    'memberTimeoutRemove': 'moderation',
    'memberWarn': 'moderation',
    'botDetectionAlert': 'moderation',
    'botDetectionTimeout': 'moderation',
    'botDetectionKick': 'moderation',
    'altDetectionAlert': 'moderation',
    'altDetectionTimeout': 'moderation',
    'channelCreate': 'channels',
    'channelUpdate': 'channels',
    'channelDelete': 'channels',
    'channelLock': 'moderation',
    'channelUnlock': 'moderation',
    'emojiCreate': 'expressions',
    'emojiUpdate': 'expressions',
    'emojiDelete': 'expressions',
    'stickerCreate': 'expressions',
    'stickerUpdate': 'expressions',
    'stickerDelete': 'expressions',
    'inviteCreate': 'invites',
    'inviteDelete': 'invites',
    'roleCreate': 'roles',
    'roleUpdate': 'roles',
    'roleDelete': 'roles',
    'channelHierarchyUpdate': 'channels',
    'roleHierarchyUpdate': 'roles',
    'threadDelete': 'channels',
    'threadUpdate': 'channels',
    'warnConfigUpdate': 'moderation',
    'guildIconUpdate': 'expressions',
    'guildBannerUpdate': 'expressions',
    'guildNameUpdate': 'expressions',
    'guildDescriptionUpdate': 'expressions',
    'guildVanityURLUpdate': 'expressions',
    'guildVerificationLevelUpdate': 'moderation',
    'guildLocaleUpdate': 'moderation'
};

const PRIORITY = {
    HIGH: 1,
    MEDIUM: 2,
    LOW: 3
};

const EVENT_PRIORITY = {
    'memberBan': PRIORITY.HIGH,
    'memberUnban': PRIORITY.HIGH,
    'memberKick': PRIORITY.HIGH,
    'memberTimeout': PRIORITY.HIGH,
    'memberTimeoutRemove': PRIORITY.HIGH,
    'memberWarn': PRIORITY.HIGH,
    'botDetectionAlert': PRIORITY.HIGH,
    'botDetectionTimeout': PRIORITY.HIGH,
    'botDetectionKick': PRIORITY.HIGH,
    'altDetectionAlert': PRIORITY.HIGH,
    'altDetectionTimeout': PRIORITY.HIGH,
    'messageDelete': PRIORITY.MEDIUM,
    'messageDeleteBulk': PRIORITY.HIGH,
    'messageEdit': PRIORITY.MEDIUM,
    'channelCreate': PRIORITY.MEDIUM,
    'channelUpdate': PRIORITY.MEDIUM,
    'channelDelete': PRIORITY.MEDIUM,
    'channelLock': PRIORITY.HIGH,
    'channelUnlock': PRIORITY.HIGH,
    'roleCreate': PRIORITY.MEDIUM,
    'roleUpdate': PRIORITY.MEDIUM,
    'roleDelete': PRIORITY.MEDIUM,
    'memberRoleAdd': PRIORITY.MEDIUM,
    'memberRoleRemove': PRIORITY.MEDIUM,
    'memberNicknameChange': PRIORITY.MEDIUM,
    'channelHierarchyUpdate': PRIORITY.MEDIUM,
    'roleHierarchyUpdate': PRIORITY.MEDIUM,
    'threadDelete': PRIORITY.MEDIUM,
    'threadUpdate': PRIORITY.MEDIUM,
    'memberJoin': PRIORITY.LOW,
    'memberLeave': PRIORITY.LOW,
    'inviteCreate': PRIORITY.LOW,
    'inviteDelete': PRIORITY.LOW,
    'emojiCreate': PRIORITY.LOW,
    'emojiUpdate': PRIORITY.LOW,
    'emojiDelete': PRIORITY.LOW,
    'stickerCreate': PRIORITY.LOW,
    'stickerUpdate': PRIORITY.LOW,
    'stickerDelete': PRIORITY.LOW,
    'warnConfigUpdate': PRIORITY.MEDIUM,
    'guildIconUpdate': PRIORITY.LOW,
    'guildBannerUpdate': PRIORITY.LOW,
    'guildNameUpdate': PRIORITY.LOW,
    'guildDescriptionUpdate': PRIORITY.LOW,
    'guildVanityURLUpdate': PRIORITY.LOW,
    'guildVerificationLevelUpdate': PRIORITY.MEDIUM,
    'guildLocaleUpdate': PRIORITY.LOW
};

const BATCHABLE_EVENTS = [
    'memberJoin', 'memberLeave', 'memberKick', 'memberBan', 'memberUnban',
    'roleDelete', 'roleCreate', 'memberTimeout', 'memberTimeoutRemove', 'memberWarn',
    'channelCreate', 'channelDelete', 'channelUpdate',
    'roleHierarchyUpdate', 'channelHierarchyUpdate', 'messageDelete', 'messageDeleteBulk'
];

const QUEUE_CONFIG = {
    BATCH_WINDOW_MS: 1650,
    BATCH_WINDOW_MS_MSG: 2750,
    DEBOUNCE_MS: 250,
    BATCH_THRESHOLD: 3,
    MAX_QUEUE_SIZE: 100,
    BASE_RETRY_DELAY: 1000,
    MAX_RETRY_DELAY: 60000,
    BATCH_SIZE: 10
};

const logQueues = new Map();
const messageDeleteLogWaiters = new Map();

const banProcessedCache = new Map();

function addToBanCache(guildId, userId) {
    const key = `${guildId}:${userId}`;
    const timestamp = Date.now();
    banProcessedCache.set(key, timestamp);

    setTimeout(() => {
        if (banProcessedCache.get(key) === timestamp) {
            banProcessedCache.delete(key);
        }
    }, 10000);
}

function isInBanCache(guildId, userId) {
    const key = `${guildId}:${userId}`;
    const timestamp = banProcessedCache.get(key);
    if (!timestamp) return false;

    if (Date.now() - timestamp < 10000) {
        return true;
    }

    banProcessedCache.delete(key);
    return false;
}

function getQueue(guildId, webhookKey) {
    if (!logQueues.has(guildId)) {
        logQueues.set(guildId, new Map());
    }
    const guildQueues = logQueues.get(guildId);

    if (!guildQueues.has(webhookKey)) {
        guildQueues.set(webhookKey, {
            queue: [],
            batchTimeout: null,
            retryAfter: 0,
            retryCount: 0,
            processing: false,
            lastEventTimes: new Map()
        });
    }
    return guildQueues.get(webhookKey);
}

function enqueueLog(guildId, webhookKey, logEntry) {
    if (logEntry.eventType === 'memberBan') {
        const userId = logEntry.data.user.id;
        if (isInBanCache(guildId, userId)) {
            if (settings.debug === 'true' || settings.debug === true) {
                logger.debug(`[ModLog] Skipping duplicate ban event for user ${userId}`);
            }
            return;
        }
        addToBanCache(guildId, userId);
    }

    if (settings.debug === 'true' || settings.debug === true) {
        logger.debug(`[ModLog] Enqueuing event ${logEntry.eventType} for guild ${guildId}`);
    }
    const queueData = getQueue(guildId, webhookKey);
    const { eventType } = logEntry;
    const now = Date.now();

    if (eventType === 'messageDelete') {
        const pendingMessageDelete = queueData.queue.find(e =>
            e.eventType === 'messageDelete' &&
            e.batchable &&
            (now - e.timestamp) < QUEUE_CONFIG.BATCH_WINDOW_MS_MSG
        );

        if (pendingMessageDelete) {
            pendingMessageDelete.batchCount = (pendingMessageDelete.batchCount || 1) + 1;
            pendingMessageDelete.batchData.push(logEntry.data);

            pendingMessageDelete.timestamp = now;

            if (settings.debug === 'true' || settings.debug === true) {
                logger.debug(`[ModLog] Merged message delete into existing batch (count: ${pendingMessageDelete.batchCount})`);
            }
            return;
        }
    }

    if (logEntry.dedupKey) {
        const lastDedup = queueData.lastEventTimes.get(logEntry.dedupKey);

        const existingEntry = queueData.queue.find(e => e.dedupKey === logEntry.dedupKey);

        if (existingEntry) {

            if (logEntry.data.moderator && !existingEntry.data.moderator) {
                existingEntry.data.moderator = logEntry.data.moderator;
            }

            if (logEntry.data.reason && !existingEntry.data.reason) {
                existingEntry.data.reason = logEntry.data.reason;
            }

            if (logEntry.data.member && !existingEntry.data.member) {
                existingEntry.data.member = logEntry.data.member;
            } else if (logEntry.data.member?.joinedTimestamp && !existingEntry.data.member?.joinedTimestamp) {
                if (existingEntry.data.member) {
                    existingEntry.data.member.joinedTimestamp = logEntry.data.member.joinedTimestamp;
                }
            }

            if (settings.debug === 'true' || settings.debug === true) {
                logger.debug(`[ModLog] Merged event ${logEntry.eventType} (dedupKey: ${logEntry.dedupKey})`);
            }
            return;
        }

        if (lastDedup && (now - lastDedup) < QUEUE_CONFIG.DEBOUNCE_MS) {
            if (settings.debug === 'true' || settings.debug === true) {
                logger.debug(`[ModLog] Debounced event ${logEntry.eventType} (dedupKey: ${logEntry.dedupKey})`);
            }
            return;
        }

        queueData.lastEventTimes.set(logEntry.dedupKey, now);
    }

    const lastTime = queueData.lastEventTimes.get(eventType);
    if (lastTime && (now - lastTime) < QUEUE_CONFIG.DEBOUNCE_MS) {
        const existingIdx = queueData.queue.findIndex(
            e => e.eventType === eventType && e.batchable
        );
        if (existingIdx !== -1 && BATCHABLE_EVENTS.includes(eventType)) {

            queueData.queue[existingIdx].batchCount =
                (queueData.queue[existingIdx].batchCount || 1) + 1;
            queueData.queue[existingIdx].batchData.push(logEntry.data);
            return;
        }
    }
    queueData.lastEventTimes.set(eventType, now);

    if (eventType === 'roleDelete' && logEntry.data.role?.tags?.botId) {
        const botId = logEntry.data.role.tags.botId;
        const kickBanEntry = queueData.queue.find(e =>
            (e.eventType === 'memberKick' || e.eventType === 'memberBan') &&
            e.data.user.id === botId
        );

        if (kickBanEntry) {
            const t = logEntry.t;
            const extraField = {
                name: t('modlog:auto_role_delete'),
                value: logEntry.data.role.name,
                inline: true
            };

            if (kickBanEntry.embedsToSend && kickBanEntry.embedsToSend.length > 0) {
                kickBanEntry.embedsToSend[0].addFields(extraField);
                return;
            }
        }
    }

    if (eventType === 'roleCreate') {
        let joinEntry = null;

        if (logEntry.data.role?.tags?.botId) {
            const botId = logEntry.data.role.tags.botId;
            joinEntry = queueData.queue.find(e =>
                e.eventType === 'memberJoin' &&
                e.data.member.id === botId
            );
        }

        if (!joinEntry && logEntry.data.role?.name) {
            joinEntry = queueData.queue.find(e =>
                e.eventType === 'memberJoin' &&
                e.data.member?.user?.bot &&
                (e.data.member.user.username.toLowerCase() === logEntry.data.role.name.toLowerCase())
            );
        }

        if (joinEntry) {
            const t = logEntry.t;
            const extraField = {
                name: t('modlog:auto_role_create'),
                value: logEntry.data.role.name,
                inline: true
            };

            if (joinEntry.embedsToSend && joinEntry.embedsToSend.length > 0) {
                joinEntry.embedsToSend[0].addFields(extraField);
                return;
            }
        }
    }

    if (eventType === 'memberBan' || eventType === 'memberKick') {
        const userId = logEntry.data.user.id;

        if (logEntry.data.user.bot) {
            const roleDeleteIndex = queueData.queue.findIndex(e =>
                e.eventType === 'roleDelete' &&
                e.data.role?.tags?.botId === userId
            );
            if (roleDeleteIndex !== -1) {
                const roleDeleteEvent = queueData.queue[roleDeleteIndex];
                const t = logEntry.t;
                const extraField = {
                    name: t('modlog:auto_role_delete'),
                    value: roleDeleteEvent.data.role.name,
                    inline: true
                };
                if (logEntry.embedsToSend && logEntry.embedsToSend.length > 0) {
                    logEntry.embedsToSend[0].addFields(extraField);
                }
                queueData.queue.splice(roleDeleteIndex, 1);
            }
        }

        const leaveIndex = queueData.queue.findIndex(e =>
            e.eventType === 'memberLeave' &&
            (e.data.user?.id === userId || e.data.member?.user?.id === userId)
        );

        if (leaveIndex !== -1) {
            const leaveEvent = queueData.queue[leaveIndex];
            const timeDiff = now - leaveEvent.timestamp;

            if (timeDiff < 3000) {
                if (leaveEvent.data.member) {
                    logEntry.data.member = leaveEvent.data.member;

                    if (logEntry.embedsToSend && logEntry.embedsToSend.length > 0) {
                        const embed = logEntry.embedsToSend[0];
                        const t = logEntry.t;
                        if (leaveEvent.data.member.joinedTimestamp) {
                            const timeString = `<t:${Math.floor(leaveEvent.data.member.joinedTimestamp / 1000)}:R>`;
                            const existingField = embed.data.fields?.find(f => f.name === t('modlog:joined'));
                            if (!existingField) {
                                embed.addFields({
                                    name: t('modlog:joined'),
                                    value: timeString,
                                    inline: true
                                });
                            }
                        }
                    }
                }

                queueData.queue.splice(leaveIndex, 1);

                if (settings.debug === 'true' || settings.debug === true) {
                    logger.debug(`[ModLog] Merged leave into ${eventType} for user ${userId} (time diff: ${timeDiff}ms)`);
                }
            } else {
                if (settings.debug === 'true' || settings.debug === true) {
                    logger.debug(`[ModLog] NOT merging leave into ${eventType} for user ${userId} (time diff too large: ${timeDiff}ms)`);
                }
            }
        }
    }

    if (eventType === 'memberLeave') {
        const userId = logEntry.data.user?.id || logEntry.data.member?.user?.id;
        if (userId) {
            const banKickEntry = queueData.queue.find(e =>
                (e.eventType === 'memberBan' || e.eventType === 'memberKick') &&
                e.data.user.id === userId
            );

            if (banKickEntry) {
                if (!banKickEntry.data.member && logEntry.data.member) {
                    banKickEntry.data.member = logEntry.data.member;

                    if (banKickEntry.embedsToSend && banKickEntry.embedsToSend.length > 0) {
                        const embed = banKickEntry.embedsToSend[0];
                        const t = banKickEntry.t;
                        if (logEntry.data.member.joinedTimestamp) {
                            const timeString = `<t:${Math.floor(logEntry.data.member.joinedTimestamp / 1000)}:R>`;
                            const existingField = embed.data.fields?.find(f => f.name === t('modlog:joined'));
                            if (!existingField) {
                                embed.addFields({
                                    name: t('modlog:joined'),
                                    value: timeString,
                                    inline: true
                                });
                            }
                        }
                    }
                }

                return;
            }
        }
    }

    if (eventType === 'memberJoin' && logEntry.data.member?.user?.bot) {
        const botId = logEntry.data.member.id;
        const botUsername = logEntry.data.member.user.username;

        let roleCreateIndex = -1;

        roleCreateIndex = queueData.queue.findIndex(e =>
            e.eventType === 'roleCreate' &&
            e.data.role?.tags?.botId === botId
        );

        if (roleCreateIndex === -1) {
            roleCreateIndex = queueData.queue.findIndex(e =>
                e.eventType === 'roleCreate' &&
                e.data.role?.name &&
                (e.data.role.name.toLowerCase() === botUsername.toLowerCase())
            );
        }

        if (roleCreateIndex !== -1) {
            const roleCreateEvent = queueData.queue[roleCreateIndex];
            const t = logEntry.t;
            const extraField = {
                name: t('modlog:auto_role_create'),
                value: roleCreateEvent.data.role.name,
                inline: true
            };
            if (logEntry.embedsToSend && logEntry.embedsToSend.length > 0) {
                logEntry.embedsToSend[0].addFields(extraField);
            }
            queueData.queue.splice(roleCreateIndex, 1);
        }
    }

    const priority = EVENT_PRIORITY[eventType] || PRIORITY.MEDIUM;
    const entry = {
        ...logEntry,
        priority,
        timestamp: now,
        batchable: BATCHABLE_EVENTS.includes(eventType),
        batchCount: 1,
        batchData: [logEntry.data]
    };

    const insertIdx = queueData.queue.findIndex(e => e.priority > priority);
    if (insertIdx === -1) {
        queueData.queue.push(entry);
    } else {
        queueData.queue.splice(insertIdx, 0, entry);
    }

    while (queueData.queue.length > QUEUE_CONFIG.MAX_QUEUE_SIZE) {
        queueData.queue.pop();
    }

    if (!queueData.batchTimeout && !queueData.processing) {
        queueData.batchTimeout = setTimeout(() => {
            flushQueue(guildId, webhookKey);
        }, (logEntry.eventType === 'messageDelete' ? QUEUE_CONFIG.BATCH_WINDOW_MS_MSG : QUEUE_CONFIG.BATCH_WINDOW_MS));
    }
}

async function flushQueue(guildId, webhookKey) {
    const queueData = getQueue(guildId, webhookKey);

    if (queueData.batchTimeout) {
        clearTimeout(queueData.batchTimeout);
        queueData.batchTimeout = null;
    }

    if (queueData.queue.length === 0 || queueData.processing) {
        return;
    }

    if (queueData.retryAfter > Date.now()) {
        queueData.batchTimeout = setTimeout(() => {
            flushQueue(guildId, webhookKey);
        }, queueData.retryAfter - Date.now());
        return;
    }

    queueData.processing = true;

    try {
        const toProcess = queueData.queue.splice(0, QUEUE_CONFIG.BATCH_SIZE);

        if (settings.debug === 'true' || settings.debug === true) {
            logger.debug(`[ModLog] Flushing queue for ${guildId}, ${toProcess.length} items.`);
        }

        queueData.lastFlush = Date.now();

        const batchedGroups = new Map();
        const individual = [];

        for (const entry of toProcess) {
            if (entry.batchable && BATCHABLE_EVENTS.includes(entry.eventType)) {
                const key = entry.eventType;
                if (!batchedGroups.has(key)) {
                    batchedGroups.set(key, {
                        baseEntry: entry,
                        count: entry.batchCount || 1,
                        data: [...(entry.batchData || [entry.data])],
                        timestamps: [entry.timestamp]
                    });
                } else {
                    const group = batchedGroups.get(key);
                    group.count += (entry.batchCount || 1);
                    group.data.push(...(entry.batchData || [entry.data]));
                    group.timestamps.push(entry.timestamp);
                }
            } else {
                individual.push(entry);
            }
        }

        for (const [eventType, group] of batchedGroups) {
            if (eventType === 'messageDelete' && group.count > 2) {
                const combinedEntry = {
                    ...group.baseEntry,
                    batchCount: group.count,
                    batchData: group.data
                };

                try {
                    await sendBatchedLog(combinedEntry);
                    queueData.retryCount = 0;
                } catch (error) {
                    await handleSendError(error, guildId, webhookKey, combinedEntry);
                }
            }
            else if ((eventType === 'memberBan' || eventType === 'memberKick') && group.count > 1) {
                const timeRange = Math.max(...group.timestamps) - Math.min(...group.timestamps);

                if (timeRange < 3000) {
                    const combinedEntry = {
                        ...group.baseEntry,
                        batchCount: group.count,
                        batchData: group.data
                    };

                    try {
                        await sendBatchedLog(combinedEntry);
                        queueData.retryCount = 0;
                    } catch (error) {
                        await handleSendError(error, guildId, webhookKey, combinedEntry);
                    }
                } else {
                    for (let i = 0; i < group.data.length; i++) {
                        const singleEntry = {
                            ...group.baseEntry,
                            data: group.data[i],
                            embedsToSend: [group.baseEntry.embedsToSend?.[i] || group.baseEntry.embedsToSend?.[0]]
                        };

                        try {
                            await sendIndividualLog(singleEntry);
                            queueData.retryCount = 0;
                        } catch (error) {
                            await handleSendError(error, guildId, webhookKey, singleEntry);
                        }
                    }
                }
            }
            else if (group.count > 1) {
                const combinedEntry = {
                    ...group.baseEntry,
                    batchCount: group.count,
                    batchData: group.data
                };

                try {
                    await sendBatchedLog(combinedEntry);
                    queueData.retryCount = 0;
                } catch (error) {
                    await handleSendError(error, guildId, webhookKey, combinedEntry);
                }
            } else {
                try {
                    await sendIndividualLog(group.baseEntry);
                    queueData.retryCount = 0;
                } catch (error) {
                    await handleSendError(error, guildId, webhookKey, group.baseEntry);
                }
            }
        }
        for (const entry of individual) {
            try {
                await sendIndividualLog(entry);
                queueData.retryCount = 0;
            } catch (error) {
                await handleSendError(error, guildId, webhookKey, entry);
            }
        }
    } finally {
        queueData.processing = false;

        if (queueData.queue.length > 0 && !queueData.batchTimeout) {
            queueData.batchTimeout = setTimeout(() => {
                flushQueue(guildId, webhookKey);
            }, (queueData.queue[0]?.eventType === 'messageDelete' ? QUEUE_CONFIG.BATCH_WINDOW_MS_MSG : QUEUE_CONFIG.BATCH_WINDOW_MS));
        }
    }
}

async function handleSendError(error, guildId, webhookKey, entry) {
    const queueData = getQueue(guildId, webhookKey);

    if (error.status === 429 || error.httpStatus === 429) {
        const retryAfter = error.retryAfter || (error.retry_after * 1000) || QUEUE_CONFIG.BASE_RETRY_DELAY;
        queueData.retryAfter = Date.now() + retryAfter;
        queueData.retryCount++;

        queueData.queue.unshift(entry);

        const delay = Math.min(
            retryAfter * Math.pow(2, queueData.retryCount - 1),
            QUEUE_CONFIG.MAX_RETRY_DELAY
        );

        logger.warn(`[ModLog] Rate limited for guild ${guildId}, retrying in ${delay}ms`);

        if (queueData.batchTimeout) clearTimeout(queueData.batchTimeout);
        queueData.batchTimeout = setTimeout(() => {
            flushQueue(guildId, webhookKey);
        }, delay);
    } else {
        if (error.code === 10015 || error.message?.includes('Unknown Webhook')) {
            const [logGroup] = webhookKey.split(':');
            if (logGroup) {
                try {
                    logger.warn(`[ModLog] "Unknown Webhook" detected for guild ${guildId} (Group: ${logGroup}). Removing from DB.`);

                    await Server.findOneAndUpdate(
                        { serverID: guildId },
                        { $unset: { [`logs.${logGroup}`]: "" } }
                    );

                    logQueues.get(guildId)?.delete(webhookKey);
                } catch (dbError) {
                    logger.error(`[ModLog] Failed to remove invalid webhook from DB: ${dbError.message}`);
                }
            }
        }

        logger.error(`[ModLog] Error sending log: ${error.message}`);
    }
}

async function sendBatchedLog(entry) {
    const { webhookClient, bot, t, eventType, batchCount, batchData, guildId } = entry;

    if (settings.debug === 'true' || settings.debug === true) {
        logger.debug(`[ModLog] Sending batched log: ${eventType} (count: ${batchCount})`);
    }

    const embed = new EmbedBuilder()
        .setColor(getBatchColor(eventType))
        .setFooter({ text: "Waterfall", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    if (eventType === 'messageDelete') {
        embed.setTitle(`${WE.trash} ${batchCount} ${t('modlog:messages_deleted') || 'Messages Deleted'}`);

        const channelGroups = new Map();
        const userCounts = new Map();
        let dominantModerator = null;
        let maxModCount = 0;
        const modCounts = new Map();

        for (const data of batchData) {
            const channelId = data.message?.channel?.id || 'unknown';
            const channelName = data.message?.channel?.name || 'Unknown Channel';
            if (!channelGroups.has(channelId)) {
                channelGroups.set(channelId, {
                    name: channelName,
                    count: 0,
                    users: new Set(),
                    userObjects: new Map()
                });
            }
            const channelGroup = channelGroups.get(channelId);
            channelGroup.count++;

            if (data.message?.author) {
                const userId = data.message.author.id;
                channelGroup.users.add(userId);
                channelGroup.userObjects.set(userId, data.message.author);
                userCounts.set(userId, (userCounts.get(userId) || 0) + 1);
            }

            if (data.moderator) {
                const modId = data.moderator.id;
                const current = modCounts.get(modId) || { mod: data.moderator, count: 0 };
                current.count++;
                modCounts.set(modId, current);

                if (current.count > maxModCount) {
                    maxModCount = current.count;
                    dominantModerator = data.moderator;
                }
            }
        }

        const descriptionLines = [];

        for (const [channelId, group] of channelGroups) {
            let line = t('modlog:messages_deleted_in_channel', {
                count: group.count,
                channel: formatChannel({ id: channelId, name: group.name }, guildId)
            });

            if (group.users.size === 1) {
                const singleUser = group.userObjects.values().next().value;
                line += ` from ${formatMentionUser(singleUser)}`;
            } else if (group.users.size > 1) {
                line += ' ' + t('modlog:from_users', { count: group.users.size });
            }

            descriptionLines.push(line);
        }

        embed.setDescription(descriptionLines.join('\n'));

        if (userCounts.size === 1) {
            const singleUserId = userCounts.keys().next().value;
            const singleUser = batchData.find(d => d.message?.author?.id === singleUserId)?.message?.author;
            if (singleUser) {
                embed.addFields({
                    name: t('modlog:author') || 'Author',
                    value: formatMentionUser(singleUser),
                    inline: true
                });
            }
        }

        if (dominantModerator) {
            embed.addFields({
                name: t('modlog:moderator'),
                value: formatMentionUser(dominantModerator),
                inline: true
            });
        }

        if (channelGroups.size > 1) {
            embed.addFields({
                name: t('modlog:summary'),
                value: t('modlog:total_messages_deleted', { count: batchCount }),
                inline: true
            });
        }
    } else if (eventType === 'channelUpdate') {
        const descriptionLines = [];
        const MAX_LINE_LENGTH = 200;
        const MAX_DESC_LENGTH = 3500;
        let currentLength = 0;

        embed.setTitle(`${getBatchEmoji(eventType)} ${batchCount} ${getBatchTitle(eventType, t)}`);

        for (const data of batchData) {
            const channelName = data.newChannel?.name || 'Unknown Channel';
            let changeStrings = [];

            if (data.changes && Array.isArray(data.changes)) {
                for (const change of data.changes) {
                    let str = `${change.field}: ${change.old} ➔ ${change.new}`;
                    if (str.length > MAX_LINE_LENGTH) str = str.substring(0, MAX_LINE_LENGTH - 3) + '...';
                    changeStrings.push(str);
                }
            }

            let line = `• ${formatChannel(data.newChannel, guildId)}`;
            if (changeStrings.length > 0) line += ' - ' + changeStrings.join(', ');

            if (currentLength + line.length > MAX_DESC_LENGTH) {
                descriptionLines.push(`**+ ${batchData.length - descriptionLines.length} others...**`);
                break;
            }

            descriptionLines.push(line);
            currentLength += line.length + 1;
        }

        embed.setDescription(descriptionLines.join('\n'));

        const mod = batchData.find(d => d.moderator)?.moderator;
        if (mod) {
            embed.addFields({
                name: t('modlog:moderator') || 'Moderator',
                value: formatUser(mod),
                inline: true
            });
        }

        if (batchData.length > 1) {
            embed.addFields({
                name: t('modlog:summary') || 'Summary',
                value: `${batchData.length} channels updated`,
                inline: true
            });
        }
    } else {
        embed.setTitle(`${getBatchEmoji(eventType)} ${batchCount} ${getBatchTitle(eventType, t)}`);

        const modCounts = new Map();
        let dominantModerator = null;
        let maxModCount = 0;

        const reasonCounts = new Map();
        let dominantReason = null;
        let maxReasonCount = 0;

        for (const data of batchData) {
            if (data.moderator) {
                const modId = data.moderator.id;
                const current = modCounts.get(modId) || { mod: data.moderator, count: 0 };
                current.count++;
                modCounts.set(modId, current);

                if (current.count > maxModCount) {
                    maxModCount = current.count;
                    dominantModerator = data.moderator;
                }
            }

            if (data.reason) {
                const r = data.reason;
                const current = reasonCounts.get(r) || 0;
                reasonCounts.set(r, current + 1);

                if (current + 1 > maxReasonCount) {
                    maxReasonCount = current + 1;
                    dominantReason = r;
                }
            }
        }

        const summaryLines = [];
        let currentLength = 0;
        const MAX_DESC_LENGTH = 3500;
        let itemsShown = 0;

        for (let i = 0; i < batchData.length; i++) {
            const data = batchData[i];
            let line = '• Unknown';
            if (data.user) line = `• ${formatUser(data.user, false)}`;
            else if (data.member?.user) line = `• ${formatUser(data.member.user, false)}`;
            else if (data.role) line = `• ${data.role.name}`;
            else if (data.channel) line = `• ${formatChannel(data.channel, guildId)}`;
            else if (data.message?.author) line = `• ${formatMentionUser(data.message.author, false)}`;
            if ((eventType === 'memberBan' || eventType === 'memberKick') && data.warnCount > 0) {
                line += ` — ${t('modlog:warn_count')}: ${data.warnCount}`;
            }

            if (currentLength + line.length + 50 > MAX_DESC_LENGTH) {
                summaryLines.push(`**+ ${batchData.length - itemsShown} others...**`);
                break;
            }

            summaryLines.push(line);
            currentLength += line.length + 1;
            itemsShown++;
        }

        embed.setDescription(summaryLines.join('\n'));

        if (dominantModerator) {
            embed.addFields({
                name: t('modlog:moderator'),
                value: formatUser(dominantModerator),
                inline: true
            });
        }

        if (dominantReason) {
            embed.addFields({
                name: t('modlog:reason'),
                value: dominantReason,
                inline: true
            });
        }
    }

    const sentMessage = await webhookClient.send({
        embeds: [embed],
        username: 'Waterfall',
        avatarURL: getServerAvatarURL(bot, bot.guilds.cache.get(guildId))
    });
    if (eventType === 'messageDelete') {
        resolveMessageDeleteLogWaiters(guildId, batchData, sentMessage);
    }
}

async function sendIndividualLog(entry) {
    const { webhookClient, bot, embedsToSend, filesToSend, extraPayloads, eventType, guildId } = entry;

    if (settings.debug === 'true' || settings.debug === true) {
        const messageId = entry.data?.message?.id;
        logger.debug(`[ModLog] SENDING individual ${eventType} for message ${messageId} to webhook`);
    }

    try {
        const sentMessage = await webhookClient.send({
            embeds: embedsToSend,
            files: filesToSend || [],
            username: 'Waterfall',
            avatarURL: getServerAvatarURL(bot, bot.guilds.cache.get(guildId))
        });
        if (eventType === 'messageDelete') {
            resolveMessageDeleteLogWaiters(guildId, [entry.data], sentMessage);
        }

        if (settings.debug === 'true' || settings.debug === true) {
            logger.debug(`[ModLog] SUCCESS sent ${eventType} for message ${entry.data?.message?.id}`);
        }
    } catch (error) {
        logger.error(`[ModLog] FAILED to send ${eventType}: ${error.message}`);
        throw error;
    }
}

function getBatchTitle(eventType, t) {
    const titles = {
        'memberJoin': t('modlog:members_joined') || 'Members Joined',
        'memberLeave': t('modlog:members_left') || 'Members Left',
        'memberKick': t('modlog:members_kicked') || 'Members Kicked',
        'memberBan': t('modlog:members_banned') || 'Members Banned',
        'memberUnban': t('modlog:members_unbanned') || 'Members Unbanned',
        'roleDelete': t('modlog:roles_deleted') || 'Roles Deleted',
        'roleCreate': t('modlog:roles_created') || 'Roles Created',
        'memberTimeout': t('modlog:members_timed_out') || 'Members Timed Out',
        'memberTimeoutRemove': t('modlog:timeouts_removed') || 'Timeouts Removed',
        'memberWarn': t('modlog:members_warned') || 'Members Warned',
        'channelCreate': t('modlog:channels_created') || 'Channels Created',
        'channelDelete': t('modlog:channels_deleted') || 'Channels Deleted',
        'channelUpdate': t('modlog:channels_updated') || 'Channels Updated',
        'messageDelete': t('modlog:messages_deleted') || 'Messages Deleted',
        'messageEdit': t('modlog:messages_edited') || 'Messages Edited'
    };
    return titles[eventType] || 'Events';
}

function getBatchColor(eventType) {
    const colors = {
        'memberJoin': 0x6BCF7F,
        'memberLeave': 0xFF9999,
        'memberKick': 0xFFA502,
        'memberBan': 0xFF4757,
        'memberUnban': 0x6BCF7F,
        'roleDelete': 0xFF6B6B,
        'roleCreate': 0x6BCF7F,
        'memberTimeout': 0xFFA502,
        'memberTimeoutRemove': 0x6BCF7F,
        'memberWarn': 0xFFA502,
        'channelCreate': 0x6BCF7F,
        'channelDelete': 0xFF6B6B,
        'channelUpdate': 0xFFA502,
        'messageDelete': 0xFF6B6B,
        'messageEdit': 0xFFD93D
    };
    return colors[eventType] || 0x5865F2;
}

function getBatchEmoji(eventType) {
    const emojis = {
        'memberJoin': WE.join,
        'memberLeave': WE.leave,
        'memberKick': WE.leave,
        'memberBan': WE.ban,
        'memberUnban': WE.add,
        'roleDelete': WE.trash,
        'roleCreate': WE.add,
        'memberTimeout': WE.warn,
        'memberTimeoutRemove': WE.add,
        'memberWarn': WE.warn,
        'channelCreate': WE.add,
        'channelDelete': WE.trash,
        'channelUpdate': WE.channel,
        'messageDelete': WE.trash,
        'messageEdit': WE.emote
    };
    return emojis[eventType] || WE.settings;
}

async function logAction(bot, guildId, data) {
    try {
        const server = await Server.findOne({ serverID: guildId }).lean();
        if (!server || !server.logs) return;

        const t = i18n.getFixedT(server.language || 'en');

        const logConfig = server.logs.moderation;
        if (!logConfig?.webhook || logConfig.webhook.length !== 2) return;

        const webhookClient = new WebhookClient({ id: logConfig.webhook[0], token: logConfig.webhook[1] });

        const embed = new EmbedBuilder()
            .setColor(getColorForAction(data.action))
            .setTitle(`${getEmojiForAction(data.action)} ${data.action}`)
            .setFooter({ text: "Waterfall", iconURL: bot.user.displayAvatarURL() })
            .setTimestamp();

        if (data.moderator) {
            embed.addFields({ name: t('modlog:moderator'), value: formatUser(data.moderator), inline: true });
        }

        if (data.target) {
            embed.addFields({ name: t('modlog:target'), value: formatUser(data.target), inline: true });
        }

        if (data.channel) {
            embed.addFields({ name: t('modlog:channel'), value: formatChannel(data.channel, guildId), inline: true });
        }

        if (data.details) {
            embed.setDescription(data.details);
        }

        if (data.reason) {
            embed.addFields({ name: t('modlog:reason'), value: data.reason });
        }

        await webhookClient.send({
            embeds: [embed],
            username: 'Waterfall',
            avatarURL: getServerAvatarURL(bot, bot.guilds.cache.get(guildId))
        });
    } catch (error) {
        logger.error(`Error logging moderation action: ${error.message}`);
    }
}

async function logEvent(bot, guildId, eventType, data, providedDedupKey) {
    const TEST_SERVER_IDS = ['1440117235401363508', '1005773483093012521'];
    const isCanary = process.env.CANARY === 'true' || process.env.CANARY === true;

    if (isCanary) {
        if (!TEST_SERVER_IDS.includes(guildId)) return;
    } else {
        if (TEST_SERVER_IDS.includes(guildId)) return;
    }

    if (settings.debug === 'true' || settings.debug === true) {
        logger.debug(`[ModLog] Event Triggered: ${eventType} for guild ${guildId} with dedupKey: ${providedDedupKey}`);
    }
    try {
        const server = await Server.findOne({ serverID: guildId }).lean();
        if (!server || !server.logs) {
            if (settings.debug === 'true') logger.debug(`[ModLog] server or server.logs missing for ${guildId}`);
            return;
        }

        const t = i18n.getFixedT(server.language || 'en');

        const logGroup = EVENT_TO_LOG_GROUP[eventType];
        if (!logGroup) {
            if (settings.debug === 'true') logger.debug(`[ModLog] No logGroup for event ${eventType}`);
            return;
        }

        const logConfig = server.logs[logGroup];
        if (!logConfig?.webhook || logConfig.webhook.length !== 2) {
            if (settings.debug === 'true') logger.debug(`[ModLog] No webhook config for ${logGroup} in ${guildId}`);
            return;
        }

        if (server.logs.ignoreBots && data.message?.author?.bot) {
            if (settings.debug === 'true') logger.debug(`[ModLog] Ignoring bot message for ${guildId}`);
            return;
        }
        if (server.logs.ignoreBots && data.newMessage?.author?.bot) {
            if (settings.debug === 'true') logger.debug(`[ModLog] Ignoring bot edit for ${guildId}`);
            return;
        }

        const webhookClient = new WebhookClient({ id: logConfig.webhook[0], token: logConfig.webhook[1] });
        const webhookKey = `${logGroup}:${logConfig.webhook[0]}`;
        let dedupKey = providedDedupKey || null;

        let result;

        switch (eventType) {
            case 'messageDelete':
                if (data.bulk) {
                    result = await buildBulkMessageDeleteEmbed(data, bot, t);
                } else {
                    result = await buildMessageDeleteEmbed(data, bot, t);
                }
                break;
            case 'messageEdit':
                result = await buildMessageEditEmbed(data, bot, t);
                break;
            case 'memberJoin':
                result = { embed: buildMemberJoinEmbed(data, bot, t) };
                break;
            case 'memberLeave':
                result = { embed: buildMemberLeaveEmbed(data, bot, t) };
                break;
            case 'memberBan':
                result = { embed: buildMemberBanEmbed(data, bot, t) };
                dedupKey = `ban:${data.user.id}`;
                break;
            case 'memberUnban':
                result = { embed: buildMemberUnbanEmbed(data, bot, t) };
                break;
            case 'channelHierarchyUpdate':
                result = { embed: buildChannelHierarchyEmbed(data, bot, t) };
                break;
            case 'roleHierarchyUpdate':
                result = { embed: buildRoleHierarchyEmbed(data, bot, t) };
                break;
            case 'memberKick':
                result = { embed: buildMemberKickEmbed(data, bot, t) };
                dedupKey = `kick:${data.user.id}:${data.reason || 'noreason'}`;
                break;
            case 'memberTimeout':
                result = { embed: buildMemberTimeoutEmbed(data, bot, t) };
                break;
            case 'memberTimeoutRemove':
                result = { embed: buildMemberTimeoutRemoveEmbed(data, bot, t) };
                break;
            case 'channelCreate':
                result = { embed: buildChannelCreateEmbed(data, t) };
                break;
            case 'channelUpdate':
                result = { embed: buildChannelUpdateEmbed(data, t) };
                break;
            case 'channelDelete':
                result = { embed: buildChannelDeleteEmbed(data, t) };
                break;
            case 'channelLock':
                result = { embed: buildChannelLockEmbed(data, bot, t) };
                break;
            case 'channelUnlock':
                result = { embed: buildChannelUnlockEmbed(data, bot, t) };
                break;
            case 'emojiCreate':
                result = { embed: buildEmojiCreateEmbed(data, t) };
                break;
            case 'emojiUpdate':
                result = { embed: buildEmojiUpdateEmbed(data, t) };
                break;
            case 'emojiDelete':
                result = { embed: buildEmojiDeleteEmbed(data, t) };
                break;
            case 'inviteCreate':
                result = { embed: buildInviteCreateEmbed(data, t) };
                break;
            case 'inviteDelete':
                result = { embed: buildInviteDeleteEmbed(data, t) };
                break;
            case 'memberWarn':
                result = { embed: buildMemberWarnEmbed(data, bot, t) };
                break;
            case 'memberWarnRemove':
                result = { embed: buildMemberWarnRemoveEmbed(data, bot, t) };
                break;
            case 'memberWarnClear':
                result = { embed: buildMemberWarnClearEmbed(data, bot, t) };
                break;
            case 'memberRoleAdd':
                result = { embed: buildMemberRoleAddEmbed(data, bot, t) };
                break;
            case 'memberRoleRemove':
                result = { embed: buildMemberRoleRemoveEmbed(data, bot, t) };
                break;
            case 'memberNicknameChange':
                result = { embed: buildMemberNicknameChangeEmbed(data, bot, t) };
                break;
            case 'roleCreate':
                result = { embed: buildRoleCreateEmbed(data, t) };
                break;
            case 'roleUpdate':
                result = { embed: buildRoleUpdateEmbed(data, t) };
                break;
            case 'roleDelete':
                result = { embed: buildRoleDeleteEmbed(data, t) };
                break;
            case 'stickerCreate':
                result = { embed: buildStickerCreateEmbed(data, t) };
                break;
            case 'stickerUpdate':
                result = { embed: buildStickerUpdateEmbed(data, t) };
                break;
            case 'stickerDelete':
                result = { embed: buildStickerDeleteEmbed(data, t) };
                break;
            case 'threadDelete':
                result = { embed: buildThreadDeleteEmbed(data, t) };
                break;
            case 'threadUpdate':
                result = { embed: buildThreadUpdateEmbed(data, t) };
                break;
            case 'warnConfigUpdate':
                result = { embed: buildWarnConfigUpdateEmbed(data, bot, t) };
                break;
            case 'botDetectionAlert':
                result = { embed: buildBotDetectionAlertEmbed(data, bot, t) };
                break;
            case 'botDetectionTimeout':
                result = { embed: buildBotDetectionTimeoutEmbed(data, bot, t) };
                break;
            case 'botDetectionKick':
                result = { embed: buildBotDetectionKickEmbed(data, bot, t) };
                break;
            case 'altDetectionAlert':
                result = { embed: buildAltDetectionAlertEmbed(data, bot, t) };
                break;
            case 'altDetectionTimeout':
                result = { embed: buildAltDetectionTimeoutEmbed(data, bot, t) };
                break;
            case 'guildIconUpdate':
                result = { embed: buildGuildIconUpdateEmbed(data, bot, t) };
                break;
            case 'guildBannerUpdate':
                result = { embed: buildGuildBannerUpdateEmbed(data, bot, t) };
                break;
            case 'guildNameUpdate':
                result = { embed: buildGuildNameUpdateEmbed(data, bot, t) };
                break;
            case 'guildDescriptionUpdate':
                result = { embed: buildGuildDescriptionUpdateEmbed(data, bot, t) };
                break;
            case 'guildVanityURLUpdate':
                result = { embed: buildGuildVanityURLUpdateEmbed(data, bot, t) };
                break;
            case 'guildVerificationLevelUpdate':
                result = { embed: buildGuildVerificationLevelUpdateEmbed(data, bot, t) };
                break;
            case 'guildLocaleUpdate':
                result = { embed: buildGuildLocaleUpdateEmbed(data, bot, t) };
                break;
            default:
                return;
        }

        if (!result || (!result.embed && !result.embeds)) {
            if (settings.debug === 'true') logger.debug(`[ModLog] No embed result built for ${eventType} in ${guildId}`);
            return;
        }

        const embedsToSend = result.embeds || [result.embed];
        const filesToSend = result.files || [];

        if (data.auditLogPermissionsMissing) {
            embedsToSend[0].addFields({
                name: i18n.t('modlog:audit_log_warning_title'),
                value: i18n.t('modlog:audit_log_warning_value'),
                inline: false
            });
        }

        enqueueLog(guildId, webhookKey, {
            eventType,
            data,
            webhookClient,
            bot,
            t,
            embedsToSend,
            filesToSend,
            extraPayloads: result.extraPayloads,
            dedupKey,
            guildId
        });

    } catch (error) {
        logger.error(`Error logging event ${eventType}: ${error.message}`);
    }
}

async function buildMessageDeleteEmbed(data, bot, t) {
    const { message } = data;

    const embed = new EmbedBuilder()
        .setColor(0xFF6B6B)
        .setTitle(`${WE.trash} ${t('modlog:message_deleted')}`)
        .setFooter({ text: "Waterfall", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    if (message.author) {
        embed.setAuthor({
            name: message.author.tag,
            url: `https://discord.com/users/${message.author.id}`,
            iconURL: message.author.displayAvatarURL()
        });
        embed.addFields({ name: t('modlog:author'), value: formatMentionUser(message.author), inline: true });
    }

    if (message.channel) {
        embed.addFields({ name: t('modlog:channel'), value: formatChannel(message.channel, message.guildId || message.guild?.id), inline: true });
    }

    embed.addFields({ name: t('modlog:message_id'), value: message.id, inline: true });

    if (data.moderator) {
        embed.addFields({
            name: t('modlog:deleted_by') || 'Deleted By',
            value: formatMentionUser(data.moderator),
            inline: true
        });
    }

    const isComponentsV2 = message.flags?.has('IsComponentsV2') ||
        (!message.content && message.components?.length > 0 && message.embeds?.length === 0);

    if (!isComponentsV2 && message.content) {
        const content = message.content.length > 1024 ? message.content.substring(0, 1021) + '...' : message.content;
        embed.addFields({ name: t('modlog:content'), value: content || '*No text content*' });
    }

    if (message.attachments && message.attachments.size > 0) {
        const imageExtensions = ['.png', '.jpg', '.jpeg', '.gif', '.webp'];
        const imageAttachments = message.attachments.filter(att =>
            imageExtensions.some(ext => att.name?.toLowerCase().endsWith(ext)) ||
            att.contentType?.startsWith('image/')
        );
        const otherAttachments = message.attachments.filter(att =>
            !imageExtensions.some(ext => att.name?.toLowerCase().endsWith(ext)) &&
            !att.contentType?.startsWith('image/')
        );

        if (imageAttachments.size === 1) {
            const img = imageAttachments.first();
            embed.setImage(img.url);
        } else if (imageAttachments.size > 1) {
            const imageList = imageAttachments.map(att => `[${att.name}](${att.url})`).join('\n');
            embed.addFields({ name: t('modlog:images') || 'Images', value: imageList });
        }

        if (otherAttachments.size > 0) {
            const attachmentList = otherAttachments.map(att => `[${att.name}](${att.url})`).join('\n');
            embed.addFields({ name: t('modlog:attachments'), value: attachmentList });
        }
    }

    const files = [];
    const embedsToSend = [embed];
    const extraPayloads = [];

    const isUserMessage = message.author && !message.author.bot && !message.webhookId;

    if (message.embeds && message.embeds.length > 0 && !isUserMessage) {
        let embedsFit = true;

        const normalEmbeds = [];
        const v2Embeds = [];

        for (const msgEmbed of message.embeds) {
            if (msgEmbed.data.type === 'rich' && (msgEmbed.data.flags || msgEmbed.data.components)) {
                v2Embeds.push(msgEmbed);
            } else {
                normalEmbeds.push(msgEmbed);
            }
        }

        if (embedsToSend.length + normalEmbeds.length > 10) embedsFit = false;

        if (embedsFit) {
            for (const msgEmbed of normalEmbeds) {
                const embedData = reconstructEmbed(msgEmbed);
                delete embedData.video;
                delete embedData.provider;
                embedData.type = 'rich';
                embedsToSend.push(new EmbedBuilder(embedData));
            }
            if (normalEmbeds.length > 0) {
                embed.addFields({ name: t('modlog:embeds'), value: t('modlog:embeds_attached', { count: normalEmbeds.length }) });
            }
        } else {
            for (let i = 0; i < normalEmbeds.length; i++) {
                const msgEmbed = normalEmbeds[i];
                const embedData = reconstructEmbed(msgEmbed);
                const attachment = new AttachmentBuilder(Buffer.from(JSON.stringify(embedData, null, 2)), {
                    name: `embed_${i + 1}.json`
                });
                files.push(attachment);
            }
            embed.addFields({ name: t('modlog:embeds'), value: t('modlog:embeds_attached', { count: normalEmbeds.length }) });
        }

        for (const v2Embed of v2Embeds) {
            const embedData = reconstructEmbed(v2Embed);
            delete embedData.video;
            delete embedData.provider;

            const payload = {
                embeds: [new EmbedBuilder(embedData)],
                IsComponentsV2: true
            };

            if (message.components && message.components.length > 0) {
                payload.components = message.components;
            }

            extraPayloads.push(payload);
        }
    }



    if (message.components && message.components.length > 0 && extraPayloads.length === 0) {
        const componentsData = message.components.map(c => c.toJSON());
        const jsonString = JSON.stringify(componentsData, null, 2);

        if (jsonString.length < 1000) {
            embed.addFields({ name: t('modlog:components'), value: `\`\`\`json\n${jsonString}\n\`\`\`` });
        } else {
            const attachment = new AttachmentBuilder(Buffer.from(jsonString), {
                name: 'components.json'
            });
            files.push(attachment);
            embed.addFields({ name: t('modlog:components'), value: t('modlog:components_attached', { count: message.components.length }) });
        }
    }

    return { embed: embedsToSend[0], embeds: embedsToSend, files, extraPayloads };
}

async function buildMessageEditEmbed(data, bot, t) {
    const { oldMessage, newMessage } = data;

    const embed = new EmbedBuilder()
        .setColor(0xFFD93D)
        .setTitle(`${WE.emote} ${t('modlog:message_edited')}`)
        .setFooter({ text: "Waterfall", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    if (newMessage.author) {
        embed.setAuthor({
            name: newMessage.author.tag,
            url: `https://discord.com/users/${newMessage.author.id}`,
            iconURL: newMessage.author.displayAvatarURL()
        });
        embed.addFields({ name: t('modlog:author'), value: formatMentionUser(newMessage.author), inline: true });
    }

    if (newMessage.channel) {
        embed.addFields({ name: t('modlog:channel'), value: formatChannel(newMessage.channel, newMessage.guildId || newMessage.guild?.id), inline: true });
    }

    embed.addFields({ name: t('modlog:jump_to_message'), value: `[Click Here](${newMessage.url})`, inline: true });

    const isComponentsV2 = newMessage.flags?.has('IsComponentsV2') ||
        (!newMessage.content && newMessage.components?.length > 0 && newMessage.embeds?.length === 0);

    if (!isComponentsV2) {
        const oldContentRaw = oldMessage.content || '';
        const newContentRaw = newMessage.content || '';

        const useDiff = oldContentRaw.length > 200 || newContentRaw.length > 200;

        if (useDiff) {
            const diff = generateDiff(oldContentRaw, newContentRaw, t);
            const truncatedDiff = (diff.length > 2000 ? diff.substring(0, 1997) + '...' : diff).replace(/`/g, "'");
            embed.addFields({ name: t('modlog:content'), value: `\`\`\`diff\n${truncatedDiff}\n\`\`\`` });
        } else {
            const oldContent = oldContentRaw.length > 2048 ? oldContentRaw.substring(0, 2045) + '...' : (oldContentRaw || `*${t('modlog:none') || 'None'}*`);
            const newContent = newContentRaw.length > 2048 ? newContentRaw.substring(0, 2045) + '...' : (newContentRaw || `*${t('modlog:none') || 'None'}*`);

            embed.addFields(
                { name: t('modlog:before'), value: oldContent },
                { name: t('modlog:after'), value: newContent }
            );
        }
    }

    const files = [];
    const embedsToSend = [embed];
    const extraPayloads = [];

    const isUserMessage = newMessage.author && !newMessage.author.bot && !newMessage.webhookId;

    const newNormalEmbeds = [];
    const newV2Embeds = [];

    if (newMessage.embeds && newMessage.embeds.length > 0 && !isUserMessage) {
        for (const msgEmbed of newMessage.embeds) {
            if (msgEmbed.data.type === 'rich' && (msgEmbed.data.flags || msgEmbed.data.components)) {
                newV2Embeds.push(msgEmbed);
            } else {
                newNormalEmbeds.push(msgEmbed);
            }
        }
    }

    if (newNormalEmbeds.length > 0) {
        let embedsFit = true;
        if (embedsToSend.length + newNormalEmbeds.length > 10) embedsFit = false;

        if (embedsFit) {
            for (const msgEmbed of newNormalEmbeds) {
                const embedData = reconstructEmbed(msgEmbed);
                delete embedData.video;
                delete embedData.provider;
                embedsToSend.push(new EmbedBuilder(embedData));
            }
            embed.addFields({ name: t('modlog:embed_changes'), value: t('modlog:changes_attached') });
        } else {
            for (let i = 0; i < newNormalEmbeds.length; i++) {
                const msgEmbed = newNormalEmbeds[i];
                const embedData = reconstructEmbed(msgEmbed);
                const attachment = new AttachmentBuilder(Buffer.from(JSON.stringify(embedData, null, 2)), {
                    name: `new_embed_${i + 1}.json`
                });
                files.push(attachment);
            }
            embed.addFields({ name: t('modlog:embed_changes'), value: t('modlog:changes_attached') });
        }
    }

    for (const v2Embed of newV2Embeds) {
        const embedData = reconstructEmbed(v2Embed);
        delete embedData.video;
        delete embedData.provider;

        const payload = {
            embeds: [new EmbedBuilder(embedData)],
            IsComponentsV2: true
        };

        if (newMessage.components && newMessage.components.length > 0) {
            payload.components = newMessage.components;
        }

        extraPayloads.push(payload);
    }

    if (oldMessage.embeds && oldMessage.embeds.length > 0 && !isUserMessage) {
        for (let i = 0; i < oldMessage.embeds.length; i++) {
            const msgEmbed = oldMessage.embeds[i];
            const embedData = reconstructEmbed(msgEmbed);
            const attachment = new AttachmentBuilder(Buffer.from(JSON.stringify(embedData, null, 2)), {
                name: `old_embed_${i + 1}.json`
            });
            files.push(attachment);
        }
    }

    if ((oldMessage.components && oldMessage.components.length > 0) || (newMessage.components && newMessage.components.length > 0)) {
        if (oldMessage.components && oldMessage.components.length > 0) {
            const oldComponentsData = oldMessage.components.map(c => c.toJSON());
            const jsonString = JSON.stringify(oldComponentsData, null, 2);
            if (jsonString.length < 1000) {
                embed.addFields({ name: t('modlog:component_changes') + ' (Old)', value: `\`\`\`json\n${jsonString}\n\`\`\`` });
            } else {
                const attachment = new AttachmentBuilder(Buffer.from(jsonString), {
                    name: 'old_components.json'
                });
                files.push(attachment);
            }
        }
        if (newMessage.components && newMessage.components.length > 0 && extraPayloads.length === 0) {
            const newComponentsData = newMessage.components.map(c => c.toJSON());
            const jsonString = JSON.stringify(newComponentsData, null, 2);
            if (jsonString.length < 1000) {
                embed.addFields({ name: t('modlog:component_changes') + ' (New)', value: `\`\`\`json\n${jsonString}\n\`\`\`` });
            } else {
                const attachment = new AttachmentBuilder(Buffer.from(jsonString), {
                    name: 'new_components.json'
                });
                files.push(attachment);
            }
        }
    }

    return { embed: embedsToSend[0], embeds: embedsToSend, files, extraPayloads };
}

function reconstructEmbed(msgEmbed) {
    const embedData = {
        type: msgEmbed.data.type || 'rich',
        title: msgEmbed.data.title,
        description: msgEmbed.data.description,
        url: msgEmbed.data.url,
        timestamp: msgEmbed.data.timestamp,
        color: msgEmbed.data.color,
        footer: msgEmbed.data.footer,
        image: msgEmbed.data.image,
        thumbnail: msgEmbed.data.thumbnail,
        video: msgEmbed.data.video,
        provider: msgEmbed.data.provider,
        author: msgEmbed.data.author,
        fields: msgEmbed.data.fields
    };

    if (msgEmbed.data.flags || msgEmbed.data.components) {
        embedData._componentsV2 = true;
        embedData.flags = msgEmbed.data.flags;
        embedData.components = msgEmbed.data.components;
    }

    Object.keys(embedData).forEach(key => embedData[key] === undefined && delete embedData[key]);

    return embedData;
}

function generateDiff(oldText, newText, t, context = 2) {
    const oldLines = oldText.split('\n');
    const newLines = newText.split('\n');

    const dp = Array(oldLines.length + 1)
        .fill(null)
        .map(() => Array(newLines.length + 1).fill(0));

    for (let i = oldLines.length - 1; i >= 0; i--) {
        for (let j = newLines.length - 1; j >= 0; j--) {
            dp[i][j] =
                oldLines[i] === newLines[j]
                    ? dp[i + 1][j + 1] + 1
                    : Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
    }

    let i = 0, j = 0;
    const diff = [];

    while (i < oldLines.length && j < newLines.length) {
        if (oldLines[i] === newLines[j]) {
            diff.push({ type: ' ', text: oldLines[i], oldIndex: i });
            i++; j++;
        } else if (dp[i + 1][j] >= dp[i][j + 1]) {
            diff.push({ type: '-', text: oldLines[i], oldIndex: i });
            i++;
        } else {
            diff.push({ type: '+', text: newLines[j], oldIndex: i });
            j++;
        }
    }

    while (i < oldLines.length) {
        diff.push({ type: '-', text: oldLines[i], oldIndex: i });
        i++;
    }
    while (j < newLines.length) {
        diff.push({ type: '+', text: newLines[j], oldIndex: i });
        j++;
    }

    const hunks = [];
    let hunkStart = null;

    for (let k = 0; k < diff.length; k++) {
        if (diff[k].type !== ' ') {
            if (hunkStart === null) {
                hunkStart = Math.max(0, k - context);
            }
        } else if (hunkStart !== null) {
            if (k > hunkStart + context * 2) {
                hunks.push([hunkStart, k + context]);
                hunkStart = null;
            }
        }
    }

    if (hunkStart !== null) {
        hunks.push([hunkStart, diff.length]);
    }

    const out = [];

    for (const [start, end] of hunks) {
        const sliceStart = Math.max(0, start);
        const sliceEnd = Math.min(diff.length, end);

        const lineRef = diff[sliceStart]?.oldIndex ?? 0;
        out.push(t('modlog:changes_around_line', { line: lineRef + 1 }));

        for (let k = sliceStart; k < sliceEnd; k++) {
            out.push(`${diff[k].type} ${diff[k].text}`);
        }

        out.push('');
    }

    return `${out.join('\n')}`.replace(/`/g, "'");
}



function buildMemberJoinEmbed(data, bot, t) {
    const { member, inviteData } = data;

    const embed = new EmbedBuilder()
        .setColor(0x6BCF7F)
        .setTitle(`${WE.join} ${t('modlog:member_joined')}`)
        .setThumbnail(member.user.displayAvatarURL())
        .setFooter({ text: "Waterfall", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    embed.addFields(
        { name: t('modlog:user'), value: formatUser(member.user), inline: true },
        { name: t('modlog:account_created'), value: `<t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`, inline: true }
    );

    if (inviteData) {
        if (inviteData.inviterId) {
            embed.addFields({
                name: t('modlog:invited_by'),
                value: `${formatUser({ id: inviteData.inviterId, tag: inviteData.inviterTag || inviteData.inviterId })} (${inviteData.uses} ${t('modlog:invites')})`,
                inline: true
            });
        } else if (inviteData.inviterTag === 'Vanity URL') {
            embed.addFields({
                name: t('modlog:invited_by'),
                value: `Vanity URL (\`/${inviteData.code}\`)`,
                inline: true
            });
        }
    }

    return embed;
}

function buildWarnConfigUpdateEmbed(data, bot, t) {
    const { threshold, oldAction, oldDuration, newAction, newDuration, moderator } = data;

    const embed = new EmbedBuilder()
        .setColor(0xFFA502)
        .setTitle(`${WE.settings} ${t('modlog:warn_config_updated')}`)
        .setFooter({ text: "Waterfall", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    if (moderator) {
        embed.setAuthor({
            name: moderator.tag,
            url: `https://discord.com/users/${moderator.id}`,
            iconURL: moderator.displayAvatarURL()
        });
        embed.addFields({ name: t('modlog:moderator'), value: formatUser(moderator), inline: true });
    }

    embed.addFields({ name: t('modlog:threshold'), value: `${threshold} ${t('modlog:warn_count')}`, inline: true });

    const formatAct = (action, duration) => {
        if (action === 'none') return t('modlog:none');
        if (action === 'kick') return t('modlog:action_kick');
        if (action === 'ban') return t('modlog:action_ban');
        if (action === 'timeout') return `${t('modlog:action_timeout')}: ${funcs.formatDuration(duration)}`;
        return action;
    };

    embed.addFields(
        { name: t('modlog:old_action'), value: formatAct(oldAction, oldDuration), inline: true },
        { name: t('modlog:new_action'), value: formatAct(newAction, newDuration), inline: true }
    );

    return embed;
}

function buildMemberLeaveEmbed(data, bot, t) {
    const { member, user, inviteData } = data;
    const targetUser = member?.user || user;

    const embed = new EmbedBuilder()
        .setColor(0xFF9999)
        .setTitle(`${WE.leave} ${t('modlog:member_left')}`)
        .setThumbnail(targetUser.displayAvatarURL())
        .setFooter({ text: "Waterfall", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({
        name: t('modlog:user'),
        value: `<@${targetUser.id}> (${targetUser.username || targetUser.id})`,
        inline: true
    });

    if (member?.joinedTimestamp) {
        embed.addFields({ name: t('modlog:joined'), value: `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>`, inline: true });
    }

    if (inviteData) {
        if (inviteData.inviterId) {
            embed.addFields({
                name: t('modlog:was_invited_by'),
                value: formatUser({ id: inviteData.inviterId, tag: inviteData.inviterTag || inviteData.inviterId }),
                inline: true
            });
        }
    }

    if (member?.roles?.cache) {
        const roles = member.roles.cache
            .filter(role => role.id !== member.guild.id)
            .map(role => role.name)
            .join(', ');
        if (roles) {
            embed.addFields({ name: t('modlog:roles'), value: funcs.truncate(roles) });
        }
    }

    return embed;
}

function buildMemberBanEmbed(data, bot, t) {
    const { user, reason, moderator, member, warnCount } = data;

    const embed = new EmbedBuilder()
        .setColor(0xFF4757)
        .setTitle(`${WE.ban} ${t('modlog:member_banned')}`)
        .setThumbnail(user.displayAvatarURL())
        .setFooter({ text: "Waterfall", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({ name: t('modlog:user'), value: formatUser(user), inline: true });

    if (member?.joinedTimestamp) {
        embed.addFields({ name: t('modlog:joined'), value: `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>`, inline: true });
    }

    if (moderator) {
        embed.addFields({ name: t('modlog:banned_by'), value: formatUser(moderator), inline: true });
    }

    if (warnCount > 0) {
        embed.addFields({ name: t('modlog:warn_count'), value: `${warnCount}`, inline: true });
    }

    if (reason) {
        embed.addFields({ name: t('modlog:reason'), value: reason });
    }

    return embed;
}

function buildMemberUnbanEmbed(data, bot, t) {
    const { user, moderator } = data;

    const embed = new EmbedBuilder()
        .setColor(0x6BCF7F)
        .setTitle(`${WE.add} ${t('modlog:member_unbanned')}`)
        .setThumbnail(user.displayAvatarURL())
        .setFooter({ text: "Waterfall", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({ name: t('modlog:user'), value: formatUser(user), inline: true });

    if (moderator) {
        embed.addFields({ name: t('modlog:unbanned_by'), value: formatUser(moderator), inline: true });
    }

    return embed;
}

async function buildBulkMessageDeleteEmbed(data, bot, t) {
    const { count, channel, messages, moderator } = data;

    const embed = new EmbedBuilder()
        .setColor(0xFF6B6B)
        .setTitle(`${WE.trash} ${t('modlog:messages_deleted_bulk') || 'Bulk Messages Deleted'}`)
        .setFooter({ text: "Waterfall", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({
        name: t('modlog:count') || 'Count',
        value: `${count} messages`,
        inline: true
    });

    embed.addFields({
        name: t('modlog:channel'),
        value: formatChannel(channel, channel.guildId || channel.guild?.id),
        inline: true
    });

    if (moderator) {
        embed.addFields({
            name: t('modlog:moderator'),
            value: formatMentionUser(moderator),
            inline: true
        });
    }

    const userCounts = new Map();
    const userObjects = new Map();
    const oldestMessage = messages.reduce((oldest, msg) =>
        msg.createdTimestamp < oldest.createdTimestamp ? msg : oldest, messages.first()
    );
    const newestMessage = messages.reduce((newest, msg) =>
        msg.createdTimestamp > newest.createdTimestamp ? msg : newest, messages.first()
    );

    messages.forEach(msg => {
        if (msg.author) {
            const userId = msg.author.id;
            userCounts.set(userId, (userCounts.get(userId) || 0) + 1);
            userObjects.set(userId, msg.author);
        }
    });

    const description = [];
    description.push(`**${count} messages** were bulk deleted from ${formatChannel(channel, channel.guildId || channel.guild?.id)}`);

    if (userCounts.size === 1) {
        const singleUser = userObjects.values().next().value;
        description.push(`**${t('modlog:author') || 'Author'}:** ${formatMentionUser(singleUser)}`);
        embed.addFields({
            name: t('modlog:author') || 'Author',
            value: formatMentionUser(singleUser),
            inline: true
        });
    } else if (userCounts.size > 1) {
        description.push(`**${t('modlog:affected_users') || 'Affected Users'}:** ${userCounts.size}`);
    }

    /* const timeRange = newestMessage.createdTimestamp - oldestMessage.createdTimestamp;
    if (timeRange > 0) {
        const minutes = Math.floor(timeRange / (1000 * 60));
        const seconds = Math.floor((timeRange % (1000 * 60)) / 1000);
        description.push(`**Time range:** ${minutes > 0 ? `${minutes}m ` : ''}${seconds}s`);
    } */

    embed.setDescription(description.join('\n'));

    if (messages.size > 0) {
        const sampleLines = [];
        const sampleMessages = messages.first(5);

        sampleMessages.forEach((msg, index) => {
            if (index < 3) {
                const author = msg.author ? formatMentionUser(msg.author, false) : 'Unknown';
                const content = msg.content ?
                    (msg.content.length > 50 ? msg.content.substring(0, 47) + '...' : msg.content) :
                    '[No text content]';
                sampleLines.push(`• **${author}**: ${content}`);
            }
        });

        if (messages.size > 3) {
            sampleLines.push(`• ...and ${messages.size - 3} more messages`);
        }

        if (sampleLines.length > 0) {
            embed.addFields({
                name: t('modlog:sample') || 'Sample',
                value: sampleLines.join('\n'),
                inline: false
            });
        }
    }

    return { embed };
}

function buildMemberKickEmbed(data, bot, t) {
    const { user, member, reason, moderator, warnCount } = data;

    const embed = new EmbedBuilder()
        .setColor(0xFFA502)
        .setTitle(`${WE.leave} ${t('modlog:member_kicked')}`)
        .setThumbnail(user.displayAvatarURL())
        .setFooter({ text: "Waterfall", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({ name: t('modlog:user'), value: formatUser(user), inline: true });

    if (moderator) {
        embed.addFields({ name: t('modlog:kicked_by'), value: formatUser(moderator), inline: true });
    }

    if (warnCount > 0) {
        embed.addFields({ name: t('modlog:warn_count'), value: `${warnCount}`, inline: true });
    }

    if (member?.joinedTimestamp) {
        embed.addFields({ name: t('modlog:joined'), value: `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>`, inline: true });
    }

    if (reason) {
        embed.addFields({ name: t('modlog:reason'), value: reason });
    }

    return embed;
}

function buildMemberTimeoutEmbed(data, bot, t) {
    const { member, until, reason, moderator } = data;

    const embed = new EmbedBuilder()
        .setColor(0xFFD93D)
        .setTitle(`${WE.locked} ${t('modlog:member_timed_out')}`)
        .setThumbnail(member.user.displayAvatarURL())
        .setFooter({ text: "Waterfall", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({ name: t('modlog:user'), value: formatUser(member.user), inline: true });

    if (moderator) {
        embed.addFields({ name: t('modlog:timed_out_by'), value: formatUser(moderator), inline: true });
    }

    if (until) {
        const durationMs = until.getTime() - (data.timedOutAt?.getTime?.() ?? Date.now());
        embed.addFields({
            name: t('modlog:until'),
            value: `<t:${Math.floor(until.getTime() / 1000)}:F> (${funcs.formatDurationWords(durationMs)})`,
            inline: true
        });
    }

    if (reason) {
        embed.addFields({ name: t('modlog:reason'), value: reason });
    }

    return embed;
}

function buildMemberTimeoutRemoveEmbed(data, bot, t) {
    const { member, moderator } = data;

    const embed = new EmbedBuilder()
        .setColor(0x6BCF7F)
        .setTitle(`${WE.add} ${t('modlog:timeout_removed')}`)
        .setThumbnail(member.user.displayAvatarURL())
        .setFooter({ text: "Waterfall", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({ name: t('modlog:user'), value: formatUser(member.user), inline: true });

    if (moderator) {
        embed.addFields({ name: t('modlog:removed_by'), value: formatUser(moderator), inline: true });
    }

    return embed;
}

function buildChannelCreateEmbed(data, t) {
    const { channel, moderator } = data;

    const embed = new EmbedBuilder()
        .setColor(0x6BCF7F)
        .setTitle(`${WE.add} ${t('modlog:channel_created')}`)
        .setFooter({ text: "Waterfall", iconURL: moderator?.displayAvatarURL() })
        .setTimestamp();

    const icon = getChannelIcon(channel.type);
    embed.addFields({ name: t('modlog:channel'), value: `${icon} ${formatChannel(channel)}`, inline: true });
    embed.addFields({ name: t('modlog:channel_id'), value: channel.id, inline: true });
    embed.addFields({ name: t('modlog:channel_name'), value: channel.name, inline: true });

    if (moderator) {
        embed.addFields({ name: t('modlog:created_by'), value: formatUser(moderator), inline: true });
    }

    return embed;
}

function buildChannelUpdateEmbed(data, t) {
    const { oldChannel, newChannel, changes, moderator } = data;

    const icon = getChannelIcon(newChannel.type);
    const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle(`${icon} ${t('modlog:channel_updated')}`)
        .setFooter({ text: "Waterfall", iconURL: moderator?.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({ name: t('modlog:channel'), value: formatChannel(newChannel), inline: true });
    embed.addFields({ name: t('modlog:channel_id'), value: newChannel.id, inline: true });

    if (moderator) {
        embed.addFields({ name: t('modlog:modified_by'), value: formatUser(moderator), inline: true });
    }

    /* if (oldChannel.rateLimitPerUser !== newChannel.rateLimitPerUser) {
        embed.addFields({ name: t('modlog:slowmode'), value: `${oldChannel.rateLimitPerUser}s ➔ ${newChannel.rateLimitPerUser}s`, inline: true });
    } */

    const permChanges = getPermissionChanges(oldChannel, newChannel, t);
    if (permChanges.length > 0) {
        const permString = permChanges.join('\n');
        if (permString.length > 1024) {
            embed.addFields({ name: t('modlog:permissions_updated'), value: permString.substring(0, 1021) + '...' });
        } else {
            embed.addFields({ name: t('modlog:permissions_updated'), value: permString });
        }
    }

    if (changes && changes.length > 0) {
        const changeList = changes.map(c => {
            let fieldName = c.field;
            if (fieldName === 'Bitrate') fieldName = t('modlog:voice_bitrate');
            if (fieldName === 'User Limit') fieldName = t('modlog:voice_user_limit');
            if (fieldName === 'Region') fieldName = t('modlog:voice_region');
            if (fieldName === 'Video Quality') fieldName = t('modlog:voice_video_quality');
            const formatVal = (v) => {
                if (v === undefined || v === null || v === '') return t('modlog:none') || 'None';
                if (typeof v === 'boolean') return v ? t('modlog:yes') : t('modlog:no');
                return v;
            };
            return `**${fieldName}**: ${formatVal(c.old)} → ${formatVal(c.new)}`;
        }).join('\n');
        embed.addFields({ name: t('modlog:changes'), value: changeList.substring(0, 1024) });
    }

    return embed;
}

function buildChannelDeleteEmbed(data, t) {
    const { channel, moderator } = data;

    const embed = new EmbedBuilder()
        .setColor(0xFF6B6B)
        .setTitle(`${WE.trash} ${t('modlog:channel_deleted')}`)
        .setFooter({ text: "Waterfall", iconURL: moderator?.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({ name: t('modlog:channel_name'), value: channel.name, inline: true });
    embed.addFields({ name: t('modlog:channel_id'), value: channel.id, inline: true });

    if (moderator) {
        embed.addFields({ name: t('modlog:deleted_by'), value: formatUser(moderator), inline: true });
    }

    return embed;
}

function buildEmojiCreateEmbed(data, t) {
    const { emoji, moderator } = data;

    const embed = new EmbedBuilder()
        .setColor(0x6BCF7F)
        .setTitle(`${WE.add} ${t('modlog:emoji_created')}`)
        .setThumbnail(emoji.url)
        .setFooter({ text: "Waterfall", iconURL: moderator?.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({ name: t('modlog:emoji'), value: `${emoji} \`${emoji.name}\``, inline: true });
    embed.addFields({ name: t('modlog:id'), value: emoji.id, inline: true });

    if (moderator) {
        embed.addFields({ name: t('modlog:created_by'), value: formatUser(moderator), inline: true });
    }

    return embed;
}

function buildEmojiDeleteEmbed(data, t) {
    const { emoji, moderator } = data;

    const embed = new EmbedBuilder()
        .setColor(0xFF6B6B)
        .setTitle(`${WE.trash} ${t('modlog:emoji_deleted')}`)
        .setThumbnail(emoji.url)
        .setFooter({ text: "Waterfall", iconURL: moderator?.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({ name: t('modlog:emoji_name'), value: emoji.name, inline: true });
    embed.addFields({ name: t('modlog:id'), value: emoji.id, inline: true });

    if (moderator) {
        embed.addFields({ name: t('modlog:deleted_by'), value: formatUser(moderator), inline: true });
    }

    return embed;
}

function buildEmojiUpdateEmbed(data, t) {
    const { oldEmoji, newEmoji, changes, moderator } = data;

    const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle(`${WE.settings} ${t('modlog:emoji_updated')}`)
        .setThumbnail(newEmoji.url)
        .setFooter({ text: "Waterfall", iconURL: moderator?.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({ name: t('modlog:emoji'), value: `${newEmoji} \`${newEmoji.name}\``, inline: true });

    if (moderator) {
        embed.addFields({ name: t('modlog:modified_by'), value: formatUser(moderator), inline: true });
    }

    if (changes && changes.length > 0) {
        const formatVal = (v) => {
            if (v === undefined || v === null || v === '') return t('modlog:none') || 'None';
            if (typeof v === 'boolean') return v ? t('modlog:yes') : t('modlog:no');
            return v;
        };
        const changeList = changes.map(c => `**${c.field}**: ${formatVal(c.old)} → ${formatVal(c.new)}`).join('\n');
        embed.addFields({ name: t('modlog:changes'), value: changeList.substring(0, 1024) });
    }

    return embed;
}

function buildInviteCreateEmbed(data, t) {
    const { invite } = data;

    const embed = new EmbedBuilder()
        .setColor(0x6BCF7F)
        .setTitle(`${WE.invite} ${t('modlog:invite_created')}`)
        .setTimestamp();

    if (invite.inviter) {
        embed.setThumbnail(invite.inviter.displayAvatarURL());
        embed.setFooter({ text: "Waterfall", iconURL: invite.inviter.displayAvatarURL() });
    } else {
        embed.setFooter({ text: "Waterfall" });
    }

    embed.addFields(
        { name: t('modlog:code'), value: `\`${invite.code}\``, inline: true },
        { name: t('modlog:channel'), value: formatChannel(invite.channel, invite.guild?.id || invite.channel?.guildId), inline: true }
    );

    if (invite.inviter) {
        embed.addFields({ name: t('modlog:created_by'), value: formatUser(invite.inviter), inline: true });
    }

    if (invite.createdTimestamp) {
        embed.addFields({ name: t('modlog:created_at'), value: `<t:${Math.floor(invite.createdTimestamp / 1000)}:R>`, inline: true });
    }

    if (invite.maxAge > 0) {
        const expiresAt = Math.floor((invite.createdTimestamp + invite.maxAge * 1000) / 1000);
        embed.addFields({ name: t('modlog:expires'), value: `<t:${expiresAt}:R>`, inline: true });
    } else {
        embed.addFields({ name: t('modlog:expires'), value: t('modlog:never'), inline: true });
    }

    if (invite.maxUses > 0) {
        embed.addFields({ name: t('modlog:max_uses'), value: `${invite.maxUses}`, inline: true });
    } else {
        embed.addFields({ name: t('modlog:max_uses'), value: '∞', inline: true });
    }

    if (invite.temporary) {
        embed.addFields({ name: t('modlog:temporary'), value: t('modlog:yes'), inline: true });
    }

    if (invite.targetType) {
        const targetTypes = { 1: 'Stream', 2: 'Embedded Application' };
        embed.addFields({ name: t('modlog:target_type'), value: targetTypes[invite.targetType] || 'Unknown', inline: true });
    }

    return embed;
}

function buildInviteDeleteEmbed(data, t) {
    const { invite } = data;

    const embed = new EmbedBuilder()
        .setColor(0xFF6B6B)
        .setTitle(`${WE.trash} ${t('modlog:invite_deleted')}`)
        .setFooter({ text: "Waterfall" })
        .setTimestamp();

    embed.addFields(
        { name: t('modlog:code'), value: `\`${invite.code}\``, inline: true },
        { name: t('modlog:channel'), value: formatChannel(invite.channel, invite.guild?.id || invite.channel?.guildId), inline: true }
    );

    if (invite.inviter) {
        embed.setThumbnail(invite.inviter.displayAvatarURL());
        embed.addFields({ name: t('modlog:created_by'), value: formatUser(invite.inviter), inline: true });
    }

    if (typeof invite.uses === 'number') {
        embed.addFields({ name: t('modlog:uses'), value: `${invite.uses}`, inline: true });
    }

    return embed;
}

function buildMemberWarnEmbed(data, bot, t) {
    const { member, reason, moderator, warnCount, actionTaken, warnId, messageContextUrl } = data;

    const embed = new EmbedBuilder()
        .setColor(0xFFC312)
        .setTitle(`${WE.warn} ${t('modlog:member_warned')}`)
        .setThumbnail(member.user.displayAvatarURL())
        .setFooter({ text: "Waterfall", iconURL: moderator?.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({ name: t('modlog:user'), value: formatUser(member.user || member), inline: true });

    if (moderator) {
        embed.addFields({ name: t('modlog:warned_by'), value: formatUser(moderator), inline: true });
    }

    if (warnId) {
        embed.addFields({ name: t('modlog:case_id') || 'Case ID', value: `\`${warnId}\``, inline: true });
    }

    if (warnCount) {
        embed.addFields({ name: t('modlog:warn_count'), value: `${warnCount}`, inline: true });
    }

    if (reason) {
        embed.addFields({ name: t('modlog:reason'), value: reason });
    }

    if (messageContextUrl) {
        embed.addFields({
            name: t('modlog:message_context') || 'Message Context',
            value: `[Open related message or deletion log](${messageContextUrl})`
        });
    }

    if (actionTaken) {
        embed.addFields({
            name: t('modlog:action_triggered'),
            value: `${t('modlog:action_' + actionTaken.action)} (${formatDuration(actionTaken.duration)})`
        });
    }

    return embed;
}

function waitForMessageDeleteLog(guildId, messageId, timeout = 30000) {
    const key = `${guildId}:${messageId}`;
    let waiter;
    let timer;
    let settled = false;

    const promise = new Promise(resolve => {
        const finish = url => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            const waiters = messageDeleteLogWaiters.get(key);
            if (waiters) {
                const index = waiters.indexOf(waiter);
                if (index !== -1) waiters.splice(index, 1);
                if (waiters.length === 0) messageDeleteLogWaiters.delete(key);
            }
            resolve(url);
        };

        waiter = { finish };
        const waiters = messageDeleteLogWaiters.get(key) || [];
        waiters.push(waiter);
        messageDeleteLogWaiters.set(key, waiters);
        timer = setTimeout(() => finish(null), timeout);
    });

    return {
        promise,
        cancel: () => waiter.finish(null)
    };
}

function resolveMessageDeleteLogWaiters(guildId, deletedMessages, sentMessage) {
    const channelId = sentMessage?.channel_id || sentMessage?.channelId;
    if (!sentMessage?.id || !channelId) return;

    const url = `https://discord.com/channels/${guildId}/${channelId}/${sentMessage.id}`;
    for (const data of deletedMessages || []) {
        const messageId = data.message?.id;
        if (!messageId) continue;

        const key = `${guildId}:${messageId}`;
        const waiters = messageDeleteLogWaiters.get(key);
        if (waiters) {
            for (const waiter of [...waiters]) waiter.finish(url);
        }
    }
}

function buildMemberWarnRemoveEmbed(data, bot, t) {
    const { member, reason, moderator, warnCount, warnId } = data;

    const embed = new EmbedBuilder()
        .setColor(0x28a745)
        .setTitle(`${WE.settings} ${t('modlog:warn_removed')}`)
        .setThumbnail(member.user.displayAvatarURL())
        .setFooter({ text: "Waterfall", iconURL: moderator?.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({ name: t('modlog:user'), value: formatUser(member.user || member), inline: true });

    if (moderator) {
        embed.addFields({ name: t('modlog:moderator'), value: formatUser(moderator), inline: true });
    }

    if (warnId) {
        embed.addFields({ name: t('modlog:case_id') || 'Case ID', value: `\`${warnId}\``, inline: true });
    }

    embed.addFields({ name: t('modlog:removed_reason'), value: reason });
    embed.addFields({ name: t('modlog:remaining_warns'), value: `${warnCount}`, inline: true });

    return embed;
}

function buildMemberWarnClearEmbed(data, bot, t) {
    const { member, moderator, clearedCount } = data;

    const embed = new EmbedBuilder()
        .setColor(0x28a745)
        .setTitle(`${WE.settings} ${t('modlog:warns_cleared')}`)
        .setThumbnail(member.user.displayAvatarURL())
        .setFooter({ text: "Waterfall", iconURL: moderator?.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({ name: t('modlog:user'), value: formatUser(member.user || member), inline: true });

    if (moderator) {
        embed.addFields({ name: t('modlog:moderator'), value: formatUser(moderator), inline: true });
    }

    embed.addFields({ name: t('modlog:cleared_count'), value: `${clearedCount}`, inline: true });

    return embed;
}

function formatDuration(ms) {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (days > 0) return `${days}d`;
    if (hours > 0) return `${hours}h`;
    if (minutes > 0) return `${minutes}m`;
    return `${seconds}s`;
}

function buildRoleCreateEmbed(data, t) {
    const { role, moderator } = data;

    const embed = new EmbedBuilder()
        .setColor(0x6BCF7F)
        .setTitle(`${WE.add} ${t('modlog:role_created')}`)
        .setFooter({ text: "Waterfall", iconURL: moderator?.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({ name: t('modlog:role'), value: `${role} (${role.name})`, inline: true });
    embed.addFields({ name: t('modlog:id'), value: role.id, inline: true });
    if (moderator) embed.addFields({ name: t('modlog:created_by'), value: formatUser(moderator), inline: true });

    return embed;
}

function buildRoleDeleteEmbed(data, t) {
    const { role, moderator } = data;

    const embed = new EmbedBuilder()
        .setColor(0xFF6B6B)
        .setTitle(`${WE.trash} ${t('modlog:role_deleted')}`)
        .setFooter({ text: "Waterfall", iconURL: moderator?.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({ name: t('modlog:role_name'), value: role.name, inline: true });
    embed.addFields({ name: t('modlog:id'), value: role.id, inline: true });
    if (moderator) embed.addFields({ name: t('modlog:deleted_by'), value: formatUser(moderator), inline: true });

    return embed;
}

function buildRoleUpdateEmbed(data, t) {
    const { oldRole, newRole, changes, moderator } = data;

    const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle(`${WE.settings} ${t('modlog:role_updated')}`)
        .setFooter({ text: "Waterfall", iconURL: moderator?.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({ name: t('modlog:role'), value: `${newRole} (\`${newRole.id}\`)`, inline: true });
    if (moderator) embed.addFields({ name: t('modlog:modified_by'), value: formatUser(moderator), inline: true });

    if (changes && changes.length > 0) {
        const formatVal = (v) => {
            if (v === undefined || v === null || v === '') return t('modlog:none') || 'None';
            if (typeof v === 'boolean') return v ? t('modlog:yes') : t('modlog:no');
            return v;
        };
        const changeList = changes.map(c => `**${t('modlog:' + c.field.toLowerCase().replace(' ', '_')) || c.field}**: ${formatVal(c.old)} → ${formatVal(c.new)}`).join('\n');
        embed.addFields({ name: t('modlog:changes'), value: changeList.substring(0, 1024) });
    }

    if (!oldRole.permissions.equals(newRole.permissions)) {
        const added = newRole.permissions.remove(oldRole.permissions).toArray();
        const removed = oldRole.permissions.remove(newRole.permissions).toArray();

        const permChanges = [];
        if (added.length) permChanges.push(`✅ ${t('modlog:added')}: ${added.join(', ')}`);
        if (removed.length) permChanges.push(`❌ ${t('modlog:removed')}: ${removed.join(', ')}`);

        if (permChanges.length > 0) {
            embed.addFields({ name: t('modlog:permissions'), value: permChanges.join('\n') });
        }
    }

    return embed;
}

function buildMemberRoleAddEmbed(data, bot, t) {
    const { member, roles, moderator } = data;

    const embed = new EmbedBuilder()
        .setColor(0x6BCF7F)
        .setTitle(`${WE.add} ${t('modlog:member_roles_added')}`)
        .setThumbnail(member.user.displayAvatarURL())
        .setFooter({ text: "Waterfall", iconURL: moderator?.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({ name: t('modlog:member'), value: formatUser(member), inline: true });
    if (moderator) embed.addFields({ name: t('modlog:updated_by'), value: formatUser(moderator), inline: true });

    const roleList = roles.map(r => r.toString()).join(', ');
    embed.addFields({ name: t('modlog:roles_added'), value: roleList });

    return embed;
}

function buildMemberRoleRemoveEmbed(data, bot, t) {
    const { member, roles, moderator } = data;

    const embed = new EmbedBuilder()
        .setColor(0xFF6B6B)
        .setTitle(`${WE.trash} ${t('modlog:member_roles_removed')}`)
        .setThumbnail(member.user.displayAvatarURL())
        .setFooter({ text: "Waterfall", iconURL: moderator?.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({ name: t('modlog:member'), value: formatUser(member), inline: true });
    if (moderator) embed.addFields({ name: t('modlog:updated_by'), value: formatUser(moderator), inline: true });

    const roleList = roles.map(r => r.toString()).join(', ');
    embed.addFields({ name: t('modlog:roles_removed'), value: roleList });

    return embed;
}

function buildMemberNicknameChangeEmbed(data, bot, t) {
    const { member, oldNickname, newNickname, moderator } = data;

    const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle(`${WE.settings} ${t('modlog:nickname_changed')}`)
        .setThumbnail(member.user.displayAvatarURL())
        .setFooter({ text: "Waterfall", iconURL: moderator?.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({ name: t('modlog:member'), value: formatUser(member), inline: true });
    if (moderator) embed.addFields({ name: t('modlog:updated_by'), value: formatUser(moderator), inline: true });

    embed.addFields({ name: t('modlog:before'), value: oldNickname || t('modlog:none'), inline: false });
    embed.addFields({ name: t('modlog:after'), value: newNickname || t('modlog:none'), inline: false });

    return embed;
}

function buildStickerCreateEmbed(data, t) {
    const { sticker, moderator } = data;

    const embed = new EmbedBuilder()
        .setColor(0x6BCF7F)
        .setTitle(`${WE.add} ${t('modlog:sticker_created')}`)
        .setThumbnail(sticker.url)
        .setFooter({ text: "Waterfall", iconURL: moderator?.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({ name: t('modlog:sticker'), value: `\`${sticker.name}\``, inline: true });
    embed.addFields({ name: t('modlog:id'), value: sticker.id, inline: true });

    if (moderator) {
        embed.addFields({ name: t('modlog:created_by'), value: formatUser(moderator), inline: true });
    }

    return embed;
}

function buildChannelLockEmbed(data, bot, t) {
    const { channel, moderator, reason, durationText, all, lockedCount, guildId } = data;

    const embed = new EmbedBuilder()
        .setColor(0xEF4444)
        .setTitle(`${WE.locked} ${all ? (t('commands:lock.success_all_title') || 'Server Lockdown Activated') : (t('commands:lock.success_title') || 'Channel Locked')}`)
        .setFooter({ text: "Waterfall", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    if (all) {
        embed.addFields({ name: t('commands:lock.channels_locked') || 'Channels Locked', value: `${lockedCount}`, inline: true });
    } else if (channel) {
        embed.addFields({ name: t('modlog:channel') || 'Channel', value: formatChannel(channel, guildId), inline: true });
    }

    if (moderator) {
        embed.addFields({ name: t('modlog:moderator') || 'Moderator', value: formatUser(moderator), inline: true });
    }

    if (durationText) {
        embed.addFields({ name: t('commands:lock.duration') || 'Auto-Unlock', value: durationText, inline: true });
    }

    if (reason) {
        embed.addFields({ name: t('modlog:reason') || 'Reason', value: reason });
    }

    return embed;
}

function buildChannelUnlockEmbed(data, bot, t) {
    const { channel, moderator, reason, all, unlockedCount, guildId } = data;

    const embed = new EmbedBuilder()
        .setColor(0x10B981)
        .setTitle(`${WE.channel} ${all ? (t('commands:unlock.success_all_title') || 'Lockdown Lifted') : (t('commands:unlock.success_title') || 'Channel Unlocked')}`)
        .setFooter({ text: "Waterfall", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    if (all) {
        embed.addFields({ name: t('commands:unlock.channels_unlocked') || 'Channels Unlocked', value: `${unlockedCount}`, inline: true });
    } else if (channel) {
        embed.addFields({ name: t('modlog:channel') || 'Channel', value: formatChannel(channel, guildId), inline: true });
    }

    if (moderator) {
        embed.addFields({ name: t('modlog:moderator') || 'Moderator', value: formatUser(moderator), inline: true });
    }

    if (reason) {
        embed.addFields({ name: t('modlog:reason') || 'Reason', value: reason });
    }

    return embed;
}

function buildStickerDeleteEmbed(data, t) {
    const { sticker, moderator } = data;

    const embed = new EmbedBuilder()
        .setColor(0xFF6B6B)
        .setTitle(`${WE.trash} ${t('modlog:sticker_deleted')}`)
        .setThumbnail(sticker.url)
        .setFooter({ text: "Waterfall", iconURL: moderator?.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({ name: t('modlog:sticker'), value: sticker.name, inline: true });
    embed.addFields({ name: t('modlog:id'), value: sticker.id, inline: true });

    if (moderator) {
        embed.addFields({ name: t('modlog:deleted_by'), value: formatUser(moderator), inline: true });
    }

    return embed;
}

function buildStickerUpdateEmbed(data, t) {
    const { oldSticker, newSticker, moderator } = data;

    const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle(`${WE.settings} ${t('modlog:sticker_updated') || 'Sticker Updated'}`)
        .setThumbnail(newSticker.url)
        .setFooter({ text: "Waterfall", iconURL: moderator?.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({ name: t('modlog:sticker') || 'Sticker', value: `${newSticker.name} (${newSticker.id})`, inline: true });
    if (moderator) embed.addFields({ name: t('modlog:updated_by') || 'Updated By', value: formatUser(moderator), inline: true });

    const formatVal = (v) => {
        if (v === undefined || v === null || v === '') return t('modlog:none') || 'None';
        if (typeof v === 'boolean') return v ? t('modlog:yes') : t('modlog:no');
        return v;
    };

    if (oldSticker.name !== newSticker.name) {
        embed.addFields({ name: t('modlog:name') || 'Name', value: `${formatVal(oldSticker.name)} ➔ ${formatVal(newSticker.name)}`, inline: true });
    }
    if (oldSticker.description !== newSticker.description) {
        embed.addFields({ name: t('modlog:description') || 'Description', value: `${formatVal(oldSticker.description)} ➔ ${formatVal(newSticker.description)}`, inline: true });
    }
    if (oldSticker.tags !== newSticker.tags) {
        embed.addFields({ name: t('modlog:emoji') || 'Emoji', value: `${formatVal(oldSticker.tags)} ➔ ${formatVal(newSticker.tags)}`, inline: true });
    }

    return embed;
}

function getChannelIcon(type) {
    // 0:GuildText, 2:GuildVoice, 4:GuildCategory, 5:GuildAnnouncement, 13:GuildStageVoice, 15:GuildForum
    switch (type) {
        case 0: return WE.channel;
        case 2: return WE.voice;
        case 5: return WE.channel;
        case 13: return WE.stage;
        case 15: return WE.forum;
        default: return WE.channel;
    }
}

function getColorForAction(action) {
    const colors = {
        'PURGE': 0xFF9999,
        'BAN': 0xFF4757,
        'KICK': 0xFFA502,
        'TIMEOUT': 0xFFD93D,
        'WARN': 0xFFC312
    };
    return colors[action] || 0x5865F2;
}

function getEmojiForAction(action) {
    const emojis = {
        'PURGE': WE.trash,
        'BAN': WE.ban,
        'KICK': WE.leave,
        'TIMEOUT': WE.locked,
        'WARN': WE.warn
    };
    return emojis[action] || WE.settings;
}

function getPermissionChanges(oldChannel, newChannel, t) {
    const changes = [];
    const oldPerms = oldChannel.permissionOverwrites.cache;
    const newPerms = newChannel.permissionOverwrites.cache;

    const formatPerms = (perms) => perms.map(p => t(`permissions:${p}`) || p).join(', ');

    newPerms.forEach((overwrite, id) => {
        const oldOverwrite = oldPerms.get(id);
        const target = overwrite.type === 0 ? `<@&${id}>` : formatUser(id); // 0 = Role  1 = Member

        if (!oldOverwrite) {
            changes.push(t('modlog:perm_added', { target }));
            const allowed = overwrite.allow.toArray();
            const denied = overwrite.deny.toArray();
            if (allowed.length) changes.push(`> ✅ ${formatPerms(allowed)}`);
            if (denied.length) changes.push(`> ❌ ${formatPerms(denied)}`);
        } else if (!oldOverwrite.allow.equals(overwrite.allow) || !oldOverwrite.deny.equals(overwrite.deny)) {
            changes.push(t('modlog:perm_modified', { target }));

            const oldAllow = oldOverwrite.allow;
            const newAllow = overwrite.allow;
            const oldDeny = oldOverwrite.deny;
            const newDeny = overwrite.deny;

            const addedAllow = newAllow.remove(oldAllow).toArray();
            const removedAllow = oldAllow.remove(newAllow).toArray();
            const addedDeny = newDeny.remove(oldDeny).toArray();
            const removedDeny = oldDeny.remove(newDeny).toArray();

            if (addedAllow.length) changes.push(`> ✅ ${t('modlog:allowed')}: ${formatPerms(addedAllow)}`);
            if (removedAllow.length) changes.push(`> ➖ ${t('modlog:unallowed')}: ${formatPerms(removedAllow)}`);
            if (addedDeny.length) changes.push(`> ❌ ${t('modlog:denied')}: ${formatPerms(addedDeny)}`);
            if (removedDeny.length) changes.push(`> ➖ ${t('modlog:undenied')}: ${formatPerms(removedDeny)}`);
        }
    });

    oldPerms.forEach((overwrite, id) => {
        if (!newPerms.has(id)) {
            const target = overwrite.type === 0 ? `<@&${id}>` : formatUser(id);
            changes.push(t('modlog:perm_removed', { target }));
        }
    });

    return changes;
}

function buildThreadDeleteEmbed(data, t) {
    const { thread, moderator } = data;
    const isForum = thread.parent?.type === ChannelType.GuildForum;

    const embed = new EmbedBuilder()
        .setColor(0xFF6B6B)
        .setTitle(`${WE.trash} ${isForum ? (t('modlog:forum_post_deleted') || 'Forum Post Deleted') : (t('modlog:thread_deleted') || 'Thread Deleted')}`)
        .setFooter({ text: "Waterfall", iconURL: moderator?.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({ name: isForum ? (t('modlog:post_name') || 'Post Name') : (t('modlog:thread_name') || 'Thread Name'), value: thread.name, inline: true });
    embed.addFields({ name: t('modlog:id'), value: thread.id, inline: true });

    if (thread.parent) {
        embed.addFields({ name: t('modlog:parent_channel') || 'Parent Channel', value: formatChannel(thread.parent), inline: true });
    }

    if (moderator) {
        embed.addFields({ name: t('modlog:deleted_by'), value: formatUser(moderator), inline: true });
    }

    return embed;
}

function buildThreadUpdateEmbed(data, t) {
    const { newThread, changes, moderator } = data;
    const isForum = newThread.parent?.type === ChannelType.GuildForum;

    const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle(`${WE.forum} ${isForum ? (t('modlog:forum_post_updated') || 'Forum Post Updated') : (t('modlog:thread_updated') || 'Thread Updated')}`)
        .setFooter({ text: "Waterfall", iconURL: moderator?.displayAvatarURL() })
        .setTimestamp();

    embed.addFields({ name: isForum ? (t('modlog:post') || 'Post') : (t('modlog:thread') || 'Thread'), value: formatChannel(newThread), inline: true });

    if (moderator) {
        embed.addFields({ name: t('modlog:updated_by'), value: formatUser(moderator), inline: true });
    }

    if (changes && changes.length > 0) {
        const changeList = changes.map(c => {
            let fieldName = c.field;
            if (fieldName === 'name') fieldName = t('modlog:name') || 'Name';
            if (fieldName === 'archived') fieldName = t('modlog:thread_archived') || 'Archived';
            if (fieldName === 'locked') fieldName = t('modlog:thread_locked') || 'Locked';
            if (fieldName === 'slowmode') fieldName = t('modlog:thread_slowmode') || 'Slowmode';
            if (fieldName === 'auto_archive') fieldName = t('modlog:thread_auto_archive') || 'Auto Archive';
            if (fieldName === 'tags') fieldName = t('modlog:thread_tags') || 'Tags';

            const formatVal = (v) => {
                if (v === undefined || v === null || v === '') return t('modlog:none') || 'None';
                if (typeof v === 'boolean') return v ? t('modlog:yes') : t('modlog:no');
                return v;
            };
            return `**${fieldName}**: ${formatVal(c.old)} ➔ ${formatVal(c.new)}`;
        }).join('\n');
        embed.addFields({ name: t('modlog:changes'), value: changeList.substring(0, 1024) });
    }

    return embed;
}

function buildChannelHierarchyEmbed(data, bot, t) {
    const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle(`${WE.channel} ${t('modlog:hierarchy_updated')}`)
        .setFooter({ text: "Waterfall", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    if (data.mover) {
        const gId = data.mover.guildId || data.mover.guild?.id;
        let moverDesc = `${t('modlog:item_moved', { item: formatChannel(data.mover, gId) })}\n`;
        moverDesc += `${t('modlog:position_change', { old: data.mover.oldPos, new: data.mover.newPos })}\n`;

        if (data.mover.neighborAbove && data.mover.neighborBelow) {
            moverDesc += `📍 ${t('modlog:placed_between', { above: formatChannel(data.mover.neighborAbove, gId), below: formatChannel(data.mover.neighborBelow, gId) })}`;
        } else if (data.mover.neighborAbove) {
            moverDesc += `⬇️ ${t('modlog:placed_below', { target: formatChannel(data.mover.neighborAbove, gId) })}`;
        } else if (data.mover.neighborBelow) {
            moverDesc += `⬆️ ${t('modlog:placed_above', { target: formatChannel(data.mover.neighborBelow, gId) })}`;
        }

        embed.addFields({ name: t('modlog:primary_change'), value: moverDesc });
    } else if (data.changes && Array.isArray(data.changes)) {
        const value = data.changes.join('\n');
        embed.addFields({
            name: t('modlog:position_changes', { count: data.count }),
            value: value.length > 1024 ? value.substring(0, 1021) + '...' : value
        });
    } else {
        embed.addFields({
            name: t('modlog:position_changes', { count: data.count }),
            value: t('modlog:multiple_items_shifted') || "Multiple items shifted"
        });
    }

    if (data.moderator) {
        embed.addFields({ name: t('modlog:modified_by'), value: formatUser(data.moderator), inline: true });
    }

    return embed;
}

function buildRoleHierarchyEmbed(data, bot, t) {
    const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle(`${WE.role} ${t('modlog:hierarchy_updated')}`)
        .setFooter({ text: "Waterfall", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    if (data.mover) {
        let moverDesc = `${t('modlog:item_moved', { item: `<@&${data.mover.id}>` })}\n`;
        moverDesc += `${t('modlog:position_change', { old: data.mover.oldPos, new: data.mover.newPos })}\n`;

        if (data.mover.neighborAbove && data.mover.neighborBelow) {
            moverDesc += `📍 ${t('modlog:placed_between', { above: `<@&${data.mover.neighborAbove.id}>`, below: `<@&${data.mover.neighborBelow.id}>` })}`;
        } else if (data.mover.neighborAbove) {
            moverDesc += `⬇️ ${t('modlog:placed_below', { target: `<@&${data.mover.neighborAbove.id}>` })}`;
        } else if (data.mover.neighborBelow) {
            moverDesc += `⬆️ ${t('modlog:placed_above', { target: `<@&${data.mover.neighborBelow.id}>` })}`;
        }

        embed.addFields({ name: t('modlog:primary_change'), value: moverDesc });
    } else if (data.changes && Array.isArray(data.changes)) {
        const value = data.changes.join('\n');
        embed.addFields({
            name: t('modlog:position_changes', { count: data.count }),
            value: value.length > 1024 ? value.substring(0, 1021) + '...' : value
        });
    } else {
        embed.addFields({
            name: t('modlog:position_changes', { count: data.count }),
            value: t('modlog:multiple_items_shifted') || "Multiple items shifted"
        });
    }

    if (data.moderator) {
        embed.addFields({ name: t('modlog:modified_by'), value: formatUser(data.moderator), inline: true });
    }

    return embed;
}

function buildBotDetectionAlertEmbed(data, bot, t) {
    const { member, confidence, reasons, globalInfractions, riskLevel } = data;

    const embed = new EmbedBuilder()
        .setColor(0xfbbf24)
        .setTitle(`${WE.warn} ${t('modlog:bot_detection_alert') || 'Bot Detection Alert'}`)
        .setAuthor({
            name: member.user.tag,
            url: `https://discord.com/users/${member.user.id}`,
            iconURL: member.user.displayAvatarURL()
        })
        .setThumbnail(member.user.displayAvatarURL())
        .addFields(
            { name: t('modlog:user') || 'User', value: formatUser(member.user), inline: true },
            { name: t('modlog:confidence') || 'Confidence', value: `${confidence}%`, inline: true }
        )
        .setFooter({ text: "Waterfall - Bot Detection", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    if (reasons?.length > 0) {
        embed.addFields({
            name: t('modlog:detection_reasons') || 'Detection Reasons',
            value: reasons.map(r => `• ${r}`).join('\n').substring(0, 1024),
            inline: false
        });
    }

    if (globalInfractions > 0) {
        embed.addFields({
            name: t('modlog:global_infractions') || 'Global Infractions',
            value: `${globalInfractions} (${riskLevel || 'Unknown'})`,
            inline: true
        });
    }

    const accountAge = Date.now() - member.user.createdTimestamp;
    const ageString = accountAge < 3600000 ? `${Math.floor(accountAge / 60000)}m` :
        accountAge < 86400000 ? `${Math.floor(accountAge / 3600000)}h` :
            `${Math.floor(accountAge / 86400000)}d`;

    embed.addFields({
        name: t('modlog:account_age') || 'Account Age',
        value: ageString,
        inline: true
    });

    return embed;
}

function buildBotDetectionTimeoutEmbed(data, bot, t) {
    const { member, confidence, duration, reasons } = data;

    const durationStr = duration < 60000 ? `${Math.floor(duration / 1000)}s` :
        duration < 3600000 ? `${Math.floor(duration / 60000)}m` :
            duration < 86400000 ? `${Math.floor(duration / 3600000)}h` :
                `${Math.floor(duration / 86400000)}d`;

    const embed = new EmbedBuilder()
        .setColor(0xef4444)
        .setTitle(`${WE.ban} ${t('modlog:bot_detection_timeout') || 'Bot Detection Timeout'}`)
        .setAuthor({
            name: member.user.tag,
            url: `https://discord.com/users/${member.user.id}`,
            iconURL: member.user.displayAvatarURL()
        })
        .setThumbnail(member.user.displayAvatarURL())
        .addFields(
            { name: t('modlog:user') || 'User', value: formatUser(member.user), inline: true },
            { name: t('modlog:confidence') || 'Confidence', value: `${confidence}%`, inline: true },
            { name: t('modlog:duration') || 'Duration', value: durationStr, inline: true }
        )
        .setFooter({ text: "Waterfall - Bot Detection", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    if (reasons?.length > 0) {
        embed.addFields({
            name: t('modlog:detection_reasons') || 'Detection Reasons',
            value: reasons.map(r => `• ${r}`).join('\n').substring(0, 1024),
            inline: false
        });
    }

    return embed;
}

function buildBotDetectionKickEmbed(data, bot, t) {
    const { member, confidence, reasons } = data;

    const embed = new EmbedBuilder()
        .setColor(0xdc2626)
        .setTitle(`${WE.ban} ${t('modlog:bot_detection_kick') || 'Bot Detection Kick'}`)
        .setAuthor({
            name: member.user.tag,
            url: `https://discord.com/users/${member.user.id}`,
            iconURL: member.user.displayAvatarURL()
        })
        .setThumbnail(member.user.displayAvatarURL())
        .addFields(
            { name: t('modlog:user') || 'User', value: formatUser(member.user), inline: true },
            { name: t('modlog:confidence') || 'Confidence', value: `${confidence}%`, inline: true }
        )
        .setFooter({ text: "Waterfall - Bot Detection", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    if (reasons?.length > 0) {
        embed.addFields({
            name: t('modlog:detection_reasons') || 'Detection Reasons',
            value: reasons.map(r => `• ${r}`).join('\n').substring(0, 1024),
            inline: false
        });
    }

    return embed;
}

function buildAltDetectionAlertEmbed(data, bot, t) {
    const { member, potentialAlts, totalMatches } = data;

    const embed = new EmbedBuilder()
        .setColor(0x8b5cf6)
        .setTitle(`${WE.warn} ${t('modlog:alt_detection_alert') || 'Potential Alt Account Detected'}`)
        .setAuthor({
            name: member.user.tag,
            url: `https://discord.com/users/${member.user.id}`,
            iconURL: member.user.displayAvatarURL()
        })
        .setThumbnail(member.user.displayAvatarURL())
        .addFields(
            { name: t('modlog:user') || 'User', value: formatUser(member.user), inline: true }
        )
        .setFooter({ text: "Waterfall - Alt Detection", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    if (potentialAlts && potentialAlts.length > 0) {
        let description = "Potential Alt account of recently banned user(s):\n";

        for (const alt of potentialAlts) {
            const timeString = `<t:${Math.floor(new Date(alt.bannedAt).getTime() / 1000)}:R>`;
            description += `- ${formatUser(alt.userID)} (banned ${timeString})\n`;
        }

        if (totalMatches > potentialAlts.length) {
            description += `...and ${totalMatches - potentialAlts.length} more.`;
        }

        embed.setDescription(description);
    }

    embed.addFields({
        name: t('modlog:account_created') || 'Account Created',
        value: `<t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`,
        inline: true
    });

    return embed;
}

function buildAltDetectionTimeoutEmbed(data, bot, t) {
    const { member, confidence, duration, reasons } = data;

    const durationStr = duration < 60000 ? `${Math.floor(duration / 1000)}s` :
        duration < 3600000 ? `${Math.floor(duration / 60000)}m` :
            duration < 86400000 ? `${Math.floor(duration / 3600000)}h` :
                `${Math.floor(duration / 86400000)}d`;

    const embed = new EmbedBuilder()
        .setColor(0x8b5cf6)
        .setTitle(`${WE.ban} ${t('modlog:alt_detection_timeout') || 'Alt Account Timeout'}`)
        .setAuthor({
            name: member.user.tag,
            url: `https://discord.com/users/${member.user.id}`,
            iconURL: member.user.displayAvatarURL()
        })
        .setThumbnail(member.user.displayAvatarURL())
        .addFields(
            { name: t('modlog:user') || 'User', value: formatUser(member.user), inline: true },
            { name: t('modlog:confidence') || 'Confidence', value: `${confidence}%`, inline: true },
            { name: t('modlog:duration') || 'Duration', value: durationStr, inline: true }
        )
        .setFooter({ text: "Waterfall - Alt Detection", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    if (reasons?.length > 0) {
        embed.addFields({
            name: t('modlog:detection_reasons') || 'Detection Reasons',
            value: reasons.map(r => `• ${r}`).join('\n').substring(0, 1024),
            inline: false
        });
    }

    return embed;
}

function buildGuildIconUpdateEmbed(data, bot, t) {
    const { oldIconURL, newIconURL, moderator } = data;

    const embed = new EmbedBuilder()
        .setColor(0x6BCF7F)
        .setTitle(`${WE.settings} ${t('modlog:guild_icon_updated')}`)
        .setFooter({ text: "Waterfall", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    if (moderator) {
        embed.addFields({ name: t('modlog:updated_by'), value: formatUser(moderator), inline: true });
    }

    if (newIconURL) {
        embed.setThumbnail(newIconURL);
    }

    return embed;
}

function buildGuildBannerUpdateEmbed(data, bot, t) {
    const { oldBannerURL, newBannerURL, moderator } = data;

    const embed = new EmbedBuilder()
        .setColor(0x6BCF7F)
        .setTitle(`${WE.settings} ${t('modlog:guild_banner_updated')}`)
        .setFooter({ text: "Waterfall", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    if (moderator) {
        embed.addFields({ name: t('modlog:updated_by'), value: formatUser(moderator), inline: true });
    }

    if (newBannerURL) {
        embed.setImage(newBannerURL);
    }

    return embed;
}

function buildGuildNameUpdateEmbed(data, bot, t) {
    const { oldName, newName, moderator } = data;

    const embed = new EmbedBuilder()
        .setColor(0x6BCF7F)
        .setTitle(`${WE.settings} ${t('modlog:guild_name_updated')}`)
        .setFooter({ text: "Waterfall", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    if (moderator) {
        embed.addFields({ name: t('modlog:updated_by'), value: formatUser(moderator), inline: true });
    }

    embed.addFields(
        { name: t('modlog:before'), value: oldName || 'None', inline: true },
        { name: t('modlog:after'), value: newName || 'None', inline: true }
    );

    return embed;
}

function buildGuildDescriptionUpdateEmbed(data, bot, t) {
    const { oldDescription, newDescription, moderator } = data;

    const embed = new EmbedBuilder()
        .setColor(0x6BCF7F)
        .setTitle(`${WE.settings} ${t('modlog:guild_description_updated')}`)
        .setFooter({ text: "Waterfall", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    if (moderator) {
        embed.addFields({ name: t('modlog:updated_by'), value: formatUser(moderator), inline: true });
    }

    const oldDesc = funcs.truncate(oldDescription || t('modlog:none'), 1024);
    const newDesc = funcs.truncate(newDescription || t('modlog:none'), 1024);

    embed.addFields(
        { name: t('modlog:before'), value: oldDesc, inline: false },
        { name: t('modlog:after'), value: newDesc, inline: false }
    );

    return embed;
}

function buildGuildVanityURLUpdateEmbed(data, bot, t) {
    const { oldVanityURL, newVanityURL, moderator } = data;

    const embed = new EmbedBuilder()
        .setColor(0x6BCF7F)
        .setTitle(`${WE.invite} ${t('modlog:guild_vanity_url_updated')}`)
        .setFooter({ text: "Waterfall", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    if (moderator) {
        embed.addFields({ name: t('modlog:updated_by'), value: formatUser(moderator), inline: true });
    }

    embed.addFields(
        { name: t('modlog:before'), value: oldVanityURL ? `discord.gg/${oldVanityURL}` : t('modlog:none'), inline: true },
        { name: t('modlog:after'), value: newVanityURL ? `discord.gg/${newVanityURL}` : t('modlog:none'), inline: true }
    );

    return embed;
}

function buildGuildVerificationLevelUpdateEmbed(data, bot, t) {
    const { oldLevel, newLevel, moderator } = data;

    const verificationLevels = {
        0: t('modlog:verification_none'),
        1: t('modlog:verification_low'),
        2: t('modlog:verification_medium'),
        3: t('modlog:verification_high'),
        4: t('modlog:verification_very_high')
    };

    const embed = new EmbedBuilder()
        .setColor(0xFFA502)
        .setTitle(`${WE.settings} ${t('modlog:guild_verification_level_updated')}`)
        .setFooter({ text: "Waterfall", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    if (moderator) {
        embed.addFields({ name: t('modlog:updated_by'), value: formatUser(moderator), inline: true });
    }

    embed.addFields(
        { name: t('modlog:before'), value: verificationLevels[oldLevel] || `Level ${oldLevel}`, inline: true },
        { name: t('modlog:after'), value: verificationLevels[newLevel] || `Level ${newLevel}`, inline: true }
    );

    return embed;
}

function buildGuildLocaleUpdateEmbed(data, bot, t) {
    const { oldLocale, newLocale, moderator } = data;

    const embed = new EmbedBuilder()
        .setColor(0x6BCF7F)
        .setTitle(`${WE.settings} ${t('modlog:guild_locale_updated')}`)
        .setFooter({ text: "Waterfall", iconURL: bot.user.displayAvatarURL() })
        .setTimestamp();

    if (moderator) {
        embed.addFields({ name: t('modlog:updated_by'), value: formatUser(moderator), inline: true });
    }

    embed.addFields(
        { name: t('modlog:before'), value: oldLocale || t('modlog:none'), inline: true },
        { name: t('modlog:after'), value: newLocale || t('modlog:none'), inline: true }
    );

    return embed;
}
//
module.exports = {
    logAction,
    logEvent,
    waitForMessageDeleteLog
};


// contributors: @relentiousdragon
