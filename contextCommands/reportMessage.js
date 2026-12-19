const {
    ContextMenuCommandBuilder,
    ApplicationCommandType,
    PermissionsBitField,
    MessageFlags,
    ContainerBuilder,
    SectionBuilder,
    TextDisplayBuilder,
    ThumbnailBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    LabelBuilder,
    StringSelectMenuBuilder,
    StringSelectMenuOptionBuilder,
    TextInputBuilder,
    TextInputStyle,
    ComponentType
} = require("discord.js");
const e = require("../data/emoji.js");
const commandMeta = require("../util/i18n.js").getCommandMetadata();
const { i18n } = require("../util/i18n.js");
const { Server } = require("../schemas/servers.js");
const ReportedMessages = require("../schemas/reportedMessages.js");
const Infractions = require("../schemas/infractions.js");
const { processWarning } = require("../slashCommands/mod/warn.js");
const { BLACKLIST_DURATIONS, getActiveReportBlacklist, blacklistReporter } = require("../util/reportBlacklist.js");

const REPORT_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const REPORT_THRESHOLD = 3;
const MIN_ACCOUNT_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MIN_SERVER_TENURE_MS = 15 * 60 * 1000;
let reportIndexesPromise = null;

function isMemberTimedOut(member) {
    if (!member) return false;
    if (typeof member.isCommunicationDisabled === "function") {
        return member.isCommunicationDisabled();
    }
    return Boolean(member.communicationDisabledUntilTimestamp && member.communicationDisabledUntilTimestamp > Date.now());
}

const CATEGORY_KEYS = [
    { value: "spam", key: "cat_spam" },
    { value: "harassment", key: "cat_harassment" },
    { value: "nsfw", key: "cat_nsfw" },
    { value: "threats", key: "cat_threats" },
    { value: "rules", key: "cat_rules" },
    { value: "other", key: "cat_other" }
];
//
async function isReportUnavailable(guildId, messageId, reporterId) {
    const report = await ReportedMessages.findOne({ guildId, messageId })
        .select("reporters blockedUntil expiresAt")
        .lean();
    if (!report) return false;

    const now = new Date();
    if (report.blockedUntil && report.blockedUntil > now) return true;
    if (report.expiresAt && report.expiresAt <= now) return false;
    return report.reporters?.some(reporter => reporter.reporterId === reporterId) || false;
}

async function ensureReportIndexes() {
    if (!reportIndexesPromise) {
        reportIndexesPromise = ReportedMessages.createIndexes();
    }

    try {
        await reportIndexesPromise;
    } catch (error) {
        reportIndexesPromise = null;
        throw error;
    }
}

