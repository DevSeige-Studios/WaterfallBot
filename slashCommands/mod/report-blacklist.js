const {
    SlashCommandBuilder,
    PermissionsBitField,
    MessageFlags,
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize
} = require("discord.js");
const e = require("../../data/emoji.js");
const commandMeta = require("../../util/i18n.js").getCommandMetadata();
const { Server } = require("../../schemas/servers.js");
const {
    BLACKLIST_DURATIONS,
    getActiveBlacklists,
    blacklistReporter,
    unblacklistReporter
} = require("../../util/reportBlacklist.js");
//
module.exports = {
    data: new SlashCommandBuilder()
        .setName("report-blacklist")
        .setNameLocalizations(commandMeta.reportBlacklist?.name || {})
        .setDescription("Manage users blacklisted from reporting messages to mods")
        .setDescriptionLocalizations(commandMeta.reportBlacklist?.description || {})
        .setDefaultMemberPermissions(PermissionsBitField.Flags.ModerateMembers)
        .addSubcommand(sub =>
            sub.setName("add")
                .setNameLocalizations(commandMeta.reportBlacklist?.add_name || {})
                .setDescription("Blacklist a user from reporting messages")
                .setDescriptionLocalizations(commandMeta.reportBlacklist?.add_description || {})
                .addUserOption(opt =>
                    opt.setName("user")
                        .setDescription("The user to blacklist")
                        .setRequired(true)
                )
                .addStringOption(opt =>
                    opt.setName("duration")
                        .setDescription("How long to blacklist the user")
                        .setRequired(true)
                        .addChoices(
                            { name: "1 Day", value: "1d" },
                            { name: "7 Days", value: "7d" },
                            { name: "30 Days", value: "30d" },
                            { name: "Forever", value: "forever" }
                        )
                )
                .addStringOption(opt =>
                    opt.setName("reason")
                        .setDescription("Reason for the blacklist")
                        .setMaxLength(300)
                )
        )
        .addSubcommand(sub =>
            sub.setName("remove")
                .setNameLocalizations(commandMeta.reportBlacklist?.remove_name || {})
                .setDescription("Remove a user from the report blacklist")
                .setDescriptionLocalizations(commandMeta.reportBlacklist?.remove_description || {})
                .addUserOption(opt =>
                    opt.setName("user")
                        .setDescription("The user to unblacklist")
                        .setRequired(true)
                )
        )
        .addSubcommand(sub =>
            sub.setName("list")
                .setNameLocalizations(commandMeta.reportBlacklist?.list_name || {})
                .setDescription("List users currently blacklisted from reporting messages")
                .setDescriptionLocalizations(commandMeta.reportBlacklist?.list_description || {})
        ),
    integration_types: [0],
    contexts: [0],
    dev: false,
    mod: false,
    beta: false,
    explicit: false,
    async execute(bot, interaction, funcs, settings, logger, t) {
        if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ModerateMembers)) {
            return interaction.reply({
                content: `${e.deny} ${t("commands:reportMessage.error_no_perm_mod")}`,
                flags: MessageFlags.Ephemeral
            });
        }

        const sub = interaction.options.getSubcommand();

        if (sub === "add") {
            const targetUser = interaction.options.getUser("user", true);
            const durationKey = interaction.options.getString("duration", true);
            const reason = interaction.options.getString("reason") || null;

            if (targetUser.id === interaction.user.id) {
                return interaction.reply({
                    content: `${e.pixel_cross} ${t("commands:reportMessage.error_blacklist_self")}`,
                    flags: MessageFlags.Ephemeral
                });
            }

            if (targetUser.bot) {
                return interaction.reply({
                    content: `${e.pixel_cross} ${t("commands:reportMessage.error_other_bot")}`,
                    flags: MessageFlags.Ephemeral
                });
            }

            const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
            if (member && member.roles.highest.position >= interaction.member.roles.highest.position && interaction.user.id !== interaction.guild.ownerId) {
                return interaction.reply({
                    content: `${e.pixel_cross} ${t("commands:reportMessage.error_blacklist_hierarchy")}`,
                    flags: MessageFlags.Ephemeral
                });
            }

            const durationMs = BLACKLIST_DURATIONS[durationKey];
            await blacklistReporter(interaction.guildId, targetUser.id, durationMs, reason, interaction.user.id);

            const durationLabel = t(`commands:reportMessage.blacklist_duration_${durationKey}`);
            return interaction.reply({
                content: `${e.pixel_check} ${t("commands:reportBlacklist.add_success", { user: `<@${targetUser.id}>`, duration: durationLabel })}`,
                flags: MessageFlags.Ephemeral,
                allowedMentions: { parse: [] }
            });
        }

        if (sub === "remove") {
            const targetUser = interaction.options.getUser("user", true);
            const removed = await unblacklistReporter(interaction.guildId, targetUser.id);

            if (!removed) {
                return interaction.reply({
                    content: `${e.warning} ${t("commands:reportBlacklist.remove_not_found", { user: `<@${targetUser.id}>` })}`,
                    flags: MessageFlags.Ephemeral,
                    allowedMentions: { parse: [] }
                });
            }

            return interaction.reply({
                content: `${e.pixel_check} ${t("commands:reportBlacklist.remove_success", { user: `<@${targetUser.id}>` })}`,
                flags: MessageFlags.Ephemeral,
                allowedMentions: { parse: [] }
            });
        }

        if (sub === "list") {
            const serverData = await Server.findOne({ serverID: interaction.guildId }).lean().maxTimeMS(5000);
            const entries = getActiveBlacklists(serverData);

            if (entries.length === 0) {
                return interaction.reply({
                    content: `${e.info} ${t("commands:reportBlacklist.list_empty")}`,
                    flags: MessageFlags.Ephemeral
                });
            }

            const lines = entries.slice(0, 20).map(entry => {
                const expText = entry.expiresAt
                    ? `<t:${Math.floor(new Date(entry.expiresAt).getTime() / 1000)}:R>`
                    : t("commands:reportMessage.blacklist_duration_forever");
                return `• <@${entry.userID}> — ${expText}${entry.reason ? ` (${entry.reason})` : ""}`;
            });

            const container = new ContainerBuilder()
                .setAccentColor(0x5865F2)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`## ${t("commands:reportBlacklist.list_title")}`),
                    new TextDisplayBuilder().setContent(lines.join("\n"))
                )
                .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
                .addTextDisplayComponents(new TextDisplayBuilder().setContent("-# Waterfall"));

            return interaction.reply({
                components: [container],
                flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
                allowedMentions: { parse: [] }
            });
        }
    },
    help: {
        name: "report-blacklist",
        description: "Manage users blacklisted from reporting messages to mods",
        category: "Moderation",
        permissions: ["ModerateMembers"],
        botPermissions: [],
        created: 1796068030
    }
};
