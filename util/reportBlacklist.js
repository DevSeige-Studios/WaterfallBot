const { Server } = require("../schemas/servers.js");

const BLACKLIST_DURATIONS = {
    "1d": 24 * 60 * 60 * 1000,
    "7d": 7 * 24 * 60 * 60 * 1000,
    "30d": 30 * 24 * 60 * 60 * 1000,
    forever: null
};
//
function getActiveReportBlacklist(serverData, userId) {
    const entries = serverData?.reportBlacklist;
    if (!Array.isArray(entries) || entries.length === 0) return null;

    const now = Date.now();
    return entries.find(entry =>
        entry.userID === userId &&
        (!entry.expiresAt || new Date(entry.expiresAt).getTime() > now)
    ) || null;
}

function getActiveBlacklists(serverData) {
    const entries = serverData?.reportBlacklist;
    if (!Array.isArray(entries) || entries.length === 0) return [];

    const now = Date.now();
    return entries.filter(entry =>
        !entry.expiresAt || new Date(entry.expiresAt).getTime() > now
    );
}

async function blacklistReporter(guildId, userId, durationMs, reason = null, moderatorId = null) {
    const expiresAt = durationMs ? new Date(Date.now() + durationMs) : null;
    await Server.updateOne(
        { serverID: guildId },
        { $pull: { reportBlacklist: { userID: userId } } },
        { upsert: true }
    );
    await Server.updateOne(
        { serverID: guildId },
        {
            $push: {
                reportBlacklist: {
                    userID: userId,
                    expiresAt,
                    reason,
                    moderatorID: moderatorId,
                    createdAt: new Date()
                }
            }
        }
    );
    return { userID: userId, expiresAt, reason, moderatorID: moderatorId };
}

async function unblacklistReporter(guildId, userId) {
    const result = await Server.updateOne(
        { serverID: guildId },
        { $pull: { reportBlacklist: { userID: userId } } }
    );
    return (result?.modifiedCount || 0) > 0;
}
//
module.exports = {
    BLACKLIST_DURATIONS,
    getActiveReportBlacklist,
    getActiveBlacklists,
    blacklistReporter,
    unblacklistReporter
};
