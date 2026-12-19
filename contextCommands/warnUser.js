const { ContextMenuCommandBuilder, ApplicationCommandType, TextInputBuilder, TextInputStyle, PermissionsBitField, ContainerBuilder, SectionBuilder, TextDisplayBuilder, ThumbnailBuilder, SeparatorBuilder, SeparatorSpacingSize, MessageFlags, LabelBuilder, StringSelectMenuBuilder, StringSelectMenuOptionBuilder, ComponentType } = require("discord.js");
const e = require("../data/emoji.js");
const commandMeta = require("../util/i18n.js").getCommandMetadata();
const { processWarning, getWarnReasonPresets } = require("../slashCommands/mod/warn.js");

function buildWarnModal(customId, title, t, includeDeleteMessage = false) {
    const presetOptions = getWarnReasonPresets(t);
    const reasonSelect = new StringSelectMenuBuilder()
        .setCustomId("reason_preset")
        .setPlaceholder("Choose a preset or Custom")
        .setMinValues(1)
        .setMaxValues(1)
        .setRequired(true)
        .addOptions(
            ...presetOptions.map(preset => new StringSelectMenuOptionBuilder()
                .setLabel(preset.label.slice(0, 100))
                .setValue(preset.key)),
            new StringSelectMenuOptionBuilder()
                .setLabel("Custom")
                .setValue("custom")
        );

    const reasonLabel = new LabelBuilder()
        .setLabel("Preset reason")
        .setDescription("Enter a custom reason below to override the selected preset.")
        .setStringSelectMenuComponent(reasonSelect)
        .toJSON();

    const reasonInput = new TextInputBuilder()
        .setCustomId("reason")
        .setStyle(TextInputStyle.Paragraph)
        .setPlaceholder("Leave blank to use the selected preset, or enter a custom reason.")
        .setRequired(false)
        .setMaxLength(350);

    const reasonInputLabel = new LabelBuilder()
        .setLabel("Custom reason")
        .setTextInputComponent(reasonInput)
        .toJSON();

    const components = [reasonLabel, reasonInputLabel];
    if (includeDeleteMessage) {
        components.push({
            type: ComponentType.Label,
            label: "Delete message too?",
            description: "Delete the selected message after issuing the warning.",
            component: {
                type: 23,
                custom_id: "delete_message",
                default: false
            }
        });
    }

    return {
        custom_id: customId,
        title: title.slice(0, 45),
        components
    };
}

function getSubmittedReason(interaction, t) {
    const customReason = interaction.fields.getTextInputValue("reason").trim();
    if (customReason) return customReason;

    const selectedPreset = interaction.fields.getStringSelectValues("reason_preset")[0];
    return getWarnReasonPresets(t).find(preset => preset.key === selectedPreset)?.label || "";
}
//
module.exports = {
    data: new ContextMenuCommandBuilder()
        .setName("Warn User")
        .setNameLocalizations(commandMeta.warnUser.name)
        .setType(ApplicationCommandType.User)
        .setDefaultMemberPermissions(PermissionsBitField.Flags.ModerateMembers),
    integration_types: [0],
    contexts: [0],
    dev: false,
    mod: false,
    beta: false,
    explicit: false,
    async execute(bot, interaction, funcs, settings, logger, t) {
        if (!interaction.memberPermissions.has(PermissionsBitField.Flags.ModerateMembers)) {
            return interaction.reply({
                content: `${e.deny} ${t('events:interaction.no_permission_command')}`,
                flags: MessageFlags.Ephemeral
            });
        }

        const user = interaction.targetUser;

        if (user.bot) {
            return interaction.reply({
                content: `${e.pixel_cross} ${t('commands:warn.error_bot')}`,
                flags: MessageFlags.Ephemeral
            });
        }

        if (user.id === interaction.user.id) {
            return interaction.reply({
                content: `${e.pixel_cross} ${t('commands:warn.error_self')}`,
                flags: MessageFlags.Ephemeral
            });
        }

        const member = await interaction.guild.members.fetch(user.id).catch(() => null);
        if (member) {
            if (member.roles.highest.position >= interaction.member.roles.highest.position) {
                return interaction.reply({
                    content: `${e.pixel_cross} ${t('commands:warn.error_hierarchy')}`,
                    flags: MessageFlags.Ephemeral
                });
            }
        }

        await interaction.showModal(buildWarnModal(`warn_modal_${user.id}`, `Warn ${user.username}`, t));
    },
    buildWarnModal,
    getSubmittedReason,
    async handleModal(bot, interaction, t, logger) {
        if (!interaction.memberPermissions.has(PermissionsBitField.Flags.ModerateMembers)) {
            return interaction.reply({
                content: `${e.deny} ${t('events:interaction.no_permission_command')}`,
                flags: MessageFlags.Ephemeral
            });
        }

        const userId = interaction.customId.split('_')[2];
        const user = await bot.users.fetch(userId).catch(() => null);
        const reason = getSubmittedReason(interaction, t);

        if (!user) {
            return interaction.reply({
                content: `${e.pixel_cross} User not found.`,
                flags: MessageFlags.Ephemeral
            });
        }
        if (!reason) {
            return interaction.reply({
                content: `${e.pixel_cross} Choose a preset or enter a custom reason.`,
                flags: MessageFlags.Ephemeral
            });
        }

        const member = await interaction.guild.members.fetch(user.id).catch(() => null);
        if (member) {
            if (member.roles.highest.position >= interaction.member.roles.highest.position) {
                return interaction.reply({
                    content: `${e.pixel_cross} ${t('commands:warn.error_hierarchy')}`,
                    flags: MessageFlags.Ephemeral
                });
            }
        }

        await processWarning(bot, interaction, user, reason, t, logger);
    },
    help: {
        name: "warnUser",
        description: "Warn a user",
        category: "Moderation",
        permissions: ["ModerateMembers"],
        botPermissions: ["ModerateMembers"],
        created: 1764938508
    }
};


// contributors: @relentiousdragon