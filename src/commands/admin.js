import { SlashCommandBuilder } from 'discord.js';

import { config } from '../config.js';

import {
    assertAdmin
} from '../services/permissions.js';

import {
    grantAccess,
    revokeAccess,
    getActiveAccess
} from '../database/repositories/access.js';

import {
    logActivity,
    getRecentActivity
} from '../database/repositories/audit.js';

import {
    container,
    textDisplay,
    separator,
    truncate,
    feedback,
    v2Message,
    MessageFlags
} from '../ui/components.js';

import {
    escapeMarkdown
} from '../utils/validation.js';

import {
    ValidationError
} from '../utils/errors.js';

import {
    createLogger
} from '../utils/logger.js';

const logger = createLogger('admin-command');

const development =
    config.app.environment !== 'production';

export const data = new SlashCommandBuilder()
    .setName(
        development ? 'admin-test' : 'admin'
    )
    .setDescription(
        'Manage Baddie Agenda access and activity.'
    )

    .addSubcommand(subcommand =>
        subcommand
            .setName('grant')
            .setDescription(
                'Grant temporary bot access.'
            )

            .addUserOption(option =>
                option
                    .setName('member')
                    .setDescription(
                        'Member receiving access.'
                    )
                    .setRequired(true)
            )

            .addIntegerOption(option =>
                option
                    .setName('days')
                    .setDescription(
                        'Number of days to grant access.'
                    )
                    .setRequired(true)
                    .setMinValue(1)
                    .setMaxValue(365)
            )
    )

    .addSubcommand(subcommand =>
        subcommand
            .setName('revoke')
            .setDescription(
                'Revoke temporary bot access.'
            )

            .addUserOption(option =>
                option
                    .setName('member')
                    .setDescription(
                        'Member whose access will be removed.'
                    )
                    .setRequired(true)
            )
    )

    .addSubcommand(subcommand =>
        subcommand
            .setName('access')
            .setDescription(
                'View active temporary access grants.'
            )
    )

    .addSubcommand(subcommand =>
        subcommand
            .setName('audit')
            .setDescription(
                'View recent bot activity.'
            )

            .addIntegerOption(option =>
                option
                    .setName('limit')
                    .setDescription(
                        'Number of recent entries.'
                    )
                    .setMinValue(1)
                    .setMaxValue(20)
            )
    );

// ─────────────────────────────────────────
// Audit helper
// ─────────────────────────────────────────

async function recordActivity(
    interaction,
    action,
    detail,
    metadata = {}
) {
    try {
        await logActivity({
            userId: interaction.user.id,
            action,
            detail,
            metadata
        });
    } catch (error) {
        logger.error(
            'Failed to record admin activity.',
            error
        );
    }
}

// ─────────────────────────────────────────
// Access list
// ─────────────────────────────────────────

function renderAccessList(entries) {
    const card = container();

    card.addTextDisplayComponents(
        textDisplay([
            '-# ୨ৎ THE AGENDA EDIT / ADMIN',
            '# Temporary Access',
            `-# ${entries.length} active access grants`
        ].join('\n'))
    );

    card.addSeparatorComponents(
        separator()
    );

    if (!entries.length) {
        card.addTextDisplayComponents(
            textDisplay(
                '*No active temporary access grants.*'
            )
        );
    }

    for (const entry of entries.slice(0, 20)) {
        const timestamp = Math.floor(
            Number(entry.expires) / 1000
        );

        card.addTextDisplayComponents(
            textDisplay([
                `**<@${entry.user}>**`,
                `-# Expires <t:${timestamp}:f> · <t:${timestamp}:R>`
            ].join('\n'))
        );
    }

    if (entries.length > 20) {
        card.addTextDisplayComponents(
            textDisplay(
                `-# Showing 20 of ${entries.length} grants.`
            )
        );
    }

    return v2Message(card, {
        ephemeral: true
    });
}

// ─────────────────────────────────────────
// Activity history
// ─────────────────────────────────────────

function renderAudit(entries) {
    const card = container();

    card.addTextDisplayComponents(
        textDisplay([
            '-# ୨ৎ THE AGENDA EDIT / ADMIN',
            '# Activity History',
            `-# ${entries.length} recent entries`
        ].join('\n'))
    );

    card.addSeparatorComponents(
        separator()
    );

    if (!entries.length) {
        card.addTextDisplayComponents(
            textDisplay(
                '*No activity has been recorded yet.*'
            )
        );
    }

    for (const entry of entries) {
        const timestamp = Math.floor(
            Number(entry.at) / 1000
        );

        const action = escapeMarkdown(
            truncate(
                String(entry.action ?? 'Activity')
                    .replaceAll('_', ' '),
                100
            )
        );

        const actor = entry.user
            ? `<@${entry.user}>`
            : 'Unknown user';

        const lines = [
            `**${action}**`,
            `-# ${actor} · <t:${timestamp}:R>`
        ];

        if (entry.detail) {
            lines.push(
                escapeMarkdown(
                    truncate(entry.detail, 250)
                )
            );
        }

        card.addTextDisplayComponents(
            textDisplay(lines.join('\n'))
        );
    }

    return v2Message(card, {
        ephemeral: true
    });
}

// ─────────────────────────────────────────
// Command execution
// ─────────────────────────────────────────

export async function execute(interaction) {
    await interaction.deferReply({
        flags: MessageFlags.Ephemeral
    });

    await assertAdmin(interaction);

    const subcommand =
        interaction.options.getSubcommand();

    switch (subcommand) {
        case 'grant': {
            const member =
                interaction.options.getUser(
                    'member',
                    true
                );

            const days =
                interaction.options.getInteger(
                    'days',
                    true
                );

            if (member.bot) {
                throw new ValidationError(
                    'Temporary access cannot be granted to bots.'
                );
            }

            const expires =
                Date.now() + days * 86400000;

            await grantAccess(
                member.id,
                expires
            );

            await recordActivity(
                interaction,
                'ACCESS_GRANTED',
                `Granted access to ${member.id} for ${days} days.`,
                {
                    targetUserId: member.id,
                    days,
                    expires
                }
            );

            return interaction.editReply(
                feedback({
                    title: 'Access granted!',
                    description: [
                        `<@${member.id}> now has temporary access.`,
                        '',
                        `**Expires:** <t:${Math.floor(expires / 1000)}:f>`
                    ].join('\n'),
                    type: 'success'
                })
            );
        }

        case 'revoke': {
            const member =
                interaction.options.getUser(
                    'member',
                    true
                );

            await revokeAccess(member.id);

            await recordActivity(
                interaction,
                'ACCESS_REVOKED',
                `Revoked temporary access for ${member.id}.`,
                {
                    targetUserId: member.id
                }
            );

            return interaction.editReply(
                feedback({
                    title: 'Temporary access removed!',
                    description:
                        `Any temporary access for <@${member.id}> has been removed. Access through administrator roles is unaffected.`,
                    type: 'success'
                })
            );
        }

        case 'access': {
            const entries =
                await getActiveAccess();

            return interaction.editReply(
                renderAccessList(entries)
            );
        }

        case 'audit': {
            const limit =
                interaction.options.getInteger(
                    'limit'
                ) ?? 10;

            const entries =
                await getRecentActivity({
                    limit
                });

            return interaction.editReply(
                renderAudit(entries)
            );
        }

        default:
            throw new Error(
                'Unknown admin subcommand.'
            );
    }
}