async function reserveMessageReport(guildId, messageId, reporterId) {
    await ensureReportIndexes();

    const now = new Date();
    const cooldownUntil = new Date(now.getTime() + REPORT_COOLDOWN_MS);
    const expiredCycle = {
        $or: [
            { expiresAt: { $exists: false } },
            { expiresAt: { $lte: now } },
            {
                expiresAt: { $gt: now },
                windowStartedAt: { $exists: false }
            }
        ]
    };
    const availableCycle = {
        $or: [
            expiredCycle,
            {
                expiresAt: { $gt: now },
                $or: [{ blockedUntil: { $exists: false } }, { blockedUntil: null }],
                reporters: { $not: { $elemMatch: { reporterId } } }
            }
        ]
    };

    for (let attempt = 0; attempt < 5; attempt++) {
        const current = await ReportedMessages.findOne({ guildId, messageId })
            .select("reporters blockedUntil expiresAt windowStartedAt")
            .lean();
        if (current) {
            if (current.blockedUntil && current.blockedUntil > now) return null;
            if (
                current.expiresAt > now &&
                current.windowStartedAt &&
                current.reporters?.some(reporter => reporter.reporterId === reporterId)
            ) {
                return null;
            }
        }

        try {
            // Count distinct reporters and activate the cooldown atomically across shards.
            return await ReportedMessages.findOneAndUpdate(
                { guildId, messageId, ...availableCycle },
                [
                    {
                        $set: {
                            reporters: {
                                $cond: [
                                    {
                                        $or: [
                                            { $lte: [{ $ifNull: ["$expiresAt", new Date(0)] }, now] },
                                            { $eq: [{ $type: "$windowStartedAt" }, "missing"] }
                                        ]
                                    },
                                    [{ reporterId, reportedAt: now }],
                                    {
                                        $concatArrays: [
                                            { $ifNull: ["$reporters", []] },
                                            [{ reporterId, reportedAt: now }]
                                        ]
                                    }
                                ]
                            },
                            windowStartedAt: {
                                $cond: [
                                    {
                                        $or: [
                                            { $lte: [{ $ifNull: ["$expiresAt", new Date(0)] }, now] },
                                            { $eq: [{ $type: "$windowStartedAt" }, "missing"] }
                                        ]
                                    },
                                    now,
                                    "$windowStartedAt"
                                ]
                            }
                        }
                    },
                    {
                        $set: {
                            blockedUntil: {
                                $cond: [
                                    { $gte: [{ $size: "$reporters" }, REPORT_THRESHOLD] },
                                    cooldownUntil,
                                    "$$REMOVE"
                                ]
                            },
                            expiresAt: {
                                $cond: [
                                    { $gte: [{ $size: "$reporters" }, REPORT_THRESHOLD] },
                                    cooldownUntil,
                                    { $add: ["$windowStartedAt", REPORT_COOLDOWN_MS] }
                                ]
                            }
                        }
                    }
                ],
                { new: true, upsert: true }
            );
        } catch (error) {
            if (error.code !== 11000) throw error;
        }
    }

    throw new Error(`Could not reserve message report for ${guildId}/${messageId} after concurrent updates.`);
}

async function releaseMessageReport(guildId, messageId, reporterId, reportedAt) {
    await ReportedMessages.updateOne(
        { guildId, messageId },
        [
            {
                $set: {
                    reporters: {
                        $filter: {
                            input: { $ifNull: ["$reporters", []] },
                            as: "report",
                            cond: {
                                $not: [{
                                    $and: [
                                        { $eq: ["$$report.reporterId", reporterId] },
                                        { $eq: ["$$report.reportedAt", reportedAt] }
                                    ]
                                }]
                            }
                        }
                    }
                }
            },
            {
                $set: {
                    blockedUntil: {
                        $cond: [
                            { $gte: [{ $size: "$reporters" }, REPORT_THRESHOLD] },
                            "$blockedUntil",
                            "$$REMOVE"
                        ]
                    },
                    expiresAt: {
                        $cond: [
                            { $gte: [{ $size: "$reporters" }, REPORT_THRESHOLD] },
                            "$expiresAt",
                            { $add: ["$windowStartedAt", REPORT_COOLDOWN_MS] }
                        ]
                    }
                }
            }
        ]
    );
}

async function getReportLogChannel(bot, guild, serverData) {
    const reportConfig = serverData?.logs?.reports;
    const channelId = reportConfig?.channelId;
    if (!channelId || !Array.isArray(reportConfig?.webhook) || reportConfig.webhook.length !== 2) return null;
    const channel = guild.channels.cache.get(channelId) || await guild.channels.fetch(channelId).catch(() => null);
    if (!channel || !channel.isTextBased()) return null;
    const me = guild.members.me;
    const perms = channel.permissionsFor(me);
    if (!perms?.has(PermissionsBitField.Flags.ViewChannel) || !perms?.has(PermissionsBitField.Flags.SendMessages)) {
        return { channel, unwritable: true };
    }
    return { channel, unwritable: false };
}

