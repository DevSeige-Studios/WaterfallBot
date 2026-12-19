const { ActionRowBuilder, ButtonBuilder, ButtonStyle, SlashCommandBuilder, MessageFlags, Routes, ContainerBuilder, SectionBuilder, TextDisplayBuilder, ThumbnailBuilder, SeparatorBuilder, SeparatorSpacingSize, MediaGalleryBuilder, MediaGalleryItemBuilder, PermissionsBitField } = require('discord.js');
const e = require("../../data/emoji.js");
const { Server } = require("../../schemas/servers.js");
const { ServerStats } = require("../../schemas/serverStats.js");
const Warns = require("../../schemas/warns.js");
const Infractions = require("../../schemas/infractions.js");
const funcs = require("../../util/functions.js");
const logger = require("../../logger.js");

const commandMeta = require("../../util/i18n.js").getCommandMetadata();
const FLAG_MASKS = {
    1: e.blurple_staff,
    2: e.blurple_partner,
    4: e.discord_hypesquad_events,
    8: e.discord_bughunter,
    64: e.discord_hypesquad_bravery,
    128: e.discord_hypesquad_brilliance,
    256: e.discord_hypesquad_balance,
    512: e.discord_early_supporter,
    16384: e.discord_golden_bughunter,
    131072: e.discord_early_verified_developer,
    262144: e.discord_moderator_program_alumni,
    4194304: e.discord_active_developer,
};

function translateFlags(flagsInt) {
    const badges = [];
    for (const [mask, emoji] of Object.entries(FLAG_MASKS)) {
        if (flagsInt & Number(mask)) badges.push(emoji);
    }
    return badges.length ? badges.join(' ') : '';
}
//
module.exports = {
    data: new SlashCommandBuilder()
        .setName('user')
        .setDescription('Get information about a user')
        .setNameLocalizations(commandMeta.user.name)
        .setDescriptionLocalizations(commandMeta.user.description)
        .addUserOption(opt => opt
            .setName('target')
            .setNameLocalizations(commandMeta.user.option_target_name || {})
            .setDescription('User to view')
            .setDescriptionLocalizations(commandMeta.user.option_target_description || {})
        ),
    integration_types: [0, 1],
    contexts: [0, 1, 2],
    dev: false,
    explicit: false,
    async execute(bot, interaction, funcs, settings, logger, t) {
        try {
            await interaction.reply({ content: `${e.loading} ${t("common:loading")}` });

            const target = interaction.options.getUser('target') || interaction.user;
            await generateUserProfile(bot, interaction, target, t, settings);

        } catch (error) {
            logger.error("Error executing command:", error);
            return interaction.editReply({ content: `${e.pixel_cross} ${t('common:error')}`, flags: MessageFlags.Ephemeral });
        }
    },
    generateUserProfile,
    help: {
        name: "user",
        description: "Get information about a user",
        category: "General",
        permissions: [],
        botPermissions: [],
        created: 1764938508
    }
};

