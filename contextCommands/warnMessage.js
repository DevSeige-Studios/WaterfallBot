const {
    ContextMenuCommandBuilder,
    ApplicationCommandType,
    PermissionsBitField,
    MessageFlags
} = require("discord.js");
const e = require("../data/emoji.js");
const { buildWarnModal, getSubmittedReason } = require("./warnUser.js");
const { processWarning } = require("../slashCommands/mod/warn.js");
const modLog = require("../util/modLog.js");
const commandMeta = require("../util/i18n.js").getCommandMetadata();
//
module.exports = {
    data: new ContextMenuCommandBuilder()
        .setName("Warn Message")
        .setNameLocalizations(commandMeta.warnMessage?.name || {})
        .setType(ApplicationCommandType.Message)
        .setDefaultMemberPermissions(PermissionsBitField.Flags.ModerateMembers),
    integration_types: [0],
    contexts: [0],
    dev: false,
    mod: false,
    beta: false,
    explicit: false,
    async execute(bot, interaction, funcs, settings, logger, t) {
        if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ModerateMembers)) {
            return interaction.reply({
                content: `${e.deny} ${t("events:interaction.no_permission_command")}`,
                flags: MessageFlags.Ephemeral
            });
        }

        const message = interaction.targetMessage;
        const user = message.author;
        if (user.bot || user.id === interaction.user.id) {
            return interaction.reply({
                content: `${e.pixel_cross} ${t(user.bot ? "commands:warn.error_bot" : "commands:warn.error_self")}`,
                flags: MessageFlags.Ephemeral
            });
        }

        const member = await interaction.guild.members.fetch(user.id).catch(() => null);
        if (member && member.roles.highest.position >= interaction.member.roles.highest.position) {
            return interaction.reply({
                content: `${e.pixel_cross} ${t("commands:warn.error_hierarchy")}`,
                flags: MessageFlags.Ephemeral
            });
        }

        const customId = `warn_message_modal_${user.id}_${message.channelId}_${message.id}`;
        await interaction.showModal(buildWarnModal(customId, `Warn ${user.username}`, t, true));
    },
    async handleModal(bot, interaction, t, logger) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ModerateMembers)) {
            return interaction.editReply({
                content: `${e.deny} ${t("events:interaction.no_permission_command")}`
            });
        }

        const [, , , userId, channelId, messageId] = interaction.customId.split("_");
        const user = await bot.users.fetch(userId).catch(() => null);
        const reason = getSubmittedReason(interaction, t);
        if (!user || !reason) {
            return interaction.editReply({
                content: `${e.pixel_cross} ${!user ? "User not found." : "Choose a preset or enter a custom reason."}`
            });
        }

        const member = await interaction.guild.members.fetch(user.id).catch(() => null);
        if (member && member.roles.highest.position >= interaction.member.roles.highest.position) {
            return interaction.editReply({
                content: `${e.pixel_cross} ${t("commands:warn.error_hierarchy")}`
            });
        }

        let contextUrl = null;
        const deleteMessage = interaction.fields.getField("delete_message")?.value === true;
        const channel = await interaction.guild.channels.fetch(channelId).catch(() => null);
        const message = channel?.isTextBased()
            ? await channel.messages.fetch(messageId).catch(() => null)
            : null;

        if (message) {
            contextUrl = `https://discord.com/channels/${interaction.guildId}/${channelId}/${messageId}`;
        }

        let deleteMessageBeforeLog;
        if (deleteMessage && message) {
            const botMember = interaction.guild.members.me
                || await interaction.guild.members.fetchMe().catch(() => null);
            if (!botMember || !channel.permissionsFor(botMember)?.has(PermissionsBitField.Flags.ManageMessages)) {
                return interaction.editReply({
                    content: `${e.pixel_cross} I need the Manage Messages permission to delete that message.`
                });
            }

            deleteMessageBeforeLog = async () => {
                const deletionLog = modLog.waitForMessageDeleteLog(interaction.guildId, messageId, 30000);
                try {
                    await message.delete();
                } catch (error) {
                    if (error.code === 10008) {
                        return { messageContextUrl: await deletionLog.promise };
                    }

                    deletionLog.cancel();
                    logger.error(`[Warn Message] Failed to delete message ${messageId}:`, error);
                    return { messageContextUrl: contextUrl, deletionFailed: true };
                }

                return { messageContextUrl: await deletionLog.promise };
            };
        }

        await processWarning(bot, interaction, user, reason, t, logger, {
            messageContextUrl: deleteMessage ? null : contextUrl,
            beforeLog: deleteMessageBeforeLog
        });
    },
    help: {
        name: "warnMessage",
        description: "Warn a user from one of their messages",
        category: "Moderation",
        permissions: ["ModerateMembers"],
        botPermissions: [],
        created: 1764938508
    }
};
