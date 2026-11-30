const { SlashCommandBuilder, MessageFlags, ChannelType, ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, SeparatorSpacingSize, PermissionsBitField } = require('discord.js');
const e = require("../../data/emoji.js");
const commandMeta = require("../../util/i18n.js").getCommandMetadata();
const { isLockableChannel, isChannelLocked, unlockChannel } = require("../../util/channelLocks.js");
const modLog = require("../../util/modLog.js");
//
module.exports = {
    data: new SlashCommandBuilder()
        .setName('unlock')
        .setNameLocalizations(commandMeta.unlock.name)
        .setDescription('Unlock a channel or all locked channels')
        .setDescriptionLocalizations(commandMeta.unlock.description)
        .setDefaultMemberPermissions(PermissionsBitField.Flags.ManageChannels)
        .addChannelOption(opt =>
            opt.setName('channel')
                .setNameLocalizations(commandMeta.unlock.option_channel_name || {})
                .setDescription('Channel to unlock (defaults to current channel)')
                .setDescriptionLocalizations(commandMeta.unlock.option_channel_description || {})
                .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum)
        )
        .addBooleanOption(opt =>
            opt.setName('all')
                .setNameLocalizations(commandMeta.unlock.option_all_name || {})
                .setDescription('Unlock all locked channels in the server')
                .setDescriptionLocalizations(commandMeta.unlock.option_all_description || {})
        )
        .addStringOption(opt =>
            opt.setName('reason')
                .setNameLocalizations(commandMeta.unlock.option_reason_name || {})
                .setDescription('Reason for unlocking')
                .setDescriptionLocalizations(commandMeta.unlock.option_reason_description || {})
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
                content: `${e.pixel_cross} ${t('commands:unlock.error_permission')}`,
                flags: MessageFlags.Ephemeral
            });
        }

        if (!interaction.guild.members.me?.permissions.has(PermissionsBitField.Flags.ManageChannels)) {
            return interaction.reply({
                content: `${e.pixel_cross} ${t('commands:unlock.error_bot_permission')}`,
                flags: MessageFlags.Ephemeral
            });
        }

        const unlockAll = interaction.options.getBoolean('all') || false;
        const targetChannel = interaction.options.getChannel('channel') || interaction.channel;
        const reason = interaction.options.getString('reason');

        const auditReason = reason
            ? `Unlocked by ${interaction.user.tag}: ${reason}`
            : `Unlocked by ${interaction.user.tag}`;

        const loadingContainer = new ContainerBuilder()
            .setAccentColor(0x10B981)
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(`# ${e.channel} ${t('commands:unlock.unlocking')}\n-# ${e.loading} ${t('common:loading')}`)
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

            if (unlockAll) {
                await interaction.guild.channels.fetch().catch(() => null);
                const lockedChannels = interaction.guild.channels.cache.filter(ch =>
                    isLockableChannel(ch) && isChannelLocked(ch, everyoneRole.id)
                );

                if (lockedChannels.size === 0) {
                    const emptyContainer = new ContainerBuilder()
                        .setAccentColor(0xF59E0B)
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent(`${e.warning} ${t('commands:unlock.no_channels')}`)
                        )
                        .addSeparatorComponents(
                            new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true)
                        )
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent("-# Waterfall")
                        );
                    return interaction.editReply({ components: [emptyContainer], flags: MessageFlags.IsComponentsV2 });
                }

                let unlockedCount = 0;
                for (const ch of lockedChannels.values()) {
                    try {
                        await unlockChannel(ch, interaction.guild, auditReason);
                        unlockedCount++;
                    } catch {
                        // skip channels that fail
                    }
                }

                const details = [
                    `**${t('commands:unlock.channels_unlocked')}:** ${unlockedCount}`,
                    ...(reason ? [`**${t('commands:unlock.reason')}:** ${reason}`] : []),
                    `**${t('commands:unlock.unlocked_by')}:** ${interaction.user}`
                ].join('\n');

                const resultContainer = new ContainerBuilder()
                    .setAccentColor(0x10B981)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`# ${e.channel} ${t('commands:unlock.success_all_title')}`)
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

                await modLog.logEvent(bot, interaction.guildId, 'channelUnlock', {
                    all: true,
                    unlockedCount,
                    moderator: interaction.user,
                    reason,
                    guildId: interaction.guildId
                });

                return interaction.editReply({ components: [resultContainer], flags: MessageFlags.IsComponentsV2 });
            }

            if (!isLockableChannel(targetChannel)) {
                return interaction.editReply({
                    content: `${e.pixel_cross} ${t('commands:unlock.error_generic', { error: 'Unsupported channel type.' })}`,
                    components: [],
                    flags: MessageFlags.IsComponentsV2
                });
            }

            if (!isChannelLocked(targetChannel, everyoneRole.id)) {
                const notLockedContainer = new ContainerBuilder()
                    .setAccentColor(0xF59E0B)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`${e.warning} ${t('commands:unlock.not_locked')}`)
                    )
                    .addSeparatorComponents(
                        new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true)
                    )
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent("-# Waterfall")
                    );
                return interaction.editReply({ components: [notLockedContainer], flags: MessageFlags.IsComponentsV2 });
            }

            await unlockChannel(targetChannel, interaction.guild, auditReason);

            const details = [
                `**${t('commands:unlock.channel')}:** <#${targetChannel.id}>`,
                ...(reason ? [`**${t('commands:unlock.reason')}:** ${reason}`] : []),
                `**${t('commands:unlock.unlocked_by')}:** ${interaction.user}`
            ].join('\n');

            const resultContainer = new ContainerBuilder()
                .setAccentColor(0x10B981)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`# ${e.channel} ${t('commands:unlock.success_title')}`)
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

            await modLog.logEvent(bot, interaction.guildId, 'channelUnlock', {
                channel: targetChannel,
                moderator: interaction.user,
                reason,
                guildId: interaction.guildId
            });

            await interaction.editReply({ components: [resultContainer], flags: MessageFlags.IsComponentsV2 });
        } catch (err) {
            if (settings.debug == "true") logger.error(err);
            const errorContainer = new ContainerBuilder()
                .setAccentColor(0xFF0000)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`## ${e.pixel_cross} ${t('common:error_occurred')}`),
                    new TextDisplayBuilder().setContent(t('commands:unlock.error_generic', { error: err.message }))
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
        name: "unlock",
        description: "Unlock a channel or all locked channels",
        category: "Moderation",
        permissions: ["ManageChannels"],
        botPermissions: ["ManageChannels"],
        created: 1796068030
    }
};
