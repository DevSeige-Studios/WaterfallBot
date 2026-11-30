const {
    SlashCommandBuilder,
    MessageFlags,
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize
} = require("discord.js");
const { settings } = require("../../util/settingsModule.js");
const { Server } = require("../../schemas/servers.js");
const e = require("../../data/emoji.js");

const PROFILE_LABELS = {
    azure: "Azure",
    classic: "Classic",
    crimson: "Crimson",
    amethyst: "Amethyst",
    amethyst_glow: "Amethyst (Glow)",
    sea_breeze: "Sea Breeze",
    emerald: "Emerald"
};

function renderBar(ratio, width = 12) {
    const filled = Math.max(0, Math.min(width, Math.round(ratio * width)));
    return `${"█".repeat(filled)}${"░".repeat(width - filled)}`;
}
//
module.exports = {
    data: new SlashCommandBuilder()
        .setName("profile-stats")
        .setDescription("Show most used server bot profiles and usage stats (DEV ONLY)"),
    integration_types: [0, 1],
    contexts: [0, 1, 2],
    dev: true,
    explicit: process.env.CANARY === "true" ? false : true,

    async execute(bot, interaction, funcs, _settings, logger) {
        if (!settings.devs.includes(interaction.user.id)) {
            return interaction.reply({
                content: `${e.deny} You don't have permission to use this command.`,
                flags: MessageFlags.Ephemeral
            });
        }

        await interaction.deferReply();

        try {
            const [profileGroups, summaryAgg] = await Promise.all([
                Server.aggregate([
                    {
                        $project: {
                            profile: { $ifNull: ["$botProfile", "azure"] },
                            updated: {
                                $cond: [{ $gt: [{ $ifNull: ["$botProfileLastUpdate", 0] }, 0] }, 1, 0]
                            },
                            lastUpdate: { $ifNull: ["$botProfileLastUpdate", 0] }
                        }
                    },
                    {
                        $group: {
                            _id: "$profile",
                            count: { $sum: 1 },
                            customizedCount: { $sum: "$updated" },
                            latestUpdate: { $max: "$lastUpdate" }
                        }
                    },
                    { $sort: { count: -1, _id: 1 } }
                ]),
                Server.aggregate([
                    {
                        $group: {
                            _id: null,
                            totalServers: { $sum: 1 },
                            customizedServers: {
                                $sum: {
                                    $cond: [{ $gt: [{ $ifNull: ["$botProfileLastUpdate", 0] }, 0] }, 1, 0]
                                }
                            },
                            latestChange: { $max: { $ifNull: ["$botProfileLastUpdate", 0] } }
                        }
                    }
                ])
            ]);

            const summary = summaryAgg[0] || { totalServers: 0, customizedServers: 0, latestChange: 0 };
            const total = summary.totalServers || 0;
            const customized = summary.customizedServers || 0;
            const defaultOnly = Math.max(0, total - customized);

            const groupMap = new Map(profileGroups.map(g => [g._id, g]));
            for (const key of Object.keys(PROFILE_LABELS)) {
                if (!groupMap.has(key)) {
                    groupMap.set(key, { _id: key, count: 0, customizedCount: 0, latestUpdate: 0 });
                }
            }

            const sorted = [...groupMap.values()].sort((a, b) => b.count - a.count || a._id.localeCompare(b._id));

            const breakdownLines = sorted.map((item, index) => {
                const label = PROFILE_LABELS[item._id] || item._id;
                const pct = total > 0 ? (item.count / total) * 100 : 0;
                const bar = renderBar(total > 0 ? item.count / total : 0);
                const extra = item._id === "azure" && item.count > 0
                    ? ` (${item.customizedCount.toLocaleString()} explicit)`
                    : "";
                return `**${index + 1}. ${label}**\n\`${bar}\` **${item.count.toLocaleString()}** (${pct.toFixed(1)}%)${extra}`;
            });

            const overviewLines = [
                `**Total DB Servers:** ${total.toLocaleString()}`,
                `**Explicitly Customized:** ${customized.toLocaleString()} (${total > 0 ? ((customized / total) * 100).toFixed(1) : "0.0"}%)`,
                `**Untouched Default:** ${defaultOnly.toLocaleString()}`,
                `**Most Popular:** ${sorted[0] ? `${PROFILE_LABELS[sorted[0]._id] || sorted[0]._id} (${sorted[0].count.toLocaleString()})` : "N/A"}`,
                `**Latest Change:** ${summary.latestChange > 0 ? `<t:${Math.floor(summary.latestChange / 1000)}:R>` : "Never"}`
            ];

            const container = new ContainerBuilder()
                .setAccentColor(0x5865F2)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`# ${e.chart} Bot Profile Usage Stats`)
                )
                .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(overviewLines.join("\n"))
                )
                .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(breakdownLines.join("\n\n"))
                )
                .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true))
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent("-# Waterfall")
                );

            return interaction.editReply({
                components: [container],
                flags: MessageFlags.IsComponentsV2
            });
        } catch (err) {
            logger?.error?.("[profile-stats] Error fetching bot profile stats:", err);
            return interaction.editReply({
                content: `${e.pixel_cross} Failed to fetch bot profile stats: ${err.message}`
            });
        }
    },
    help: {
        name: "profile-stats",
        description: "Show most used server bot profiles and usage stats",
        category: "Dev",
        permissions: ["Developer"],
        botPermissions: [],
        created: Date.now()
    }
};
