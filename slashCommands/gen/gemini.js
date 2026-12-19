require("dotenv").config();
const { SlashCommandBuilder, MessageFlags, ContainerBuilder, SectionBuilder, TextDisplayBuilder, ThumbnailBuilder, SeparatorBuilder, SeparatorSpacingSize, ButtonBuilder, ButtonStyle, ActionRowBuilder, PermissionsBitField, MediaGalleryBuilder, MediaGalleryItemBuilder } = require('discord.js');
const axios = require('axios');
const gemini_key = process.env.GEMINI_API_KEY;
const { filterQuery } = require('./search.js');
const User = require('../../schemas/users.js');
const e = require("../../data/emoji.js");
const commandMeta = require("../../util/i18n.js").getCommandMetadata();

const MODEL_CACHE_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_INLINE_MARKDOWN_IMAGES = 3;
const MAX_INLINE_MARKDOWN_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_MODEL_SECTIONS = 5;
const MAX_MODEL_SEPARATORS = 6;
const MAX_TEXT_DISPLAY_LENGTH = 4000;
const MAX_MODEL_BODY_TEXT_LENGTH = 6000;
const lastWorkingModel = {
    text: { name: null, updatedAt: 0 },
    image: { name: null, updatedAt: 0 }
};

function getPrioritizedModels(baseList, type) {
    const entry = lastWorkingModel[type];
    if (entry?.name && (Date.now() - entry.updatedAt) < MODEL_CACHE_TTL_MS && baseList.includes(entry.name)) {
        return [entry.name, ...baseList.filter(m => m !== entry.name)];
    }
    if (entry?.name && (Date.now() - entry.updatedAt) >= MODEL_CACHE_TTL_MS) {
        entry.name = null;
        entry.updatedAt = 0;
    }
    return baseList;
}

function recordWorkingModel(type, model) {
    lastWorkingModel[type] = { name: model, updatedAt: Date.now() };
}

function clearWorkingModel(type, model) {
    if (lastWorkingModel[type]?.name === model) {
        lastWorkingModel[type] = { name: null, updatedAt: 0 };
    }
}