async function generateUserProfile(bot, interaction, target, t, settings) {
    const user = await bot.rest.get(Routes.user(target.id)).catch(() => null);

    if (!user) return interaction.editReply({ content: `${e.pixel_cross} ${t('commands:user.not_found')}`, flags: MessageFlags.Ephemeral });

    const flags = user.public_flags !== null ? user.public_flags : user.flags;
    // ln.199
    // const badges = translateFlags(flags);
    // const badgeArray = badges ? badges.split(' ') : [];

    let botBadges = '';
    if (settings.devs.includes(target.id)) {
        botBadges = `${e.badge_dev1}${e.badge_dev2}${e.badge_dev3}`;
    } else if (settings.moderators.includes(target.id)) {
        botBadges = `${e.badge_moderator1}${e.badge_moderator2}${e.badge_moderator3}${e.badge_moderator4}${e.badge_moderator5}`;
    } else if (settings.testers.includes(target.id)) {
        botBadges = `${e.badge_tester1}${e.badge_tester2}${e.badge_tester3}${e.badge_tester4}`;
    }

    let isBoosting = false;
    let member;
    if (interaction.guild) {
        member = await interaction.guild.members.fetch({ user: target.id, force: true }).catch(() => null);
        if (member && (member.premiumSince || member.premiumSinceTimestamp)) {
            isBoosting = true;
        }
    }

    //let titleSuffix = ' Information';
    let titleSuffix = '';
    if (target.bot) {
        let verified = false;
        if (flags & 65536) {
            verified = true;
        }

        titleSuffix = verified
            ? ` ${e.discord_verifiedApp1}${e.discord_verifiedApp2}${e.discord_verifiedApp3}`
            : ` ${e.discord_app1}${e.discord_app2}`;
    }

    let title = `${t('commands:user.about', { user: `[${target.displayName}](https://discord.com/users/${target.id})` })}${isBoosting ? ` ${e.blurple_boost}` : `${titleSuffix}`}`;

    const waterfallIds = ['1435231722714169435', '1444044444289470484'];

    if (waterfallIds.includes(target.id)) {
        title += `\n-# ${t('commands:user.waterfall_tag')} ${e.verified_check_bw}`;

        if (interaction.guild) {
            try {
                const serverConf = await Server.findOne({ serverID: interaction.guild.id }).select('botProfile').lean();
                if (serverConf && serverConf.botProfile) {
                    const themeNames = {
                        default: "Default",
                        crimson: "Crimson",
                        azure: "Azure",
                        amethyst: "Amethyst",
                        amethyst_glow: "Amethyst (Glow)",
                        sea_breeze: "Sea Breeze"
                    };
                    const themeName = themeNames[serverConf.botProfile] || "Default";
                    title += `\n-# ${t('commands:user.theme', { theme: themeName })}`;
                } else {
                    title += `\n-# ${t('commands:user.theme', { theme: "Default" })}`;
                }
            } catch (err) { }
        }
    }

    if (botBadges) {
        title += `\n-# ${botBadges}`;
    }

    let usernameDisplay = target.username;
    if (target.discriminator && target.discriminator !== '0') {
        usernameDisplay += `#${target.discriminator}`;
    }

    let accentColor = 0x5865F2;
    if (member && member.displayColor !== 0) {
        accentColor = member.displayColor;
    } else if (user.accent_color) {
        accentColor = user.accent_color;
    }

    const globalAvatar = target.displayAvatarURL({ size: 2048 });
    const serverAvatar = member && member.avatar ? member.avatarURL({ size: 2048 }) : null;
    const displayAvatar = serverAvatar || globalAvatar;

    let globalBanner = null;
    if (user.banner) {
        globalBanner = `https://cdn.discordapp.com/banners/${user.id}/${user.banner}.${user.banner.startsWith('a_') ? 'gif' : 'png'}?size=2048`;
    }
    const serverBanner = member && member.banner ? member.bannerURL({ size: 2048 }) : null;
    const displayBanner = serverBanner || globalBanner;

    const section = new SectionBuilder()
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(displayAvatar))
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent([
                `# ${title}`,
                `-# **${t('commands:user.created_date') || 'Created at'}:** <t:${Math.floor(target.createdTimestamp / 1000)}:F>`,
                ...(interaction.guild && member?.joinedTimestamp
                    ? [`-# **${t('commands:user.joined_date') || 'Joined at'}:** <t:${Math.floor(member.joinedTimestamp / 1000)}:F>`]
                    : [])
            ].join('\n'))
        );

    const container = new ContainerBuilder()
        .setAccentColor(accentColor);

    if (displayBanner) {
        container.addMediaGalleryComponents(
            new MediaGalleryBuilder().addItems(
                new MediaGalleryItemBuilder().setURL(displayBanner)
            )
        );
    }

    container.addSectionComponents(section);
    container.addSeparatorComponents(
        new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true)
    );

    let description = `### ${t('commands:user.username_id')}\n${usernameDisplay} | ${target.id}`;

    // api barely exposes badges
    // if (badgeArray.length) {
    //     description += `\n\n### ${t('commands:user.badges')}\n${badgeArray.join(' ')}`;
    // }

    let clanTag;
    if (user.clan) {
        clanTag = user.clan.tag;
    }

    if (clanTag) {
        description += `\n\n### ${t('commands:user.clan')}\n\`[${clanTag}]\``;
    }

    if (interaction.guild && member?.voice?.channel) {
        const vc = member.voice.channel;
        const vcUrl = `https://discord.com/channels/${interaction.guild.id}/${vc.id}`;
        let vcDetails = [];
        if (member.voice.streaming) vcDetails.push('Streaming');
        if (member.voice.selfVideo) vcDetails.push('Video');
        if (member.voice.selfDeaf || member.voice.serverDeaf) vcDetails.push('Deafened');
        else if (member.voice.selfMute || member.voice.serverMute) vcDetails.push('Muted');

        const detailsStr = vcDetails.length ? ` • *${vcDetails.join(', ')}*` : '';
        description += `\n\n### ${t('commands:user.voice_channel') || 'Voice Channel'}\n${e.voice_channnel} [#${vc.name}](${vcUrl}) (${vc.id})${detailsStr}`;
    }

    if (interaction.guild) {
        try {
            const serverData = await Server.findOne({ serverID: interaction.guild.id }).lean();
            if (serverData?.serverStats?.enabled) {
                const stats = await ServerStats.findOne({ guildId: interaction.guild.id });
                if (stats) {
                    const messages = stats.messageStats?.filter(s => s.userId === target.id).reduce((sum, s) => sum + s.count, 0) || 0;
                    const vcTime = stats.vcSessions?.filter(s => s.userId === target.id).reduce((sum, s) => sum + s.duration, 0) || 0;
                    const invites = stats.memberJoins?.filter(s => s.inviterId === target.id).length || 0;

                    if (messages > 0 || vcTime > 0 || invites > 0) {
                        description += `\n\n### ${t('commands:user.activity_stats') || 'Activity (30 days)'}`;
                        if (messages > 0) description += `\n${e.channel} **${messages.toLocaleString()}** ${t('commands:serverstats.messages').toLowerCase()}`;
                        if (vcTime > 0) {
                            description += `\n${e.voice_channnel} **${funcs.formatDurationPretty(vcTime * 1000, { maxUnit: 'h', excludeWeeks: true })}** ${t('commands:serverstats.voice_time').toLowerCase()}`;
                        }
                        if (invites > 0) description += `\n${e.invite} **${invites}** ${t('commands:serverstats.invites').toLowerCase()}`;
                    }
                }
            }
        } catch (err) {
            //
        }

        const hasModPerms = interaction.memberPermissions?.has(PermissionsBitField.Flags.ModerateMembers)
            || interaction.memberPermissions?.has(PermissionsBitField.Flags.Administrator)
            || interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageGuild)
            || interaction.memberPermissions?.has(PermissionsBitField.Flags.BanMembers)
            || interaction.memberPermissions?.has(PermissionsBitField.Flags.KickMembers)
            || interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageMessages)
            || interaction.member?.permissions?.has?.(PermissionsBitField.Flags.ModerateMembers)
            || interaction.member?.permissions?.has?.(PermissionsBitField.Flags.Administrator)
            || interaction.member?.permissions?.has?.(PermissionsBitField.Flags.ManageGuild)
            || interaction.member?.permissions?.has?.(PermissionsBitField.Flags.BanMembers)
            || interaction.member?.permissions?.has?.(PermissionsBitField.Flags.KickMembers)
            || interaction.member?.permissions?.has?.(PermissionsBitField.Flags.ManageMessages)
            || interaction.user.id === interaction.guild.ownerId
            || settings.devs?.includes(interaction.user.id)
            || settings.moderators?.includes(interaction.user.id);

        if (hasModPerms) {
            try {
                const warnData = await Warns.findOne({ serverID: interaction.guild.id, userID: target.id }).lean();
                const warns = warnData?.warns || [];

                const isLargeServer = interaction.guild.memberCount > 1000;

                if (isLargeServer) {
                    const infractions = await Infractions.find({ serverID: interaction.guild.id, userID: target.id }).lean();
                    const risk = funcs.getRiskTier(infractions || []);

                    if (risk.count > 0 || warns.length > 0) {
                        description += `\n\n### ${t('commands:user.infraction_assessment') || 'Infractions'}`;
                        description += `\n${e.blurple_mod} **${t('commands:user.risk_tier') || 'Tier'}:** ${risk.name}`;
                        description += `\n-# ${t('commands:user.recent_infractions', { count: risk.count }) || `${risk.count} infractions in the last 45 days.`}`;
                    }
                }

                if (warns.length > 0) {
                    description += `\n\n**${t('commands:user.active_warnings') || 'Active Warnings'}**`;
                    const recentWarns = warns.slice(-3).reverse();
                    for (const w of recentWarns) {
                        const truncatedReason = funcs.truncate(w.reason, 60);
                        description += `\n-# ${e.reply} ${truncatedReason} • <t:${Math.floor(new Date(w.timestamp).getTime() / 1000)}:R>`;
                    }
                    if (warns.length > 3) {
                        const remaining = warns.length - 3;
                        description += `\n-# ...and ${remaining} more`;
                    }
                }
            } catch (err) {
                logger.error("Error fetching user infractions in /user:", err);
            }
        }
    }

    container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(description)
    );

    container.addSeparatorComponents(
        new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true)
    );


    const row = new ActionRowBuilder();

    if (serverAvatar) {
        row.addComponents(
            new ButtonBuilder().setLabel(t('commands:user.server_avatar') || "Server Avatar").setStyle(ButtonStyle.Link).setURL(serverAvatar),
            new ButtonBuilder().setLabel(t('commands:user.default_avatar') || "Default Avatar").setStyle(ButtonStyle.Link).setURL(globalAvatar)
        );
    } else {
        row.addComponents(
            new ButtonBuilder().setLabel(t('commands:user.avatar_link')).setStyle(ButtonStyle.Link).setURL(globalAvatar)
        );
    }

    if (serverBanner) {
        row.addComponents(
            new ButtonBuilder().setLabel(t('commands:user.server_banner') || "Server Banner").setStyle(ButtonStyle.Link).setURL(serverBanner)
        );
        if (globalBanner) {
            row.addComponents(
                new ButtonBuilder().setLabel(t('commands:user.default_banner') || "Default Banner").setStyle(ButtonStyle.Link).setURL(globalBanner)
            );
        }
    } else if (globalBanner) {
        row.addComponents(
            new ButtonBuilder().setLabel(t('commands:user.banner_link')).setStyle(ButtonStyle.Link).setURL(globalBanner)
        );
    }

    container.addActionRowComponents(row);

    return interaction.editReply({ content: null, components: [container], flags: MessageFlags.IsComponentsV2 });
}

// contributors: @relentiousdragon
