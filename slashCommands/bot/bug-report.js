const {
    SlashCommandBuilder,
    MessageFlags,
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle
} = require("discord.js");
const e = require("../../data/emoji.js");
const commandMeta = require("../../util/i18n.js").getCommandMetadata();

const GITHUB_ISSUES_URL = "https://github.com/DevSeige-Studios/WaterfallBot/issues";
//
module.exports = {
    data: new SlashCommandBuilder()
        .setName("bug-report")
        .setDescription("Report a bug or issue on GitHub")
        .setNameLocalizations(commandMeta.bugreport?.name || {})
        .setDescriptionLocalizations(commandMeta.bugreport?.description || {}),
    integration_types: [0, 1],
    contexts: [0, 1, 2],
    dev: false,
    explicit: false,

    async execute(bot, interaction, funcs, settings, logger, t) {
        const container = new ContainerBuilder()
            .setAccentColor(0x5865F2)
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(`## ${e.warning} ${t("commands:bugreport.title")}`),
                new TextDisplayBuilder().setContent(t("commands:bugreport.description_text"))
            )
            .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
            .addActionRowComponents(
                new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setLabel(t("commands:bugreport.btn_github_issues"))
                        .setStyle(ButtonStyle.Link)
                        .setURL(GITHUB_ISSUES_URL)
                )
            )
            .addTextDisplayComponents(new TextDisplayBuilder().setContent("-# Waterfall"));

        return interaction.reply({
            components: [container],
            flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2
        });
    },
    help: {
        name: "bug-report",
        description: "Report a bug or issue on GitHub",
        category: "Bot",
        permissions: [],
        botPermissions: [],
        created: 1796068030
    }
};