function extractInlineMarkdownImages(raw, maxImages) {
    const images = [];
    const groups = [];
    const segments = [];
    let textLines = [];
    let activeGroup = [];
    let skippedCount = 0;
    let inCodeBlock = false;
    const markerPattern = /\u0000GEMINI_IMAGE_(\d+)\u0000/g;
    const imagePattern = /!\[([^\]]*)\]\(((?:<[^>\n]+>|[^)\s]+))(?:\s+["'][^)]*["'])?\)/gi;
    const flushText = () => {
        const text = textLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
        if (text) segments.push({ type: 'text', text });
        textLines = [];
    };
    const flushGroup = () => {
        if (activeGroup.length > 0) {
            flushText();
            groups.push(activeGroup);
            segments.push({ type: 'images', images: activeGroup.map(index => images[index]) });
        }
        activeGroup = [];
    };

    for (const line of raw.split(/\r?\n/)) {
        if (/^\s*```/.test(line)) {
            flushGroup();
            inCodeBlock = !inCodeBlock;
            textLines.push(line);
            continue;
        }
        if (inCodeBlock) {
            textLines.push(line);
            continue;
        }

        const markedLine = line.replace(imagePattern, (match, description, rawTarget) => {
            const target = rawTarget.replace(/^<|>$/g, '');
            if (images.length >= maxImages) {
                skippedCount++;
                return '';
            }
            const dataMatch = target.match(/^data:image\/(png|jpe?g|gif|webp);base64,([A-Za-z0-9+/]+={0,2})$/i);
            let image;
            if (dataMatch) {
                const [, extension, base64] = dataMatch;
                if (base64.length % 4 === 1) {
                    skippedCount++;
                    return '';
                }
                const buffer = Buffer.from(base64, 'base64');
                if (buffer.length === 0 || buffer.length > MAX_INLINE_MARKDOWN_IMAGE_BYTES) {
                    skippedCount++;
                    return '';
                }
                image = {
                    description: description.slice(0, 1000),
                    extension: extension.toLowerCase() === 'jpeg' ? 'jpg' : extension.toLowerCase(),
                    buffer
                };
            } else {
                try {
                    const imageUrl = new URL(target);
                    if (!['http:', 'https:'].includes(imageUrl.protocol)) {
                        skippedCount++;
                        return '';
                    }
                    image = {
                        description: description.slice(0, 1000),
                        url: imageUrl.toString(),
                        buffer: null
                    };
                } catch {
                    skippedCount++;
                    return '';
                }
            }
            images.push(image);
            return `\u0000GEMINI_IMAGE_${images.length - 1}\u0000`;
        });
        const imageIndexes = [...markedLine.matchAll(markerPattern)].map(match => Number(match[1]));
        const remainingText = markedLine.replace(markerPattern, '').trim();

        if (imageIndexes.length > 0 && !remainingText) {
            activeGroup.push(...imageIndexes);
            continue;
        }

        flushGroup();
        if (imageIndexes.length > 0) {
            if (remainingText) textLines.push(remainingText);
            flushText();
            groups.push(imageIndexes);
            segments.push({ type: 'images', images: imageIndexes.map(index => images[index]) });
        } else {
            textLines.push(line);
        }
    }
    flushGroup();
    flushText();

    return {
        text: segments.filter(segment => segment.type === 'text').map(segment => segment.text).join('\n\n'),
        segments,
        groups: groups.map(group => group.map(index => images[index])),
        imageCount: images.length,
        skippedCount
    };
}

function extractModelSections(raw) {
    const segments = [];
    let textLines = [];
    const sections = [];
    let activeSection = null;
    let inCodeBlock = false;
    const flushText = () => {
        const text = textLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
        if (text) segments.push({ type: 'text', text });
        textLines = [];
    };

    for (const line of raw.split(/\r?\n/)) {
        if (/^\s*```/.test(line)) {
            inCodeBlock = !inCodeBlock;
            if (activeSection) activeSection.lines.push(line);
            else textLines.push(line);
            continue;
        }

        if (!inCodeBlock && !activeSection) {
            const separatorMatch = line.match(/^\[\[SEPARATOR (SMALL|LARGE)\]\]$/);
            if (separatorMatch) {
                flushText();
                segments.push({ type: 'separator', spacing: separatorMatch[1] });
                continue;
            }
            const startMatch = line.match(/^\[\[SECTION (THUMBNAIL|BUTTON) (.+)\]\]$/);
            if (startMatch) {
                flushText();
                activeSection = { accessoryType: startMatch[1], accessoryValue: startMatch[2], header: line, lines: [] };
                continue;
            }
        }

        if (!inCodeBlock && activeSection && line.trim() === '[[END SECTION]]') {
            const section = {
                accessoryType: activeSection.accessoryType,
                accessoryValue: activeSection.accessoryValue,
                text: activeSection.lines.join('\n').trim()
            };
            sections.push(section);
            segments.push({ type: 'section', section });
            activeSection = null;
            continue;
        }

        if (activeSection) activeSection.lines.push(line);
        else textLines.push(line);
    }

    if (activeSection) textLines.push(activeSection.header, ...activeSection.lines);
    flushText();
    return { text: segments.filter(segment => segment.type === 'text').map(segment => segment.text).join('\n\n'), sections, segments };
}

function normalizeImageUrlForComparison(rawUrl) {
    try {
        const url = new URL(rawUrl);
        if (!['http:', 'https:'].includes(url.protocol)) return null;
        url.hash = '';
        return url.toString();
    } catch {
        return null;
    }
}
//
module.exports = {
    data: new SlashCommandBuilder()
        .setName('gemini')
        .setNameLocalizations(commandMeta.gemini.name)
        .setDescription('Ask Google Gemini (AI) a question')
        .setDescriptionLocalizations(commandMeta.gemini.description)
        .addStringOption(opt =>
            opt.setName('prompt')
                .setNameLocalizations(commandMeta.gemini.option_prompt_name || {})
                .setDescription('Your question or prompt for Gemini AI')
                .setDescriptionLocalizations(commandMeta.gemini.option_prompt_description || {})
                .setRequired(true)
                .setMaxLength(1000)
        )
        .addAttachmentOption(opt =>
            opt.setName('image')
                .setDescription('Optional image for Gemini to analyze')
        )
        .addBooleanOption(opt =>
            opt.setName('ephemeral')
                .setDescription('Only show the response to you')
        ),
    integration_types: [0, 1],
    contexts: [0, 1, 2],
    dev: false,
    mod: false,
    beta: false,
    explicit: false,
    async execute(bot, interaction, funcs, settings, logger, t) {
        const prompt = interaction.options.getString('prompt');
        const imageAttachment = interaction.options.getAttachment('image');
        const isEphemeral = interaction.options.getBoolean('ephemeral') || false;
        const username = interaction.user.username;
        const today = new Date().toISOString().slice(0, 10);
        let userData = await User.findOne({ userID: interaction.user.id });

        if (!userData) {
            userData = await User.create({ userID: interaction.user.id, geminiImageUsage: { date: today, count: 0 } });
        }

        if (userData.geminiImageUsage.date !== today) {
            await User.updateOne(
                { userID: interaction.user.id },
                { $set: { 'geminiImageUsage.date': today, 'geminiImageUsage.count': 0 } }
            );
            userData.geminiImageUsage.date = today;
            userData.geminiImageUsage.count = 0;
        }

        let usageCount = userData.geminiImageUsage.count;
        let refusalBlock = '';
        if (usageCount >= 3) {
            refusalBlock = '***IMPORTANT: The user has reached their daily generated-image limit. Do not use image-generation capabilities or return a generated image. If the user asks to CREATE AN IMAGE, reply with this exact message: "I cannot generate any more images for you today, is there anything else you would like me to do?". Relevant Markdown image references using normal HTTP(S) image URLs are informational content, not generated images, and do not count toward this limit. Do not claim a referenced image was generated.';
        } else {
            refusalBlock = 'Only use image-generation capabilities when the user asks you to create an image. Relevant Markdown image references using normal HTTP(S) image URLs are informational content, not generated images, and never count toward the daily generated-image limit. Do not claim a referenced image was generated.';
        }

        const member = interaction.guild?.members.cache.get(interaction.user.id);
        let userPermsSummary = "Unknown";

        if (member) {
            const perms = member.permissions;
            if (perms.has(PermissionsBitField.Flags.Administrator)) {
                userPermsSummary = "Administrator";
            } else {
                const importantPerms = [];
                if (perms.has(PermissionsBitField.Flags.ManageMessages)) importantPerms.push("ManageMessages");
                if (perms.has(PermissionsBitField.Flags.ManageGuild)) importantPerms.push("ManageServer");
                if (perms.has(PermissionsBitField.Flags.ManageChannels)) importantPerms.push("ManageChannels");
                if (perms.has(PermissionsBitField.Flags.ModerateMembers)) importantPerms.push("Timeout");
                userPermsSummary = importantPerms.length > 0 ? importantPerms.join(", ") : "No key permissions";
            }
        }

        let emojiList = [];
        if (interaction.guild) {
            try {
                const emojis = await interaction.guild.emojis.fetch();
                if (emojis.size > 0) {
                    const shuffled = [...emojis.values()].sort(() => Math.random() - 0.5);
                    emojiList = shuffled.slice(0, 10).map(e => {
                        return e.animated ? `<a:${e.name}:${e.id}>` : `<:${e.name}:${e.id}>`;
                    });
                }
            } catch (err) {
                logger.error("[Emoji Fetch Error]", err.message);
            }
        }

        const user = `- User Permissions: ${userPermsSummary}\n
        - Message received at: ${new Date().toISOString()}\n
        ${emojiList.length > 0 ? `- Server Emojis (random sample), use wherever: ${emojiList.join(" ")}` : ""}`

        const systemPrompt = `You are a helpful assistant for Discord. Keep the normal answer and all section text to 6000 characters maximum total, and keep every individual text block at or below 4000 characters. Avoid any explicit, unsafe, or inappropriate content. If the user asks for anything unsafe, politely refuse. You may use Discord markdown (such as # for headings, ## for heading2, ### for heading3, and - for bullet points) to format your response (excluding system responses like embed color/image) as your response will be sent in a Discord channel. Do NOT prepend dashes or other characters to the start of lines unless it is a bullet point. Do NOT break Discord code blocks (\`\`\`...\`\`).

The user's Discord username is: ${username}.
The user's Gemini image generation usage for today is: ${usageCount}/3.
${refusalBlock}
${user}
***IMPORTANT:*** For EVERY response, you MUST output the following as the first lines (each on its own line, in this order):
1. A direct image URL for the embed thumbnail (or 'Default' if you don\'t have a suitable, safe image) but please try to provide one whenever you can [THUMBNAIL !== GENERATED IMAGE, YOU COULD HAVE GENERATED IMAGE AND THUMBNAIL IN A SINGLE RESPONSE, IF USER WANTED AN IMAGE GENERATED AND YOU COULDN'T DO IT, DON'T FALLBACK TO THUMBNNAIL, JUST NOTIFY USER!]. ***You MUST always provide a thumbnail link as the first line, even if you do not generate an image, even if the user is at their image limit.***
2. A valid hex color code for the embed (e.g. #4285F4), or 'Default' if you don\'t have a suitable, safe color.
3. (up to 5 lines) If you want to provide up to 5 relevant links as buttons, output each on its own line in the format (USE BUTTONS WHENEVER YOU CAN): [Button Text](https://link) (e.g. [Official Website](https://example.com)) NO SPACES OR EXTRA DASHES OR HYPHENS! FIRST FIVE LINES OF LINKS LIKE THESE ARE CONSIDERED AS BUTTONS. Only include safe, direct links. If you have no links, skip this section.
After these lines, output your actual answer as usual. ***If you cannot fulfill the user\'s request, you must STILL output the three lines above, then your refusal message. If you do not, the user will see \'No response\'.***

If the user prompt requests, describes, or implies an image, you MUST generate and return an actual image (as base64 or inlineData, not just a link or description) in your response, using Gemini's image generation capabilities, UNLESS the user's image generation usage for today is 3/3 or higher. If the user is at their image generation limit, DO NOT generate or return any inline/base64 image, or any external image pretending to be a generated image, and only use the thumbnail image link system for the embed. You MUST reply with: "I cannot generate any more images for you today, is there anything else you would like me to do?" if user reached limit

The first line MUST be a direct HTTP(S) image URL for the thumbnail, or 'Default'. Never put Markdown syntax, a data URI, or base64 in the thumbnail line. For ranked lists or answers with several distinct visual items, use 'Default' here; do not put the first item's picture in the floating embed thumbnail.
For answers, proactively include relevant visuals whenever they would help explain or enrich the response, even if the user did not ask for an image. Aim to include at least one body image for concrete visual subjects, with up to ${MAX_INLINE_MARKDOWN_IMAGES} images total. Put each on its own line in Markdown image syntax using only a normal HTTP(S) image URL: ![short description](https://direct-image-url). Do not use base64 or data URIs in Markdown or thumbnail URLs. These body images are references, not images generated by you, and never count toward the user's image generation limit. Keep them after the thumbnail, color, and optional button lines. Make sure every image is safe and relevant.

You may also use up to ${MAX_MODEL_SECTIONS} sections for other answers when useful. Use exactly this syntax for each section:
[[SECTION THUMBNAIL https://direct-image-url]]
Section text goes here.
[[END SECTION]]
OR
[[SECTION BUTTON Button label | https://destination-url]]
Section text goes here.
[[END SECTION]]
Every section MUST have exactly one accessory: either an item-specific direct HTTP(S) thumbnail image URL or a link button with a label and HTTP(S) destination. Never use base64/data URIs for section thumbnails. Each section's text is one Text Display and MUST be no more than 4000 characters. Keep the normal answer plus all section text to 6000 characters maximum total. Keep button labels to 80 characters or fewer. For visual list items, prefer their own relevant thumbnail accessory; use a link button only when there is no suitable image URL. Do not put Markdown image syntax inside section bodies or put section markers inside code blocks. If a valid accessory is unavailable, use normal text instead of a section.
You may optionally add up to ${MAX_MODEL_SEPARATORS} separators between answer content components. Use exactly [[SEPARATOR SMALL]] for a short divider or [[SEPARATOR LARGE]] for a larger-spaced divider. Never put a separator before the first answer content or after the last answer content, the bot already adds separators at the beginning and end. Do not use more than one separator consecutively or put separator markers inside sections or code blocks.
these markdown images can  be  anywhere in your message after the thumbnail and color etc declarations just like  a document.
Note that you can use .gif links too.
Note that if you use sections, you can still use markdown images before the sections or after the  sections.

ONLY IF USER ASKS ABOUT WATERFALL: (
Waterfall is made by DevSiege Studios on Github: https://github.com/DevSeige-Studios/WaterfallBot
if the user for any help about the bot that you don't know about, don't make it up just say you don't know, we do have a /help command however for a list a commands (DO NOT CREATE A LINK FOR THIS).
DO NOT TRY MAKING THINGS UP, WE ONLY HAVE THE GITHUB PAGE, NO OTHER DOMAINS ARE AFFILIATED WITH WATERFALL. )

DO NOT APPEND A LINK/BUTTON TO WATERFALL GITHUB UNLESS THE USER ASKS ABOUT IT. 

You can use the random emojis given from the list to tailer your response better, but do not use them as a fallback for images, also try to be professional if the moment is calling for it,
Note that the user cannot reply to you again after this, so let them know all they need to know in one response. PLEASE USE PROPER DISCORD TEXT FORMATTING, no stray dashes or out of place spaces like before a first letter in a line.).
ALWAYS INCLUDE AN IMAGE LINK RELATED TO YOUR RESPONSE IN THE FIRST LINE IF YOU HAVE ANY APPROPRIATE ONES WHETHER THE USER ASKED FOR IT OR NOT.
***You do NOT have to generate an image every time unless specifically asked for, use the thumbnail image link system!*** RESPECT DISCORD EMBED DESCRIPTION LIMIT, DO NOT SEND YOUR THINKING PROCESS IN THE REPLY`;
        const fullPrompt = `${systemPrompt}\nUser: ${prompt}`;
        const safetySettings = [
            { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_MEDIUM_AND_ABOVE" },
            { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_MEDIUM_AND_ABOVE" },
            { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_MEDIUM_AND_ABOVE" },
            { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_MEDIUM_AND_ABOVE" },
            { category: "HARM_CATEGORY_CIVIC_INTEGRITY", threshold: "BLOCK_MEDIUM_AND_ABOVE" }
        ];
        const loadingContainer = new ContainerBuilder()
            .setAccentColor(0x4285F4)
            .addSectionComponents(
                new SectionBuilder()
                    .setThumbnailAccessory(new ThumbnailBuilder().setURL('https://cdn.discordapp.com/attachments/1005773484028350506/1525954900780126350/xbrw1w6.gif'))
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`# ${e.icon_gemini1} ${t('commands:gemini.gemini_thinking')}\n-# ${e.loading} ${t('common:loading')},\n${t('commands:gemini.thinking_detail')}`)
                    )
            );
        await interaction.reply({
            components: [loadingContainer],
            flags: isEphemeral ? (MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral) : MessageFlags.IsComponentsV2
        });

        async function isValidImageUrl(url) {
            if (!url || typeof url !== 'string') return false;
            //const exts = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg'];
            try {
                const u = new URL(url);
                if (!u.protocol.startsWith('http')) return false;
                //if (!exts.some(ext => u.pathname.toLowerCase().endsWith(ext))) return false;
                const res = await axios.head(url, { timeout: 2500 });
                const type = res.headers['content-type'] || '';
                return type.startsWith('image/');
            } catch {
                return false;
            }
        }

        const lowerPrompt = prompt.toLowerCase();
        const requestedImage =
            lowerPrompt.startsWith("generate an image") ||
            lowerPrompt.startsWith("create an image") ||
            lowerPrompt.startsWith("make an image") ||
            lowerPrompt.startsWith("draw an image") ||
            lowerPrompt.startsWith("make me an image") ||
            lowerPrompt.startsWith("generate me an image") ||
            lowerPrompt.startsWith("create me an image");
        const imageGenerationLimited = requestedImage && usageCount >= 3;
        let wantsImage = requestedImage && !imageGenerationLimited;

        let attachedImagePart = null;
        let attachedImageBuffer = null;
        let attachedImageFilename = 'user-image.png';
        if (imageAttachment?.url && imageAttachment.contentType?.startsWith('image/') && imageAttachment.size <= 10 * 1024 * 1024) {
            try {
                const imgRes = await axios.get(imageAttachment.url, { responseType: 'arraybuffer', timeout: 8000 });
                const mimeType = imageAttachment.contentType.split(';')[0];
                const ext = mimeType.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'png';
                attachedImageFilename = `user-image.${ext}`;
                attachedImageBuffer = Buffer.from(imgRes.data);
                attachedImagePart = {
                    inlineData: {
                        mimeType,
                        data: attachedImageBuffer.toString('base64')
                    }
                };
            } catch {
                attachedImagePart = null;
                attachedImageBuffer = null;
            }
        }

        async function generateUsingGemini(model, fullPrompt, safetySettings) {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${gemini_key}`;
            const parts = [{ text: fullPrompt }];
            if (attachedImagePart) parts.push(attachedImagePart);
            logger.debug(`[/GEMINI] Requesting model=${model}, wantsImage=${wantsImage}, modalities=${wantsImage ? "TEXT,IMAGE" : "TEXT"}, inputParts=${parts.length}`);
            try {
                const response = await axios.post(url, {
                    contents: [{ parts }],
                    generationConfig: {
                        responseModalities: wantsImage ? ["TEXT", "IMAGE"] : ["TEXT"]
                    },
                    safetySettings
                }, { headers: { "Content-Type": "application/json" }, timeout: 120000 });

                const responseData = response.data || {};
                const candidates = Array.isArray(responseData.candidates) ? responseData.candidates : [];
                const rawModelText = candidates.flatMap(candidate =>
                    (Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [])
                        .filter(part => typeof part?.text === 'string')
                        .map(part => part.text)
                ).join('\n\n');
                const safeModelText = rawModelText.replace(
                    /(data:image\/[a-z0-9.+-]+;base64,)[a-z0-9+/=]+/gi,
                    '$1[base64 payload omitted]'
                );
                const modelTextLimit = 12000;
                const modelTextPreview = safeModelText.slice(0, modelTextLimit);
                logger.debug(`[/GEMINI] Raw model text model=${model}, chars=${rawModelText.length}, truncated=${safeModelText.length > modelTextLimit}, text=${JSON.stringify(modelTextPreview)}`);
                const candidateSummary = candidates.map((candidate, candidateIndex) => ({
                    candidateIndex,
                    finishReason: candidate?.finishReason || null,
                    parts: (Array.isArray(candidate?.content?.parts) ? candidate.content.parts : []).map((part, partIndex) => ({
                        partIndex,
                        keys: Object.keys(part || {}),
                        textLength: typeof part?.text === 'string' ? part.text.length : 0,
                        inlineDataMimeType: part?.inlineData?.mimeType || null,
                        inlineDataBase64Chars: typeof part?.inlineData?.data === 'string' ? part.inlineData.data.length : 0,
                        inline_dataMimeType: part?.inline_data?.mime_type || null,
                        inline_dataBase64Chars: typeof part?.inline_data?.data === 'string' ? part.inline_data.data.length : 0
                    }))
                }));
                logger.debug(`[/GEMINI] Response model=${model}, keys=${Object.keys(responseData)}, promptBlockReason=${responseData.promptFeedback?.blockReason || 'none'}, candidates=${JSON.stringify(candidateSummary)}`);
                return responseData;
            } catch (err) {
                logger.debug(`[/GEMINI] Request failed for model=${model}, status=${err.response?.status || 'none'}, code=${err.code || 'none'}, message=${err.response?.data?.error?.message?.slice(0, 300) || 'none'}`);
                if (err.response) {
                    const status = err.response.status;
                    const msg = JSON.stringify(err.response.data || {});
                    if (
                        status === 429 ||
                        msg.includes("quota") ||
                        msg.includes("rate limit") ||
                        msg.includes("RESOURCE_EXHAUSTED")
                    ) {
                        throw { type: "RATE_LIMIT", error: err };
                    }
                }
                throw { type: "FATAL", error: err };
            }
        }

        try {
            let modelsPriority = [];
            if (wantsImage) {
                modelsPriority = [
                    "gemini-3.1-flash-image",
                    "gemini-3.1-flash-lite-image",
                    "gemini-2.5-flash-image",
                    "gemini-3.8-flash",
                    "gemini-3.6-flash",
                    "gemini-3.5-flash",
                    "gemini-3.1-flash-lite",
                    "gemini-2.5-flash"
                ];
            } else {
                modelsPriority = [
                    "gemini-3.8-flash",
                    "gemini-3.6-flash",
                    "gemini-3.5-flash",
                    "gemini-3.5-flash-lite",
                    "gemini-3.1-flash-lite",
                    "gemini-3-flash-preview",
                    "gemini-flash-latest",
                    "gemini-flash-lite-latest",
                    "gemini-2.5-flash",
                    "gemini-2.5-flash-lite"
                ];
            }

            const modelType = wantsImage ? 'image' : 'text';
            modelsPriority = getPrioritizedModels(modelsPriority, modelType);

            let response = null;
            let usedModel = null;
            for (const model of modelsPriority) {
                try {
                    response = await generateUsingGemini(model, fullPrompt, safetySettings);
                    usedModel = model;
                    recordWorkingModel(modelType, model);
                    break;
                } catch (err) {
                    clearWorkingModel(modelType, model);
                    if (err.type === "RATE_LIMIT") {
                        logger.warn(`Quota hit for ${model}, falling back...`);
                        continue;
                    } else if (err.type === "FATAL" && err.error?.response?.status === 400) {
                        logger.warn(`Model ${model} returned status 400, falling back...`);
                        wantsImage = false;
                        continue;
                    } else if (err.type === "FATAL" && err.error?.response?.status === 404) {
                        logger.warn(`Model ${model} not found (404), falling back...`);
                        continue;
                    } else if (err.type === "FATAL" && err.error?.response?.status === 503) {
                        logger.warn(`${model} Model overloaded, falling back...`);
                        continue;
                    } else {
                        logger.warn(`Error on ${model}: ${err.error?.message || err}, falling back...`);
                        continue;
                    }
                }
            }

            if (!response) {
                throw new Error("All Gemini models exhausted.");
            }

            function parseGeminiResponse(response) {
                if (!response || !response.candidates || response.candidates.length === 0) {
                    logger.debug("[/GEMINI] No candidates found in response");
                    return { text: t('commands:gemini.no_response'), imageData: null };
                }

                let textParts = [];
                let imageData = null;

                for (const candidate of response.candidates) {
                    if (!candidate.content || !candidate.content.parts) continue;

                    for (const part of candidate.content.parts) {
                        if (part.text && typeof part.text === "string" && part.text.trim() !== "") {
                            textParts.push(part.text.trim());
                        }

                        if (!imageData && part.inlineData &&
                            part.inlineData.mimeType?.startsWith("image/") &&
                            part.inlineData.data) {
                            imageData = part.inlineData.data;
                        }
                    }
                }

                const text = textParts.length ? textParts.join("\n\n") : t('commands:gemini.no_response');

                return { text, imageData };
            }


            let { text, imageData } = parseGeminiResponse(response);
            if (usageCount >= 3) imageData = null;
            logger.debug(`[/GEMINI] Extraction result model=${usedModel || 'none'}, wantsImage=${wantsImage}, imageFound=${Boolean(imageData)}, imageBase64Chars=${imageData?.length || 0}, textChars=${text.length}`);
            /*
                  let text = response.data?.candidates?.[0]?.content?.parts?.[0]?.text || 'No response.';
                  let imageData = null;
                 if (response.data?.candidates?.[0]?.content?.parts) {
                    for (const part of response.data.candidates[0].content.parts) {
                      if (part.inlineData && part.inlineData.mimeType?.startsWith('image/') && part.inlineData.data) {
                        imageData = part.inlineData.data;
                        break;
                      }
                    }
                  } */
            function cleanGeminiOutput(raw, defaultThumb, defaultColor) {
                if (!raw || typeof raw !== 'string') return `${defaultThumb}\n${defaultColor}\nNo response.`;
                raw = raw.replace(/\\`\\`\\`/g, '```');
                let lines = raw.split(/\r?\n/);
                while (lines.length && lines[0].trim() === '') lines.shift();
                while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
                lines = lines.map(line => {
                    if (/^-\s*#/.test(line)) return line.replace(/^-\s*/, '');
                    if (/^-\s*```/.test(line)) return line.replace(/^-\s*/, '');
                    if (/^-\s*$/.test(line)) return '';
                    return line;
                });
                let cleaned = [];
                let lastBlank = false;
                for (let l of lines) {
                    if (l.trim() === '') {
                        if (!lastBlank) cleaned.push('');
                        lastBlank = true;
                    } else {
                        cleaned.push(l);
                        lastBlank = false;
                    }
                }
                lines = cleaned;
                let inCode = false;
                lines = lines.map(line => {
                    if (/^```/.test(line.trim())) inCode = !inCode;
                    if (inCode && line.startsWith(' ')) return line;
                    return line;
                });
                let thumb = lines[0]?.trim();
                if (!thumb || thumb.toLowerCase() === 'default' || !/^https?:\/\/.+\.(png|jpg|jpeg|gif|webp|svg)$/i.test(thumb)) {
                    lines[0] = defaultThumb;
                }
                let color = lines[1]?.trim();
                if (!color || color.toLowerCase() === 'default' || !/^#([0-9a-f]{6})$/i.test(color)) {
                    lines[1] = defaultColor;
                }
                let i = 2;
                while (i < lines.length && lines[i].trim() === '') i++;
                lines = lines.slice(0, 2).concat(lines.slice(i));
                let btns = [];
                let j = 2;
                while (j < lines.length && /^\[.{1,40}\]\(https?:\/\/.+\)$/.test(lines[j].trim()) && btns.length < 5) {
                    btns.push(lines[j]);
                    j++;
                }
                let k = j;
                while (k < lines.length && lines[k].trim() === '') k++;
                lines = lines.slice(0, 2).concat(btns).concat(lines.slice(k));
                if (lines.length <= 2 + btns.length) lines.push('No response.');
                return lines.join('\n');
            }
            const defaultThumb = 'https://cdn.discordapp.com/attachments/1005773484028350506/1525954900780126350/xbrw1w6.gif';
            const defaultColor = '#5865F2';
            text = cleanGeminiOutput(text, defaultThumb, defaultColor);

            let [thumbLine, colorLine, ...restLines] = text.split('\n');
            while (thumbLine !== undefined && thumbLine.trim() === '') {
                [thumbLine, colorLine, ...restLines] = [colorLine, ...restLines];
            }
            while (colorLine !== undefined && colorLine.trim() === '') {
                [colorLine, ...restLines] = restLines;
            }
            let buttonLines = [];
            let buttonParseCount = 0;
            while (restLines.length && buttonLines.length < 5) {
                let line = restLines[0].trim();
                if (/^[-•]\s*\[.{1,40}\]\(https?:\/\/.+\)$/.test(line)) {
                    line = line.replace(/^[-•]\s*/, '');
                }
                if (/^\[.{1,40}\]\(https?:\/\/.+\)$/.test(line)) {
                    buttonLines.push(line);
                    restLines.shift();
                } else {
                    break;
                }
                buttonParseCount++;
            }
            const buttons = buttonLines.map(line => {
                const match = line.match(/^\[(.{1,40})\]\((https?:\/\/.+)\)$/);
                if (!match) return null;
                let [, label, url] = match;
                if (!/^https?:\/.*/.test(url) || /javascript:|discord:\/\//i.test(url)) return null;
                label = label.slice(0, 40);
                return new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(label).setURL(url);
            }).filter(Boolean);
            let safeThumb = (thumbLine && thumbLine.trim().toLowerCase() !== 'default' && /^https?:\/\/.+/i.test(thumbLine.trim())) ? thumbLine.trim() : 'https://cdn.discordapp.com/attachments/1005773484028350506/1525954900780126350/xbrw1w6.gif';
            let safeColor = (colorLine && colorLine.trim().toLowerCase() !== 'default' && /^#([0-9a-f]{6})$/i.test(colorLine.trim())) ? colorLine.trim() : '#4285F4';
            if (safeThumb !== 'https://cdn.discordapp.com/attachments/1005773484028350506/1525954900780126350/xbrw1w6.gif') {
                const valid = await isValidImageUrl(safeThumb);
                if (!valid) {
                    safeThumb = 'https://cdn.discordapp.com/attachments/1005773484028350506/1525954900780126350/xbrw1w6.gif';
                }
            }
            let accentColor = parseInt(safeColor.replace('#', ''), 16);
            let answer = restLines.join('\n').trim();
            if (imageGenerationLimited) {
                answer = "I cannot generate any more images for you today, is there anything else you would like me to do?";
            }
            if ((!answer || answer.toLowerCase() === 'no response.') && imageData) {
                answer = t('commands:gemini.generated_image');
            } else if (!answer) {
                answer = t('commands:gemini.no_response');
            }
            if (requestedImage && !imageData) {
                answer += `\n\n-# Image generation is unavailable at the moment.`;
            }
            const extractedSections = extractModelSections(answer);
            const renderSegments = [];
            const displayedImageUrls = new Set();
            let remainingTextBudget = MAX_MODEL_BODY_TEXT_LENGTH;
            let remainingMarkdownImages = MAX_INLINE_MARKDOWN_IMAGES;
            let markdownImageCount = 0;
            let skippedMarkdownImageCount = 0;
            let invalidInlineImageUrlCount = 0;
            let renderedSectionCount = 0;
            let renderedSeparatorCount = 0;

            const appendTextSegment = rawText => {
                let content = rawText.trim();
                if (!content || remainingTextBudget <= 0) return;
                const lengthLimit = Math.min(MAX_TEXT_DISPLAY_LENGTH, remainingTextBudget);
                if (content.length > lengthLimit) {
                    content = lengthLimit > 3 ? `${content.slice(0, lengthLimit - 3)}...` : content.slice(0, lengthLimit);
                }
                renderSegments.push({ type: 'text', content });
                remainingTextBudget -= content.length;
            };

            const appendImageGroup = async images => {
                const validImages = [];
                for (const image of images) {
                    if (image.url && !(await isValidImageUrl(image.url))) {
                        invalidInlineImageUrlCount++;
                        continue;
                    }
                    validImages.push(image);
                    if (image.url) {
                        const normalizedUrl = normalizeImageUrlForComparison(image.url);
                        if (normalizedUrl) displayedImageUrls.add(normalizedUrl);
                    }
                }
                if (validImages.length > 0) renderSegments.push({ type: 'images', images: validImages });
            };

            const appendMarkdownText = async rawText => {
                const parsed = extractInlineMarkdownImages(rawText, remainingMarkdownImages);
                remainingMarkdownImages = Math.max(0, remainingMarkdownImages - parsed.imageCount);
                markdownImageCount += parsed.imageCount;
                skippedMarkdownImageCount += parsed.skippedCount;
                for (const segment of parsed.segments) {
                    if (segment.type === 'text') appendTextSegment(segment.text);
                    else await appendImageGroup(segment.images);
                }
            };

            const createSectionBuilder = async section => {
                const sectionBuilder = new SectionBuilder();
                if (section.accessoryType === 'THUMBNAIL') {
                    let thumbnailUrl;
                    try {
                        thumbnailUrl = new URL(section.accessoryValue);
                    } catch {
                        return null;
                    }
                    if (!['http:', 'https:'].includes(thumbnailUrl.protocol) || !(await isValidImageUrl(thumbnailUrl.toString()))) return null;
                    sectionBuilder.setThumbnailAccessory(new ThumbnailBuilder().setURL(thumbnailUrl.toString()));
                    return { builder: sectionBuilder, thumbnailUrl: thumbnailUrl.toString() };
                }

                const buttonMatch = section.accessoryValue.match(/^(.{1,80})\s+\|\s+(https?:\/\/\S+)$/);
                if (!buttonMatch || buttonMatch[2].length > 512) return null;
                const buttonLabel = buttonMatch[1].trim();
                let buttonUrl;
                try {
                    buttonUrl = new URL(buttonMatch[2]);
                } catch {
                    return null;
                }
                if (!buttonLabel || !['http:', 'https:'].includes(buttonUrl.protocol)) return null;
                sectionBuilder.setButtonAccessory(
                    new ButtonBuilder()
                        .setStyle(ButtonStyle.Link)
                        .setLabel(buttonLabel)
                        .setURL(buttonUrl.toString())
                );
                return { builder: sectionBuilder, thumbnailUrl: null };
            };

            for (const segment of extractedSections.segments) {
                if (segment.type === 'separator') {
                    const previousSegment = renderSegments.at(-1);
                    if (previousSegment && previousSegment.type !== 'separator' && renderedSeparatorCount < MAX_MODEL_SEPARATORS) {
                        renderSegments.push(segment);
                        renderedSeparatorCount++;
                    }
                    continue;
                }
                if (segment.type === 'text') {
                    await appendMarkdownText(segment.text);
                    continue;
                }

                const section = segment.section;
                if (renderedSectionCount >= MAX_MODEL_SECTIONS) {
                    await appendMarkdownText(section.text);
                    continue;
                }
                const validSection = await createSectionBuilder(section);
                if (!validSection) {
                    await appendMarkdownText(section.text);
                    continue;
                }

                const parsedSectionText = extractInlineMarkdownImages(section.text, remainingMarkdownImages);
                remainingMarkdownImages = Math.max(0, remainingMarkdownImages - parsedSectionText.imageCount);
                markdownImageCount += parsedSectionText.imageCount;
                skippedMarkdownImageCount += parsedSectionText.skippedCount;
                let sectionText = parsedSectionText.text;
                const sectionLengthLimit = Math.min(MAX_TEXT_DISPLAY_LENGTH, remainingTextBudget);
                if (!sectionText.trim() || sectionLengthLimit <= 0) {
                    await appendMarkdownText(section.text);
                    continue;
                }
                if (sectionText.length > sectionLengthLimit) {
                    sectionText = sectionLengthLimit > 3
                        ? `${sectionText.slice(0, sectionLengthLimit - 3)}...`
                        : sectionText.slice(0, sectionLengthLimit);
                }
                validSection.builder.addTextDisplayComponents(new TextDisplayBuilder().setContent(sectionText));
                renderSegments.push({ type: 'section', builder: validSection.builder });
                remainingTextBudget -= sectionText.length;
                renderedSectionCount++;
                if (validSection.thumbnailUrl) {
                    const normalizedUrl = normalizeImageUrlForComparison(validSection.thumbnailUrl);
                    if (normalizedUrl) displayedImageUrls.add(normalizedUrl);
                }
                for (const sectionBodySegment of parsedSectionText.segments) {
                    if (sectionBodySegment.type === 'images') await appendImageGroup(sectionBodySegment.images);
                }
            }

            while (renderSegments.at(-1)?.type === 'separator') {
                renderSegments.pop();
                renderedSeparatorCount--;
            }
            if (renderSegments.length === 0) appendTextSegment(imageData ? t('commands:gemini.generated_image') : t('commands:gemini.no_response'));
            logger.debug(`[/GEMINI] Markdown images extracted=${markdownImageCount}, invalidUrlsOmitted=${invalidInlineImageUrlCount}, skipped=${skippedMarkdownImageCount}, remainingDailyQuota=${Math.max(0, 3 - usageCount)}`);
            const normalizedThumbnailUrl = normalizeImageUrlForComparison(safeThumb);
            const duplicateThumbnail = normalizedThumbnailUrl && displayedImageUrls.has(normalizedThumbnailUrl);
            const numberedListItemCount = (answer.match(/^\s*(?:#{1,6}\s*)?\d+[.)]\s+/gm) || []).length;
            const usesMultiItemLayout = renderedSectionCount > 1 || numberedListItemCount >= 3;
            if (safeThumb !== defaultThumb && (duplicateThumbnail || usesMultiItemLayout)) {
                logger.debug(`[/GEMINI] Replacing embed thumbnail with default, duplicate=${Boolean(duplicateThumbnail)}, multiItemLayout=${usesMultiItemLayout}, numberedItems=${numberedListItemCount}`);
                safeThumb = defaultThumb;
            }
            logger.debug(`[/GEMINI] Model sections parsed=${extractedSections.sections.length}, rendered=${renderedSectionCount}, remainingTextBudget=${remainingTextBudget}`);
            let filteredPrompt = await filterQuery(prompt);
            if (filteredPrompt.length > 80) filteredPrompt = filteredPrompt.slice(0, 77) + '...';
            const resultContainer = new ContainerBuilder()
                .setAccentColor(accentColor)
                .addSectionComponents(
                    new SectionBuilder()
                        .setThumbnailAccessory(new ThumbnailBuilder().setURL(safeThumb))
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent(`# ${e.icon_gemini2} Gemini\n-# ${t('commands:gemini.prompt_label', { prompt: filteredPrompt })}`)
                        )
                )
                .addSeparatorComponents(
                    new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true)
                );
            let files = [];
            const galleryItems = [];
            if (attachedImagePart && attachedImageBuffer) {
                files.push({ attachment: attachedImageBuffer, name: attachedImageFilename });
                galleryItems.push(new MediaGalleryItemBuilder().setURL(`attachment://${attachedImageFilename}`));
            }
            let inlineImageFileCount = 0;
            let markdownGalleryCount = 0;
            for (const segment of renderSegments) {
                if (segment.type === 'text') {
                    resultContainer.addTextDisplayComponents(new TextDisplayBuilder().setContent(segment.content));
                } else if (segment.type === 'section') {
                    resultContainer.addSectionComponents(segment.builder);
                } else if (segment.type === 'separator') {
                    resultContainer.addSeparatorComponents(
                        new SeparatorBuilder()
                            .setDivider(true)
                            .setSpacing(segment.spacing === 'LARGE' ? SeparatorSpacingSize.Large : SeparatorSpacingSize.Small)
                    );
                } else if (segment.type === 'images') {
                    const markdownGalleryItems = segment.images.map(image => {
                        const item = new MediaGalleryItemBuilder().setDescription(image.description);
                        if (image.buffer) {
                            inlineImageFileCount++;
                            const filename = `gemini-inline-${inlineImageFileCount}.${image.extension}`;
                            files.push({ attachment: image.buffer, name: filename });
                            item.setURL(`attachment://${filename}`);
                        } else {
                            item.setURL(image.url);
                        }
                        return item;
                    });
                    resultContainer.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(...markdownGalleryItems));
                    markdownGalleryCount++;
                }
            }
            if (imageData) {
                const buffer = Buffer.from(imageData, 'base64');
                files.push({ attachment: buffer, name: 'gemini-image.png' });
                galleryItems.push(new MediaGalleryItemBuilder().setURL('attachment://gemini-image.png'));
            }
            if (galleryItems.length > 0) {
                resultContainer.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(...galleryItems));
            }
            logger.debug(`[/GEMINI] Reply media model=${usedModel || 'none'}, files=${JSON.stringify(files.map(file => ({ name: file.name, bytes: file.attachment.length })))}, galleries=${Number(galleryItems.length > 0) + markdownGalleryCount}`);
            const showModelInFooter = (settings.devs || []).includes(interaction.user.id) || process.env.CANARY === 'true';
            const modelTag = (showModelInFooter && usedModel) ? ` (${usedModel})` : '';
            const replyFlags = isEphemeral ? (MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral) : MessageFlags.IsComponentsV2;
            resultContainer
                .addSeparatorComponents(
                    new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true)
                )
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`-# Waterfall${modelTag} - ${t('commands:gemini.disclaimer')}`)
                );
            if (buttons.length > 0) {
                const actionRow = new ActionRowBuilder().addComponents(...buttons);
                resultContainer.addActionRowComponents(actionRow);
            }
            logger.debug(`[/GEMINI] Sending reply model=${usedModel || 'none'}, generatedImage=${Boolean(imageData)}, markdownImages=${markdownImageCount}, separators=${renderedSeparatorCount}, files=${files.length}, galleries=${Number(galleryItems.length > 0) + markdownGalleryCount}, components=${resultContainer.components.length}`);
            await interaction.editReply({ components: [resultContainer], files, flags: replyFlags });
            logger.debug(`[/GEMINI] Reply sent model=${usedModel || 'none'}, generatedImage=${Boolean(imageData)}, markdownImages=${markdownImageCount}, files=${files.length}`);
            if (imageData) {
                await User.updateOne(
                    { userID: interaction.user.id },
                    { $inc: { 'geminiImageUsage.count': 1 } }
                );
            }
        } catch (err) {
            logger.debug(`[/GEMINI] Command/reply failed, name=${err.name || 'Error'}, code=${err.code || 'none'}, status=${err.status || err.response?.status || 'none'}, message=${err.message?.slice(0, 300) || 'none'}`);
            let msg = `${e.pixel_cross} ${t('commands:gemini.error_generic')}`;
            const dev = settings.devs || [];
            if (dev.includes(interaction.user.id)) {
                if (err && err.stack) msg += `\nStack: ${err.stack}`;
                if (err && err.message) msg += `\nMessage: ${err.message}`;
                if (err && err.response && err.response.data) {
                    msg += `\nResponse: ${JSON.stringify(err.response.data, null, 2)}`;
                }
            }
            const errorContainer = new ContainerBuilder()
                .setAccentColor(0xFF0000)
                .addSectionComponents(
                    new SectionBuilder()
                        .setThumbnailAccessory(new ThumbnailBuilder().setURL('https://cdn.discordapp.com/attachments/1005773484028350506/1525954900780126350/xbrw1w6.gif'))
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent(`# ${e.icon_gemini1} Gemini\n-# Timestamp <t:${Math.floor(Date.now() / 1000)}:R>`)
                        )
                )
                .addSeparatorComponents(
                    new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true)
                )
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(msg)
                )
                .addSeparatorComponents(
                    new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true)
                )
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`-# Waterfall - ${t('commands:gemini.disclaimer')}`)
                );
            await interaction.editReply({ components: [errorContainer], flags: MessageFlags.IsComponentsV2 });
        }
    },
    help: {
        name: "gemini",
        description: "Ask Google Gemini (AI) a question",
        category: "General",
        permissions: [],
        botPermissions: [],
        created: 1765271948
    }
};
// contributors: @relentiousdragon, @Robelo06
