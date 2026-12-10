
import {
    STATUSES,
    STATUS,
    THEME,
    getStatus,
    getPriority
} from './theme.js';

import {
    container,
    textDisplay,
    separator,
    button,
    buttonRow,
    selectMenu,
    textEmoji,
    truncate,
    v2Message,
    ButtonStyle
} from './components.js';

import {
    escapeMarkdown
} from '../utils/validation.js';

const STATUS_EMOJIS = [
    'agenda',
    'next',
    'busy',
    'pause',
    'done'
];

export function renderTaskManager({
    agenda,
    task
}) {
    const agendaId = agenda.id;
    const taskId = task.id;

    const card = container(
        agenda.color ?? THEME.colors.default
    );

    const status = getStatus(task.status);

    const lines = [
        '-# ୨ৎ THE AGENDA EDIT / MANAGE TASK',

        `## ${escapeMarkdown(
            truncate(task.name, 200)
        )}`,

        `-# ${escapeMarkdown(agenda.name)}`,
        '',

        `**Status:** ${textEmoji(
            STATUS_EMOJIS[task.status]
        )} ${status.label}`
    ];

    if (task.description) {
        lines.push(
            '',
            escapeMarkdown(
                truncate(task.description, 1000)
            )
        );
    }

    if (task.priority !== 'normal') {
        lines.push(
            `**Priority:** ${getPriority(
                task.priority
            ).label}`
        );
    }

    if (task.assigned_to) {
        lines.push(
            `**Assigned to:** <@${task.assigned_to}>`
        );
    }

    if (task.due_at) {
        const timestamp = Math.floor(
            new Date(task.due_at).getTime() / 1000
        );

        if (Number.isFinite(timestamp)) {
            lines.push(
                `**Due:** <t:${timestamp}:f>`
            );
        }
    }

    card.addTextDisplayComponents(
        textDisplay(lines.join('\n'))
    );

    card.addSeparatorComponents(
        separator()
    );

    card.addActionRowComponents(
        selectMenu({
            id: `task:status:${agendaId}:${taskId}`,

            placeholder: 'Change task status...',

            options: STATUSES.map(status => ({
                label: status.label,
                value: String(status.id),
                emoji: STATUS_EMOJIS[status.id],

                default:
                    status.id === task.status
            }))
        })
    );

    const completed =
        task.status === STATUS.DONE;

    card.addActionRowComponents(
        buttonRow(
            button({
                id: `task:edit:${agendaId}:${taskId}`,
                label: 'Edit',
                emoji: 'edit'
            }),

            button({
                id: `task:reminder:${agendaId}:${taskId}`,
                label: 'Reminder',
                emoji: 'reminder',
                disabled: completed
            }),

            button({
                id: `task:${
                    completed
                        ? 'reopen'
                        : 'complete'
                }:${agendaId}:${taskId}`,

                label: completed
                    ? 'Reopen'
                    : 'Complete',

                emoji: completed
                    ? 'back'
                    : 'complete'
            }),

            button({
                id: `task:delete:${agendaId}:${taskId}`,
                emoji: 'delete',
                style: ButtonStyle.Danger
            })
        )
    );

    return v2Message(card, {
        ephemeral: true
    });
}

// ─────────────────────────────────────────
// Delete confirmation
// ─────────────────────────────────────────

export function renderTaskDeleteConfirmation({
    agenda,
    task
}) {
    const card = container(
        THEME.colors.error
    );

    card.addTextDisplayComponents(
        textDisplay([
            '### Delete this task?',
            '',
            `**${escapeMarkdown(task.name)}**`,
            '',
            'This task will be removed from the agenda.'
        ].join('\n'))
    );

    card.addActionRowComponents(
        buttonRow(
            button({
                id: `task:confirm-delete:${agenda.id}:${task.id}`,
                label: 'Delete Task',
                emoji: 'delete',
                style: ButtonStyle.Danger
            }),

            button({
                id: `task:cancel-delete:${agenda.id}:${task.id}`,
                label: 'Cancel',
                emoji: 'back'
            })
        )
    );

    return v2Message(card, {
        ephemeral: true
    });
}
