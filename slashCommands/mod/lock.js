const { SlashCommandBuilder, MessageFlags, ChannelType, ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, SeparatorSpacingSize, PermissionsBitField } = require('discord.js');
const e = require("../../data/emoji.js");
const commandMeta = require("../../util/i18n.js").getCommandMetadata();
const { isLockableChannel, isChannelLocked, isPublicChannel, lockChannel } = require("../../util/channelLocks.js");
const modLog = require("../../util/modLog.js");

const MAX_LOCK_DURATION_MS = 30 * 24 * 60 * 60 * 1000;
//
module.exports = {
    data: new SlashCommandBuilder()
        .setName('lock')
        .setNameLocalizations(commandMeta.lock.name)
        .setDescription('Lock a channel or all public channels for raid emergencies')
        .setDescriptionLocalizations(commandMeta.lock.description)
        .setDefaultMemberPermissions(PermissionsBitField.Flags.ManageChannels)
        .addChannelOption(opt =>
            opt.setName('channel')
                .setNameLocalizations(commandMeta.lock.option_channel_name || {})
                .setDescription('Channel to lock (defaults to current channel)')
                .setDescriptionLocalizations(commandMeta.lock.option_channel_description || {})
                .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum)
        )
        .addBooleanOption(opt =>
            opt.setName('all')
                .setNameLocalizations(commandMeta.lock.option_all_name || {})
                .setDescription('Lock all public channels in the server (raid emergency)')
                .setDescriptionLocalizations(commandMeta.lock.option_all_description || {})
        )
        .addStringOption(opt =>
            opt.setName('duration')
                .setNameLocalizations(commandMeta.lock.option_duration_name || {})
                .setDescription('Auto-unlock duration (e.g. 10m, 1h, 1d)')
                .setDescriptionLocalizations(commandMeta.lock.option_duration_description || {})
        )
        .addStringOption(opt =>
            opt.setName('reason')
                .setNameLocalizations(commandMeta.lock.option_reason_name || {})
                .setDescription('Reason for locking')
                .setDescriptionLocalizations(commandMeta.lock.option_reason_description || {})
                .setMaxLength(300)
        ),
    integration_types: [0],
    contexts: [0],
    dev: false,
    mod: false,
    beta: false,
    explicit: false,
    async execute(bot, interaction, funcs, settings, logger, t) {
        if (!interaction.member.permissions.has(PermissionsBitField.Flags.ManageChannels)) {
            return interaction.reply({
                content: `${e.pixel_cross} ${t('commands:lock.error_permission')}`,
                flags: MessageFlags.Ephemeral
            });
        }

        if (!interaction.guild.members.me?.permissions.has(PermissionsBitField.Flags.ManageChannels)) {
            return interaction.reply({
                content: `${e.pixel_cross} ${t('commands:lock.error_bot_permission')}`,
                flags: MessageFlags.Ephemeral
            });
        }

        const lockAll = interaction.options.getBoolean('all') || false;
        const targetChannel = interaction.options.getChannel('channel') || interaction.channel;
        const durationStr = interaction.options.getString('duration');
        const reason = interaction.options.getString('reason');

        let durationMs = null;
        if (durationStr) {
            durationMs = funcs.parseDuration(durationStr);
            if (!durationMs || durationMs <= 0 || durationMs > MAX_LOCK_DURATION_MS) {
                return interaction.reply({
                    content: `${e.pixel_cross} ${t('commands:lock.invalid_duration')}`,
                    flags: MessageFlags.Ephemeral
                });
            }
        }

        const auditReason = reason
            ? `Locked by ${interaction.user.tag}: ${reason}`
            : `Locked by ${interaction.user.tag}`;

        const loadingContainer = new ContainerBuilder()
            .setAccentColor(0xF59E0B)
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(`# ${e.locked_channel} ${t('commands:lock.locking')}\n-# ${e.loading} ${t('common:loading')}`)
            )
            .addSeparatorComponents(
                new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true)
            )
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent("-# Waterfall")
            );

        await interaction.reply({ components: [loadingContainer], flags: MessageFlags.IsComponentsV2 });

        try {
            const everyoneRole = interaction.guild.roles.everyone;
            const durationText = durationMs
                ? `${funcs.formatDurationPretty(durationMs, { maxUnit: 'd' })} (<t:${Math.floor((Date.now() + durationMs) / 1000)}:R>)`
                : null;

            if (lockAll) {
                await interaction.guild.channels.fetch().catch(() => null);
                const publicChannels = interaction.guild.channels.cache.filter(ch =>
                    isPublicChannel(ch, everyoneRole) && !isChannelLocked(ch, everyoneRole.id)
                );

                if (publicChannels.size === 0) {
                    const emptyContainer = new ContainerBuilder()
                        .setAccentColor(0xF59E0B)
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent(`${e.warning} ${t('commands:lock.no_channels')}`)
                        )
                        .addSeparatorComponents(
                            new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true)
                        )
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent("-# Waterfall")
                        );
                    return interaction.editReply({ components: [emptyContainer], flags: MessageFlags.IsComponentsV2 });
                }

                let lockedCount = 0;
                let skippedCount = 0;

                for (const ch of publicChannels.values()) {
                    try {
                        await lockChannel(ch, interaction.guild, auditReason, durationMs, (err) => {
                            if (settings.debug == "true") logger.error(err);
                        });
                        lockedCount++;
                    } catch {
                        skippedCount++;
                    }
                }

                const details = [
                    `**${t('commands:lock.channels_locked')}:** ${lockedCount}`,
                    ...(skippedCount > 0 ? [`**${t('commands:lock.channels_skipped')}:** ${skippedCount}`] : []),
                    ...(durationText ? [`**${t('commands:lock.duration')}:** ${durationText}`] : []),
                    ...(reason ? [`**${t('commands:lock.reason')}:** ${reason}`] : []),
                    `**${t('commands:lock.locked_by')}:** ${interaction.user}`
                ].join('\n');

                const resultContainer = new ContainerBuilder()
                    .setAccentColor(0xEF4444)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`# ${e.locked_channel} ${t('commands:lock.success_all_title')}`)
                    )
                    .addSeparatorComponents(
                        new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true)
                    )
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(details)
                    )
                    .addSeparatorComponents(
                        new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true)
                    )
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent("-# Waterfall")
                    );

                await modLog.logEvent(bot, interaction.guildId, 'channelLock', {
                    all: true,
                    lockedCount,
                    moderator: interaction.user,
                    reason,
                    durationText,
                    guildId: interaction.guildId
                });

                return interaction.editReply({ components: [resultContainer], flags: MessageFlags.IsComponentsV2 });
            }

            if (!isLockableChannel(targetChannel)) {
                return interaction.editReply({
                    content: `${e.pixel_cross} ${t('commands:lock.error_generic', { error: 'Unsupported channel type.' })}`,
                    components: [],
                    flags: MessageFlags.IsComponentsV2
                });
            }

            if (!isPublicChannel(targetChannel, everyoneRole)) {
                const hiddenContainer = new ContainerBuilder()
                    .setAccentColor(0xF59E0B)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`${e.warning} ${t('commands:lock.error_hidden')}`)
                    )
                    .addSeparatorComponents(
                        new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true)
                    )
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent("-# Waterfall")
                    );
                return interaction.editReply({ components: [hiddenContainer], flags: MessageFlags.IsComponentsV2 });
            }

            if (isChannelLocked(targetChannel, everyoneRole.id)) {
                const alreadyContainer = new ContainerBuilder()
                    .setAccentColor(0xF59E0B)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`${e.warning} ${t('commands:lock.already_locked')}`)
                    )
                    .addSeparatorComponents(
                        new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true)
                    )
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent("-# Waterfall")
                    );
                return interaction.editReply({ components: [alreadyContainer], flags: MessageFlags.IsComponentsV2 });
            }

            await lockChannel(targetChannel, interaction.guild, auditReason, durationMs, (err) => {
                if (settings.debug == "true") logger.error(err);
            });

            const details = [
                `**${t('commands:lock.channel')}:** <#${targetChannel.id}>`,
                ...(durationText ? [`**${t('commands:lock.duration')}:** ${durationText}`] : []),
                ...(reason ? [`**${t('commands:lock.reason')}:** ${reason}`] : []),
                `**${t('commands:lock.locked_by')}:** ${interaction.user}`
            ].join('\n');

            const resultContainer = new ContainerBuilder()
                .setAccentColor(0xEF4444)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`# ${e.locked_channel} ${t('commands:lock.success_title')}`)
                )
                .addSeparatorComponents(
                    new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true)
                )
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(details)
                )
                .addSeparatorComponents(
                    new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true)
                )
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent("-# Waterfall")
                );

            await modLog.logEvent(bot, interaction.guildId, 'channelLock', {
                channel: targetChannel,
                moderator: interaction.user,
                reason,
                durationText,
                guildId: interaction.guildId
            });

            await interaction.editReply({ components: [resultContainer], flags: MessageFlags.IsComponentsV2 });
        } catch (err) {
            if (settings.debug == "true") logger.error(err);
            const errorContainer = new ContainerBuilder()
                .setAccentColor(0xFF0000)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`## ${e.pixel_cross} ${t('common:error_occurred')}`),
                    new TextDisplayBuilder().setContent(t('commands:lock.error_generic', { error: err.message }))
                )
                .addSeparatorComponents(
                    new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true)
                )
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent("-# Waterfall")
                );
            await interaction.editReply({ components: [errorContainer], flags: MessageFlags.IsComponentsV2 });
        }
    },
    help: {
        name: "lock",
        description: "Lock a channel or all public channels for raid emergencies",
        category: "Moderation",
        permissions: ["ManageChannels"],
        botPermissions: ["ManageChannels"],
        created: 1796068030
    }
};
