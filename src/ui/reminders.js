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

import { THEME } from './theme.js';

import {
    escapeMarkdown
} from '../utils/validation.js';

const PAGE_SIZE = 8;

// ─────────────────────────────────────────
// Personal reminders
// ─────────────────────────────────────────

export function renderReminders({
    reminders,
    timezone,
    page: requestedPage = 0
}) {
    const pageCount = Math.max(
        1,
        Math.ceil(reminders.length / PAGE_SIZE)
    );

    const page = Math.max(
        0,
        Math.min(
            Number.isInteger(requestedPage)
                ? requestedPage
                : 0,
            pageCount - 1
        )
    );

    const visible = reminders.slice(
        page * PAGE_SIZE,
        (page + 1) * PAGE_SIZE
    );

    const card = container();

    card.addTextDisplayComponents(
        textDisplay([
            '-# ୨ৎ THE AGENDA EDIT',
            '# My Reminders',
            'A little nudge for future you. ♡',
            '',
            `-# Timezone: ${escapeMarkdown(timezone)}`
        ].join('\n'))
    );

    card.addSeparatorComponents(
        separator()
    );

    if (!visible.length) {
        card.addTextDisplayComponents(
            textDisplay(
                '*You have no scheduled reminders.*'
            )
        );
    }

    for (const reminder of visible) {
        const timestamp = Math.floor(
            Number(reminder.due) / 1000
        );

        card.addTextDisplayComponents(
            textDisplay([
                `**${textEmoji('reminder')} ${escapeMarkdown(
                    truncate(reminder.task_name, 180)
                )}**`,

                escapeMarkdown(
                    truncate(reminder.agenda_name, 100)
                ),

                `-# <t:${timestamp}:f> · <t:${timestamp}:R>`
            ].join('\n'))
        );
    }

    card.addSeparatorComponents(
        separator()
    );

    if (visible.length) {
        card.addActionRowComponents(
            selectMenu({
                id: 'reminders:select',

                placeholder:
                    'Select a reminder to cancel...',

                options: visible.map(reminder => ({
                    label: reminder.task_name,
                    value: reminder.id,
                    description: reminder.agenda_name,
                    emoji: 'reminder'
                }))
            })
        );
    }

    card.addActionRowComponents(
        buttonRow(
            button({
                id: 'reminders:timezone',
                label: 'Change Timezone',
                emoji: 'settings'
            })
        )
    );

    if (pageCount > 1) {
        card.addActionRowComponents(
            buttonRow(
                button({
                    id: `reminders:page:${page - 1}`,
                    emoji: 'previousPage',
                    disabled: page === 0
                }),

                button({
                    id: 'reminders:indicator',
                    label: `${page + 1} / ${pageCount}`,
                    disabled: true
                }),

                button({
                    id: `reminders:page:${page + 1}`,
                    emoji: 'nextPage',
                    disabled: page >= pageCount - 1
                })
            )
        );
    }

    card.addTextDisplayComponents(
        textDisplay(
            `-# ${reminders.length} scheduled ${reminders.length === 1
                ? 'reminder'
                : 'reminders'} · Page ${page + 1} of ${pageCount}`
        )
    );

    return v2Message(card, {
        ephemeral: true
    });
}

// ─────────────────────────────────────────
// Cancellation confirmation
// ─────────────────────────────────────────

export function renderReminderCancellation(
    reminder
) {
    const card = container(
        THEME.colors.warning
    );

    const timestamp = Math.floor(
        Number(reminder.due) / 1000
    );

    card.addTextDisplayComponents(
        textDisplay([
            '### Cancel this reminder?',
            '',
            `**${escapeMarkdown(
                truncate(reminder.task_name, 180)
            )}**`,
            '',
            `Scheduled for <t:${timestamp}:f>.`,
            '',
            'The task itself will not be affected.'
        ].join('\n'))
    );

    card.addActionRowComponents(
        buttonRow(
            button({
                id: `reminders:confirm-cancel:${reminder.id}`,
                label: 'Cancel Reminder',
                style: ButtonStyle.Danger
            }),

            button({
                id: 'reminders:back',
                label: 'Go Back',
                emoji: 'back'
            })
        )
    );

    return v2Message(card, {
        ephemeral: true
    });
}