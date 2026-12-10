
import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    StringSelectMenuBuilder,
    MessageFlags
} from 'discord.js';

import { THEME } from './theme.js';

import { config } from '../config.js';

// ─────────────────────────────────────────
// Emoji helpers
// ─────────────────────────────────────────

const FALLBACK_EMOJIS = Object.freeze({
    agenda: '📋',
    next: '🎀',
    busy: '💻',
    pause: '☕',
    done: '💌',

    add: '➕',
    edit: '✏️',
    delete: '🗑️',
    settings: '⚙️',
    reminder: '🔔',
    back: '↩️',
    nextPage: '➡️',
    previousPage: '⬅️',
    complete: '✔️',
    priority: '⭐'
});

function parseCustomEmoji(value) {
    const match = String(value ?? '').match(
        /^<(a?):([a-zA-Z0-9_]+):(\d{17,20})>$/
    );

    if (!match) {
        return null;
    }

    return {
        animated: match[1] === 'a',
        name: match[2],
        id: match[3]
    };
}

export function textEmoji(key) {
    const configured = config.emojis[key];

    if (parseCustomEmoji(configured)) {
        return configured;
    }

    return FALLBACK_EMOJIS[key] ?? '✦';
}

export function componentEmoji(key) {
    const configured = config.emojis[key];

    const custom = parseCustomEmoji(configured);

    if (custom) {
        return custom;
    }

    return {
        name: FALLBACK_EMOJIS[key] ?? '✨'
    };
}

// ─────────────────────────────────────────
// Text helpers
// ─────────────────────────────────────────

export function truncate(value, maxLength = 100) {
    const text = String(value ?? '');

    if (text.length <= maxLength) {
        return text;
    }

    return text.slice(0, maxLength - 1) + '…';
}

export function textDisplay(content) {
    return new TextDisplayBuilder()
        .setContent(String(content));
}

export function separator({
    spacing = SeparatorSpacingSize.Small,
    divider = true
} = {}) {
    return new SeparatorBuilder()
        .setSpacing(spacing)
        .setDivider(divider);
}

// ─────────────────────────────────────────
// Container
// ─────────────────────────────────────────

export function container(
    color = THEME.colors.default
) {
    return new ContainerBuilder()
        .setAccentColor(color);
}

// ─────────────────────────────────────────
// Buttons
// ─────────────────────────────────────────

export function button({
    id,
    label,
    emoji,
    style = ButtonStyle.Secondary,
    disabled = false
}) {
    const builder = new ButtonBuilder()
        .setCustomId(id)
        .setStyle(style)
        .setDisabled(disabled);

    if (label) {
        builder.setLabel(truncate(label, 80));
    }

    if (emoji) {
        builder.setEmoji(componentEmoji(emoji));
    }

    return builder;
}

export function buttonRow(...buttons) {
    return new ActionRowBuilder()
        .addComponents(buttons);
}

// ─────────────────────────────────────────
// Dropdown menus
// ─────────────────────────────────────────

export function selectMenu({
    id,
    placeholder,
    options,
    disabled = false
}) {
    const menu = new StringSelectMenuBuilder()
        .setCustomId(id)
        .setPlaceholder(
            truncate(placeholder, 150)
        )
        .setMinValues(1)
        .setMaxValues(1)
        .setDisabled(disabled);

    menu.addOptions(
        options.slice(0, 25).map(option => {
            const result = {
                label: truncate(option.label, 100),
                value: String(option.value)
            };

            if (option.description) {
                result.description = truncate(
                    option.description,
                    100
                );
            }

            if (option.emoji) {
                result.emoji = componentEmoji(
                    option.emoji
                );
            }

            if (option.default !== undefined) {
                result.default = option.default;
            }

            return result;
        })
    );

    return new ActionRowBuilder()
        .addComponents(menu);
}

// ─────────────────────────────────────────
// Message payload
// ─────────────────────────────────────────

export function v2Message(
    components,
    { ephemeral = false } = {}
) {
    return {
        components: Array.isArray(components)
            ? components
            : [components],

        flags: MessageFlags.IsComponentsV2 |
            (ephemeral
                ? MessageFlags.Ephemeral
                : 0),

        allowedMentions: {
            parse: []
        }
    };
}

// ─────────────────────────────────────────
// Standard feedback messages
// ─────────────────────────────────────────

export function feedback({
    title,
    description,
    type = 'neutral',
    ephemeral = true
}) {
    const color = THEME.colors[type]
        ?? THEME.colors.default;

    const card = container(color)
        .addTextDisplayComponents(
            textDisplay(
                `### ${title}\n${description}`
            )
        );

    return v2Message(card, {
        ephemeral
    });
}

export {
    ButtonStyle,
    MessageFlags,
    SeparatorSpacingSize
};