function formatMessageSnapshot(message, tS) {
    const raw = (message.content || "").trim();
    const safeContent = raw
        ? (raw.length > 800 ? `${raw.slice(0, 797)}...` : raw).replace(/```/g, "`\u200b``")
        : tS("commands:reportMessage.no_text_content");

    const lines = [
        `**${tS("commands:reportMessage.message_content")}:**`,
        raw ? `>>> ${safeContent}` : safeContent
    ];

    if (message.attachments?.size > 0) {
        lines.push(`-# ${tS("commands:reportMessage.attachments_note", { count: message.attachments.size })}`);
    }
    lines.push(`-# <t:${Math.floor(message.createdTimestamp / 1000)}:F>`);
    return lines.join("\n");
}

function buildAlertCard(message, reporter, categories, reason, tS) {
    const author = message.author;
    const categoryLabels = categories.map(val => {
        const found = CATEGORY_KEYS.find(c => c.value === val);
        return found ? `\`${tS(`commands:reportMessage.${found.key}`)}\`` : `\`${val}\``;
    }).join(", ");

    const headerSection = new SectionBuilder()
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(author.displayAvatarURL({ size: 256 })))
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`# ${e.warning} ${tS("commands:reportMessage.alert_title")}`),
            new TextDisplayBuilder().setContent(
                [
                    `**${tS("commands:reportMessage.reported_user")}:** <@${author.id}> (\`${author.tag}\`)`,
                    `**${tS("commands:reportMessage.reported_by")}:** <@${reporter.id}> (\`${reporter.tag}\`)`,
                    `**${tS("commands:reportMessage.channel")}:** <#${message.channelId}>`
                ].join("\n")
            )
        );

    const detailsText = new TextDisplayBuilder().setContent(
        [
            `**${tS("commands:reportMessage.categories_label")}:** ${categoryLabels}`,
            `**${tS("commands:reportMessage.reason_label")}:** ${reason}`
        ].join("\n")
    );

    const snapshotText = new TextDisplayBuilder().setContent(formatMessageSnapshot(message, tS));

    const actionRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setLabel(tS("commands:reportMessage.btn_jump"))
            .setStyle(ButtonStyle.Link)
            .setURL(message.url),
        new ButtonBuilder()
            .setCustomId(`report_action_warn_${author.id}_${message.channelId}_${message.id}`)
            .setLabel(tS("commands:reportMessage.btn_warn"))
            .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
            .setCustomId(`report_action_timeout_${author.id}_${message.channelId}_${message.id}`)
            .setLabel(tS("commands:reportMessage.btn_timeout"))
            .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
            .setCustomId(`report_action_delete_${author.id}_${message.channelId}_${message.id}`)
            .setLabel(tS("commands:reportMessage.btn_delete"))
            .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
            .setCustomId(`report_action_blacklist_${reporter.id}_${message.channelId}_${message.id}`)
            .setLabel(tS("commands:reportMessage.btn_blacklist_reporter"))
            .setStyle(ButtonStyle.Danger)
    );

    return new ContainerBuilder()
        .setAccentColor(0xEF4444)
        .addSectionComponents(headerSection)
        .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
        .addTextDisplayComponents(detailsText)
        .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
        .addTextDisplayComponents(snapshotText)
        .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
        .addActionRowComponents(actionRow)
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`-# Waterfall • Message ID: ${message.id}`)
        );
}

