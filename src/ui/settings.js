
import { THEME } from './theme.js';

import {
    container,
    textDisplay,
    separator,
    button,
    buttonRow,
    truncate,
    v2Message,
    ButtonStyle
} from './components.js';

import {
    escapeMarkdown
} from '../utils/validation.js';

// ─────────────────────────────────────────
// Agenda settings
// ─────────────────────────────────────────

export function renderAgendaSettings({
    agenda,
    canManage = false
}) {
    const color = agenda.color
        ?? THEME.colors.default;

    const hex = '#' + color
        .toString(16)
        .padStart(6, '0')
        .toUpperCase();

    const card = container(color);

    const lines = [
        '-# ୨ৎ THE AGENDA EDIT / SETTINGS',

        `## ${escapeMarkdown(
            truncate(agenda.name, 100)
        )}`
    ];

    if (agenda.description) {
        lines.push(
            escapeMarkdown(
                truncate(agenda.description, 300)
            )
        );
    }

    lines.push(
        '',
        `**Accent color:** \`${hex}\``
    );

    card.addTextDisplayComponents(
        textDisplay(lines.join('\n'))
    );

    card.addSeparatorComponents(
        separator()
    );

    card.addActionRowComponents(
        buttonRow(
            button({
                id: `settings:edit:${agenda.id}`,
                label: 'Edit Details',
                emoji: 'edit',
                disabled: !canManage
            }),

            button({
                id: `settings:color:${agenda.id}`,
                label: 'Change Color',
                disabled: !canManage
            }),

            button({
                id: `settings:refresh:${agenda.id}`,
                label: 'Refresh'
            }),

            button({
                id: `settings:delete:${agenda.id}`,
                emoji: 'delete',
                style: ButtonStyle.Danger,
                disabled: !canManage
            })
        )
    );

    if (!canManage) {
        card.addTextDisplayComponents(
            textDisplay(
                '-# Only the agenda owner or an authorized admin can change its settings.'
            )
        );
    }

    return v2Message(card, {
        ephemeral: true
    });
}

// ─────────────────────────────────────────
// Delete agenda confirmation
// ─────────────────────────────────────────

export function renderAgendaDeleteConfirmation({
    agenda,
    stats
}) {
    const card = container(
        THEME.colors.error
    );

    card.addTextDisplayComponents(
        textDisplay([
            '### Delete this agenda?',
            '',
            `**${escapeMarkdown(
                truncate(agenda.name, 100)
            )}**`,
            '',
            `This will remove the agenda and its ${stats.total} tasks from active use.`,
            '',
            'Pending reminders will also be cancelled.'
        ].join('\n'))
    );

    card.addActionRowComponents(
        buttonRow(
            button({
                id: `settings:confirm-delete:${agenda.id}`,
                label: 'Delete Agenda',
                emoji: 'delete',
                style: ButtonStyle.Danger
            }),

            button({
                id: `settings:cancel-delete:${agenda.id}`,
                label: 'Cancel',
                emoji: 'back'
            })
        )
    );

    return v2Message(card, {
        ephemeral: true
    });
}
