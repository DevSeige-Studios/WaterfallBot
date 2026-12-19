const mongoose = require("mongoose");

const reportedMessageSchema = mongoose.Schema({
    guildId: { type: String, required: true },
    messageId: { type: String, required: true },
    reporters: [{
        _id: false,
        reporterId: { type: String, required: true },
        reportedAt: { type: Date, required: true }
    }],
    windowStartedAt: Date,
    blockedUntil: Date,
    expiresAt: Date
}, { versionKey: false });

reportedMessageSchema.index({ guildId: 1, messageId: 1 }, { unique: true });
reportedMessageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
//
module.exports = mongoose.models.reportedMessages || mongoose.model("reportedMessages", reportedMessageSchema);