async function markActionOnAlert(alertMessage, customIdToDisable, statusLine) {
    try {
        if (!alertMessage?.editable || !alertMessage.components?.length) return;
        const containerJson = alertMessage.components[0].toJSON();
        if (!Array.isArray(containerJson.components)) return;

        for (const comp of containerJson.components) {
            if (comp.type === ComponentType.ActionRow && Array.isArray(comp.components)) {
                for (const btn of comp.components) {
                    if (btn.custom_id && (btn.custom_id === customIdToDisable || btn.custom_id.startsWith(customIdToDisable))) {
                        btn.disabled = true;
                    }
                }
            }
        }

        const lastComp = containerJson.components[containerJson.components.length - 1];
        if (lastComp && lastComp.type === ComponentType.TextDisplay) {
            lastComp.content = `${lastComp.content}\n-# ${e.pixel_check} ${statusLine}`;
        }

        await alertMessage.edit({
            components: [containerJson],
            flags: MessageFlags.IsComponentsV2
        });
    } catch {
        //
    }
}
//
module.exports = {
    data: new ContextMenuCommandBuilder()
        .setName("Report to Mods")
        .setNameLocalizations(commandMeta.reportMessage?.name || {})
        .setType(ApplicationCommandType.Message)
        .setDefaultMemberPermissions(PermissionsBitField.Flags.ViewChannel | PermissionsBitField.Flags.SendMessages),
    integration_types: [0],
    contexts: [0],
    dev: false,
    mod: false,
    beta: false,
    explicit: false,

    async execute(bot, interaction, funcs, settings, logger, t) {
        if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ViewChannel | PermissionsBitField.Flags.SendMessages)) {
            return interaction.reply({
                content: `${e.deny} ${t("commands:reportMessage.error_no_perm")}`,
                flags: MessageFlags.Ephemeral
            });
        }

        if (isMemberTimedOut(interaction.member)) {
            return interaction.reply({
                content: `${e.deny} ${t("commands:reportMessage.error_timed_out")}`,
                flags: MessageFlags.Ephemeral
            });
        }

        if (Date.now() - interaction.user.createdTimestamp < MIN_ACCOUNT_AGE_MS) {
            return interaction.reply({
                content: `${e.pixel_cross} ${t("commands:reportMessage.error_account_age")}`,
                flags: MessageFlags.Ephemeral
            });
        }

        if (!interaction.member?.joinedTimestamp || (Date.now() - interaction.member.joinedTimestamp < MIN_SERVER_TENURE_MS)) {
            return interaction.reply({
                content: `${e.pixel_cross} ${t("commands:reportMessage.error_server_tenure")}`,
                flags: MessageFlags.Ephemeral
            });
        }

        const targetMessage = interaction.targetMessage;

        if (targetMessage.author.id === interaction.user.id) {
            return interaction.reply({
                content: `${e.pixel_cross} ${t("commands:reportMessage.error_self")}`,
                flags: MessageFlags.Ephemeral
            });
        }

        if (targetMessage.author.id === bot.user.id) {
            return interaction.reply({
                content: `${e.pixel_cross} ${t("commands:reportMessage.error_bot")}`,
                flags: MessageFlags.Ephemeral
            });
        }

        if (targetMessage.author.bot) {
            return interaction.reply({
                content: `${e.pixel_cross} ${t("commands:reportMessage.error_other_bot")}`,
                flags: MessageFlags.Ephemeral
            });
        }

        if (await isReportUnavailable(interaction.guildId, targetMessage.id, interaction.user.id)) {
            return interaction.reply({
                content: `${e.warning} ${t("commands:reportMessage.error_cooldown")}`,
                flags: MessageFlags.Ephemeral
            });
        }

        const serverData = await Server.findOne({ serverID: interaction.guildId }).lean().maxTimeMS(5000);
        const blacklistEntry = getActiveReportBlacklist(serverData, interaction.user.id);
        if (blacklistEntry) {
            const msg = blacklistEntry.expiresAt
                ? t("commands:reportMessage.error_blacklisted_until", { time: Math.floor(new Date(blacklistEntry.expiresAt).getTime() / 1000) })
                : t("commands:reportMessage.error_blacklisted_perm");
            return interaction.reply({
                content: `${e.deny} ${msg}`,
                flags: MessageFlags.Ephemeral
            });
        }

        const reportLogTarget = await getReportLogChannel(bot, interaction.guild, serverData);
        if (!reportLogTarget) {
            return interaction.reply({
                content: `${e.pixel_cross} ${t("commands:reportMessage.error_not_configured")}`,
                flags: MessageFlags.Ephemeral
            });
        }
        if (reportLogTarget.unwritable) {
            return interaction.reply({
                content: `${e.pixel_cross} ${t("commands:reportMessage.error_channel_unwritable")}`,
                flags: MessageFlags.Ephemeral
            });
        }

        const categorySelect = new StringSelectMenuBuilder()
            .setCustomId("categories")
            .setPlaceholder(t("commands:reportMessage.modal_category_placeholder").slice(0, 100))
            .setMinValues(1)
            .setMaxValues(3)
            .setRequired(true)
            .addOptions(
                CATEGORY_KEYS.map(c =>
                    new StringSelectMenuOptionBuilder()
                        .setLabel(t(`commands:reportMessage.${c.key}`).slice(0, 100))
                        .setValue(c.value)
                )
            );

        const categoryLabel = new LabelBuilder()
            .setLabel(t("commands:reportMessage.modal_category_label").slice(0, 45))
            .setDescription(t("commands:reportMessage.modal_category_desc").slice(0, 100))
            .setStringSelectMenuComponent(categorySelect);

        const reasonInput = new TextInputBuilder()
            .setCustomId("reason")
            .setStyle(TextInputStyle.Paragraph)
            .setPlaceholder(t("commands:reportMessage.modal_reason_placeholder").slice(0, 100))
            .setRequired(true)
            .setMinLength(5)
            .setMaxLength(500);

        const reasonLabel = new LabelBuilder()
            .setLabel(t("commands:reportMessage.modal_reason_label").slice(0, 45))
            .setDescription(t("commands:reportMessage.modal_reason_desc").slice(0, 100))
            .setTextInputComponent(reasonInput);

        const targetInfoText = new TextDisplayBuilder()
            .setContent(
                [
                    t("commands:reportMessage.modal_target_info", {
                        user: targetMessage.author.tag,
                        channelId: targetMessage.channelId
                    }),
                    `-# ${t("commands:reportMessage.modal_discord_disclaimer")}`
                ].join("\n")
            );

        const confirmCheckboxLabel = {
            type: ComponentType.Label,
            label: t("commands:reportMessage.modal_confirm_label").slice(0, 45),
            description: t("commands:reportMessage.modal_confirm_desc").slice(0, 100),
            component: {
                type: 23, 
                custom_id: "confirm_valid",
                default: false
            }
        };

        const modalPayload = {
            custom_id: `report_msg_modal_${targetMessage.channelId}_${targetMessage.id}`,
            title: t("commands:reportMessage.modal_title").slice(0, 45),
            components: [
                targetInfoText,
                categoryLabel,
                reasonLabel,
                confirmCheckboxLabel
            ]
        };

        await interaction.showModal(modalPayload);
    },

    async handleModal(bot, interaction, t, logger) {
        if (isMemberTimedOut(interaction.member)) {
            return interaction.reply({
                content: `${e.deny} ${t("commands:reportMessage.error_timed_out")}`,
                flags: MessageFlags.Ephemeral
            });
        }

        const confirmField = interaction.fields.getField("confirm_valid");
        if (confirmField?.value !== true) {
            return interaction.reply({
                content: `${e.pixel_cross} ${t("commands:reportMessage.error_confirm_required")}`,
                flags: MessageFlags.Ephemeral
            });
        }

        const parts = interaction.customId.split("_");
        const channelId = parts[3];
        const messageId = parts[4];

        if (await isReportUnavailable(interaction.guildId, messageId, interaction.user.id)) {
            return interaction.reply({
                content: `${e.warning} ${t("commands:reportMessage.error_cooldown")}`,
                flags: MessageFlags.Ephemeral
            });
        }

        const categories = interaction.fields.getStringSelectValues("categories");
        const reason = interaction.fields.getTextInputValue("reason").trim();

        const serverData = await Server.findOne({ serverID: interaction.guildId }).lean().maxTimeMS(5000);
        const blacklistEntry = getActiveReportBlacklist(serverData, interaction.user.id);
        if (blacklistEntry) {
            const msg = blacklistEntry.expiresAt
                ? t("commands:reportMessage.error_blacklisted_until", { time: Math.floor(new Date(blacklistEntry.expiresAt).getTime() / 1000) })
                : t("commands:reportMessage.error_blacklisted_perm");
            return interaction.reply({
                content: `${e.deny} ${msg}`,
                flags: MessageFlags.Ephemeral
            });
        }

        const reportLogTarget = await getReportLogChannel(bot, interaction.guild, serverData);
        if (!reportLogTarget) {
            return interaction.reply({
                content: `${e.pixel_cross} ${t("commands:reportMessage.error_not_configured")}`,
                flags: MessageFlags.Ephemeral
            });
        }
        if (reportLogTarget.unwritable) {
            return interaction.reply({
                content: `${e.pixel_cross} ${t("commands:reportMessage.error_channel_unwritable")}`,
                flags: MessageFlags.Ephemeral
            });
        }

        const targetChannel = interaction.guild.channels.cache.get(channelId)
            || await interaction.guild.channels.fetch(channelId).catch(() => null);
        const targetMessage = targetChannel?.isTextBased()
            ? await targetChannel.messages.fetch(messageId).catch(() => null)
            : null;

        if (!targetMessage) {
            return interaction.reply({
                content: `${e.pixel_cross} ${t("commands:reportMessage.error_message_not_found")}`,
                flags: MessageFlags.Ephemeral
            });
        }

        const tS = i18n.getFixedT(serverData?.language || "en");
        const alertCard = buildAlertCard(targetMessage, interaction.user, categories, reason, tS);

        const reportRecord = await reserveMessageReport(interaction.guildId, targetMessage.id, interaction.user.id);
        if (!reportRecord) {
            return interaction.reply({
                content: `${e.warning} ${t("commands:reportMessage.error_cooldown")}`,
                flags: MessageFlags.Ephemeral
            });
        }

        try {
            await reportLogTarget.channel.send({
                components: [alertCard],
                flags: MessageFlags.IsComponentsV2,
                allowedMentions: { parse: [] }
            });
        } catch (error) {
            await releaseMessageReport(
                interaction.guildId,
                targetMessage.id,
                interaction.user.id,
                reportRecord.reporters.find(reporter => reporter.reporterId === interaction.user.id)?.reportedAt
            );
            throw error;
        }

        const confirmContainer = new ContainerBuilder()
            .setAccentColor(0x22C55E)
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(`## ${e.pixel_check} ${t("commands:reportMessage.submitted_title")}`),
                new TextDisplayBuilder().setContent(t("commands:reportMessage.submitted_desc"))
            )
            .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
            .addTextDisplayComponents(new TextDisplayBuilder().setContent("-# Waterfall"));

        await interaction.reply({
            components: [confirmContainer],
            flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2
        });
    },

    async handleButton(bot, interaction, t, logger) {
        const parts = interaction.customId.split("_");
        // report_action_<type>_<authorId>_<channelId>_<messageId>
        const actionType = parts[2];
        const targetUserId = parts[3];
        const channelId = parts[4];
        const messageId = parts[5];

        if (actionType === "warn") {
            if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ModerateMembers)) {
                return interaction.reply({
                    content: `${e.deny} ${t("commands:reportMessage.error_no_perm_mod")}`,
                    flags: MessageFlags.Ephemeral
                });
            }

            const targetUser = await bot.users.fetch(targetUserId).catch(() => null);
            if (!targetUser) {
                return interaction.reply({
                    content: `${e.pixel_cross} User not found.`,
                    flags: MessageFlags.Ephemeral
                });
            }

            if (targetUser.bot) {
                return interaction.reply({
                    content: `${e.pixel_cross} ${t("commands:warn.error_bot")}`,
                    flags: MessageFlags.Ephemeral
                });
            }

            if (targetUser.id === interaction.user.id) {
                return interaction.reply({
                    content: `${e.pixel_cross} ${t("commands:warn.error_self")}`,
                    flags: MessageFlags.Ephemeral
                });
            }

            const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
            if (member && member.roles.highest.position >= interaction.member.roles.highest.position && interaction.user.id !== interaction.guild.ownerId) {
                return interaction.reply({
                    content: `${e.pixel_cross} ${t("commands:warn.error_hierarchy")}`,
                    flags: MessageFlags.Ephemeral
                });
            }

            const warnReason = `Reported message in <#${channelId}> (ID: ${messageId})`;
            await processWarning(bot, interaction, targetUser, warnReason, t, logger);

            const serverData = await Server.findOne({ serverID: interaction.guildId }).lean().maxTimeMS(5000);
            const tS = i18n.getFixedT(serverData?.language || "en");
            await markActionOnAlert(
                interaction.message,
                interaction.customId,
                tS("commands:reportMessage.action_warned", { mod: interaction.user.tag })
            );
            return;
        }

        if (actionType === "timeout") {
            if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ModerateMembers)) {
                return interaction.reply({
                    content: `${e.deny} ${t("commands:reportMessage.error_no_perm_mod")}`,
                    flags: MessageFlags.Ephemeral
                });
            }

            const member = await interaction.guild.members.fetch(targetUserId).catch(() => null);
            if (!member) {
                return interaction.reply({
                    content: `${e.pixel_cross} ${t("commands:timeout.error_not_found")}`,
                    flags: MessageFlags.Ephemeral
                });
            }

            if (member.id === interaction.guild.ownerId) {
                return interaction.reply({
                    content: `${e.pixel_cross} ${t("commands:timeout.error_owner")}`,
                    flags: MessageFlags.Ephemeral
                });
            }

            if (member.roles.highest.position >= interaction.member.roles.highest.position && interaction.user.id !== interaction.guild.ownerId) {
                return interaction.reply({
                    content: `${e.pixel_cross} ${t("commands:timeout.error_hierarchy")}`,
                    flags: MessageFlags.Ephemeral
                });
            }

            if (!member.moderatable) {
                return interaction.reply({
                    content: `${e.pixel_cross} ${t("commands:timeout.error_not_moderatable")}`,
                    flags: MessageFlags.Ephemeral
                });
            }

            if (!interaction.guild.members.me?.permissions.has(PermissionsBitField.Flags.ModerateMembers)) {
                return interaction.reply({
                    content: `${e.pixel_cross} ${t("commands:timeout.error_not_moderatable")}`,
                    flags: MessageFlags.Ephemeral
                });
            }

            const durationMs = 60 * 60 * 1000;
            const reason = `Reported message in #${channelId} (ID: ${messageId}) by ${interaction.user.tag}`;
            await member.timeout(durationMs, reason);

            await Infractions.create({
                serverID: interaction.guildId,
                userID: member.id,
                type: "timeout",
                reason,
                duration: durationMs,
                moderatorID: interaction.user.id
            });

            const serverData = await Server.findOne({ serverID: interaction.guildId }).lean().maxTimeMS(5000);
            const tS = i18n.getFixedT(serverData?.language || "en");
            await markActionOnAlert(
                interaction.message,
                interaction.customId,
                tS("commands:reportMessage.action_timed_out", { mod: interaction.user.tag })
            );

            return interaction.reply({
                content: `${e.pixel_check} ${t("commands:reportMessage.action_timeout_success", { user: member.user.tag })}`,
                flags: MessageFlags.Ephemeral
            });
        }

        if (actionType === "delete") {
            if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageMessages)) {
                return interaction.reply({
                    content: `${e.deny} ${t("commands:reportMessage.error_no_perm_delete")}`,
                    flags: MessageFlags.Ephemeral
                });
            }

            const targetChannel = interaction.guild.channels.cache.get(channelId)
                || await interaction.guild.channels.fetch(channelId).catch(() => null);
            const targetMsg = targetChannel?.isTextBased()
                ? await targetChannel.messages.fetch(messageId).catch(() => null)
                : null;

            const serverData = await Server.findOne({ serverID: interaction.guildId }).lean().maxTimeMS(5000);
            const tS = i18n.getFixedT(serverData?.language || "en");

            if (!targetMsg) {
                await markActionOnAlert(
                    interaction.message,
                    interaction.customId,
                    tS("commands:reportMessage.action_deleted", { mod: interaction.user.tag })
                );
                return interaction.reply({
                    content: `${e.warning} ${t("commands:reportMessage.action_already_deleted")}`,
                    flags: MessageFlags.Ephemeral
                });
            }

            await targetMsg.delete();

            await markActionOnAlert(
                interaction.message,
                interaction.customId,
                tS("commands:reportMessage.action_deleted", { mod: interaction.user.tag })
            );

            return interaction.reply({
                content: `${e.pixel_check} ${t("commands:reportMessage.action_delete_success")}`,
                flags: MessageFlags.Ephemeral
            });
        }

        if (actionType === "blacklist") {
            if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ModerateMembers)) {
                return interaction.reply({
                    content: `${e.deny} ${t("commands:reportMessage.error_no_perm_mod")}`,
                    flags: MessageFlags.Ephemeral
                });
            }

            if (targetUserId === interaction.user.id) {
                return interaction.reply({
                    content: `${e.pixel_cross} ${t("commands:reportMessage.error_blacklist_self")}`,
                    flags: MessageFlags.Ephemeral
                });
            }

            const member = await interaction.guild.members.fetch(targetUserId).catch(() => null);
            if (member && member.roles.highest.position >= interaction.member.roles.highest.position && interaction.user.id !== interaction.guild.ownerId) {
                return interaction.reply({
                    content: `${e.pixel_cross} ${t("commands:reportMessage.error_blacklist_hierarchy")}`,
                    flags: MessageFlags.Ephemeral
                });
            }

            const durationSelect = new StringSelectMenuBuilder()
                .setCustomId(`report_blacklist_duration_${targetUserId}_${interaction.message.id}`)
                .setPlaceholder(t("commands:reportMessage.blacklist_select_placeholder"))
                .addOptions(
                    new StringSelectMenuOptionBuilder()
                        .setLabel(t("commands:reportMessage.blacklist_duration_1d"))
                        .setValue("1d"),
                    new StringSelectMenuOptionBuilder()
                        .setLabel(t("commands:reportMessage.blacklist_duration_7d"))
                        .setValue("7d"),
                    new StringSelectMenuOptionBuilder()
                        .setLabel(t("commands:reportMessage.blacklist_duration_30d"))
                        .setValue("30d"),
                    new StringSelectMenuOptionBuilder()
                        .setLabel(t("commands:reportMessage.blacklist_duration_forever"))
                        .setValue("forever")
                );

            const row = new ActionRowBuilder().addComponents(durationSelect);
            return interaction.reply({
                content: t("commands:reportMessage.blacklist_select_prompt", { user: `<@${targetUserId}>` }),
                components: [row],
                flags: MessageFlags.Ephemeral,
                allowedMentions: { parse: [] }
            });
        }
    },

    async handleBlacklistSelect(bot, interaction, t, logger) {
        if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ModerateMembers)) {
            return interaction.reply({
                content: `${e.deny} ${t("commands:reportMessage.error_no_perm_mod")}`,
                flags: MessageFlags.Ephemeral
            });
        }

        const parts = interaction.customId.split("_");
        // report_blacklist_duration_<reporterId>_<alertMessageId>
        const reporterId = parts[3];
        const alertMessageId = parts[4];
        const selected = interaction.values?.[0];

        if (!Object.prototype.hasOwnProperty.call(BLACKLIST_DURATIONS, selected)) {
            return interaction.update({
                content: `${e.pixel_cross} ${t("common:error")}`,
                components: []
            });
        }

        const durationMs = BLACKLIST_DURATIONS[selected];
        await blacklistReporter(
            interaction.guildId,
            reporterId,
            durationMs,
            `Blacklisted via report alert by ${interaction.user.tag}`,
            interaction.user.id
        );

        const durationLabel = t(`commands:reportMessage.blacklist_duration_${selected}`);
        const serverData = await Server.findOne({ serverID: interaction.guildId }).lean().maxTimeMS(5000);
        const tS = i18n.getFixedT(serverData?.language || "en");
        const alertMsg = alertMessageId
            ? await interaction.channel?.messages?.fetch(alertMessageId).catch(() => null)
            : null;
        if (alertMsg) {
            await markActionOnAlert(
                alertMsg,
                `report_action_blacklist_${reporterId}_`,
                tS("commands:reportMessage.action_blacklisted", {
                    duration: tS(`commands:reportMessage.blacklist_duration_${selected}`),
                    mod: interaction.user.tag
                })
            );
        }

        return interaction.update({
            content: `${e.pixel_check} ${t("commands:reportMessage.blacklist_success", { user: `<@${reporterId}>`, duration: durationLabel })}`,
            components: [],
            allowedMentions: { parse: [] }
        });
    },
    help: {
        name: "reportMessage",
        description: "Report a message to server moderators",
        category: "Moderation",
        permissions: [],
        botPermissions: ["SendMessages"],
        created: Date.now()
    }
};
