const { ChannelType, PermissionsBitField } = require('discord.js');

const LOCKABLE_TYPES = new Set([
    ChannelType.GuildText,
    ChannelType.GuildAnnouncement,
    ChannelType.GuildForum
]);

// Map<`${guildId}:${channelId}`, { previousState: boolean | null, timer: NodeJS.Timeout | null }>
const activeLocks = new Map();
// Map<`${guildId}:${channelId}`, number> (expiry timestamp for suppressing raw channelUpdate overwrite log)
const suppressedOverwriteLogs = new Map();
//s
function markOverwriteLogSuppressed(guildId, channelId, ttlMs = 8000) {
    suppressedOverwriteLogs.set(getKey(guildId, channelId), Date.now() + ttlMs);
}

function isOverwriteLogSuppressed(guildId, channelId) {
    const key = getKey(guildId, channelId);
    const expiresAt = suppressedOverwriteLogs.get(key);
    if (!expiresAt) return false;
    if (Date.now() > expiresAt) {
        suppressedOverwriteLogs.delete(key);
        return false;
    }
    return true;
}

function getKey(guildId, channelId) {
    return `${guildId}:${channelId}`;
}

function isLockableChannel(channel) {
    return Boolean(channel && LOCKABLE_TYPES.has(channel.type) && channel.permissionOverwrites);
}

function getSendMessagesState(channel, everyoneId) {
    const overwrite = channel.permissionOverwrites.cache.get(everyoneId);
    if (!overwrite) return null;
    if (overwrite.allow.has(PermissionsBitField.Flags.SendMessages)) return true;
    if (overwrite.deny.has(PermissionsBitField.Flags.SendMessages)) return false;
    return null;
}

function isChannelLocked(channel, everyoneId) {
    const overwrite = channel.permissionOverwrites?.cache?.get(everyoneId);
    return Boolean(overwrite?.deny?.has(PermissionsBitField.Flags.SendMessages));
}

function isPublicChannel(channel, everyoneRole) {
    if (!isLockableChannel(channel)) return false;
    const perms = channel.permissionsFor(everyoneRole);
    return Boolean(perms?.has(PermissionsBitField.Flags.ViewChannel));
}

function clearLockTimer(guildId, channelId) {
    const key = getKey(guildId, channelId);
    const entry = activeLocks.get(key);
    if (entry?.timer) {
        clearTimeout(entry.timer);
        entry.timer = null;
    }
}

async function lockChannel(channel, guild, reason, durationMs = null, onAutoUnlockError = null) {
    const everyoneRole = guild.roles.everyone;
    const key = getKey(guild.id, channel.id);

    let entry = activeLocks.get(key);
    if (!entry) {
        entry = {
            previousState: getSendMessagesState(channel, everyoneRole.id),
            timer: null
        };
        activeLocks.set(key, entry);
    }

    clearLockTimer(guild.id, channel.id);
    markOverwriteLogSuppressed(guild.id, channel.id);

    await channel.permissionOverwrites.edit(
        everyoneRole,
        { SendMessages: false },
        { reason }
    );

    if (durationMs && durationMs > 0) {
        entry.timer = setTimeout(async () => {
            try {
                const freshChannel = await guild.channels.fetch(channel.id).catch(() => null);
                if (freshChannel && isChannelLocked(freshChannel, everyoneRole.id)) {
                    await unlockChannel(freshChannel, guild, 'Auto-unlock: lock duration expired');
                } else {
                    activeLocks.delete(key);
                }
            } catch (err) {
                if (onAutoUnlockError) onAutoUnlockError(err);
            }
        }, durationMs);
        if (typeof entry.timer.unref === 'function') entry.timer.unref();
    }
}

async function unlockChannel(channel, guild, reason) {
    const everyoneRole = guild.roles.everyone;
    const key = getKey(guild.id, channel.id);
    const entry = activeLocks.get(key);

    clearLockTimer(guild.id, channel.id);
    const restoreState = entry ? entry.previousState : null;
    activeLocks.delete(key);
    markOverwriteLogSuppressed(guild.id, channel.id);

    await channel.permissionOverwrites.edit(
        everyoneRole,
        { SendMessages: restoreState },
        { reason }
    );
}

function clearActiveLock(guildId, channelId) {
    const key = getKey(guildId, channelId);
    if (!activeLocks.has(key)) return;
    clearLockTimer(guildId, channelId);
    activeLocks.delete(key);
}

function syncChannelOverwriteUpdate(oldChannel, newChannel) {
    if (!newChannel?.guild) return;
    const everyoneId = newChannel.guild.roles.everyone.id;
    const key = getKey(newChannel.guild.id, newChannel.id);
    if (!activeLocks.has(key)) return;

    const wasLocked = isChannelLocked(oldChannel, everyoneId);
    const isNowLocked = isChannelLocked(newChannel, everyoneId);
    if (wasLocked && !isNowLocked) {
        clearActiveLock(newChannel.guild.id, newChannel.id);
    }
}
//
module.exports = {
    isLockableChannel,
    isChannelLocked,
    isPublicChannel,
    lockChannel,
    unlockChannel,
    clearActiveLock,
    syncChannelOverwriteUpdate,
    isOverwriteLogSuppressed
};
