
import { config } from '../config.js';

import * as reminders from
    '../database/repositories/reminders.js';

import * as preferences from
    '../database/repositories/preferences.js';

import {
    getTaskById
} from '../database/repositories/tasks.js';

import {
    getAgendaById
} from '../database/repositories/agendas.js';

import {
    logActivity
} from '../database/repositories/audit.js';

import {
    assertBotAccess
} from './permissions.js';

import {
    getTask
} from './tasks.js';

import {
    parseDateTime,
    validateTimezone,
    escapeMarkdown
} from '../utils/validation.js';

import {
    ValidationError,
    NotFoundError
} from '../utils/errors.js';

import {
    createLogger
} from '../utils/logger.js';

const log = createLogger('REMINDER SERVICE');

let timer = null;
let processing = null;

// ─────────────────────────────────────────
// Activity logging
// ─────────────────────────────────────────

async function recordActivity(entry) {
    try {
        await logActivity(entry);
    } catch (error) {
        log.error('Reminder audit logging failed.', {
            message: error.message
        });
    }
}

// ─────────────────────────────────────────
// Schedule a reminder
// ─────────────────────────────────────────

export async function scheduleReminder(
    interaction,
    agendaId,
    taskId,
    dateTime
) {
    const task = await getTask(
        interaction,
        agendaId,
        taskId
    );

    if (task.status === 4) {
        throw new ValidationError(
            'This task has already been completed.'
        );
    }

    const timezone = await preferences.getTimezone(
        interaction.user.id
    );

    const parsed = parseDateTime(
        dateTime,
        timezone
    );

    const due = new Date(parsed).getTime();

    if (!Number.isFinite(due) || due <= Date.now()) {
        throw new ValidationError(
            'Your reminder must be scheduled for a future date and time.'
        );
    }

    const reminder = await reminders.createReminder({
        taskId,
        userId: interaction.user.id,
        due
    });

    if (!reminder) {
        throw new ValidationError(
            'A reminder cannot be created for this task.'
        );
    }

    await recordActivity({
        userId: interaction.user.id,
        agendaId,
        action: 'REMINDER_CREATED',
        detail: `Scheduled reminder: ${task.name}`,
        metadata: {
            taskId,
            reminderId: reminder.id,
            due
        }
    });

    return reminder;
}

// ─────────────────────────────────────────
// Personal reminders
// ─────────────────────────────────────────

export async function getMyReminders(interaction) {
    await assertBotAccess(interaction);

    return reminders.getUserReminders(
        interaction.user.id
    );
}

export async function cancelMyReminder(
    interaction,
    reminderId
) {
    await assertBotAccess(interaction);

    const cancelled = await reminders.cancelReminder(
        reminderId,
        interaction.user.id
    );

    if (!cancelled) {
        throw new NotFoundError(
            'This reminder is no longer available.'
        );
    }

    await recordActivity({
        userId: interaction.user.id,
        action: 'REMINDER_CANCELLED',
        detail: 'Cancelled a scheduled reminder.',
        metadata: {
            reminderId
        }
    });

    return cancelled;
}

// ─────────────────────────────────────────
// Timezone preferences
// ─────────────────────────────────────────

export async function getMyTimezone(interaction) {
    await assertBotAccess(interaction);

    return preferences.getTimezone(
        interaction.user.id
    );
}

export async function setMyTimezone(
    interaction,
    timezone
) {
    await assertBotAccess(interaction);

    const cleanTimezone = validateTimezone(timezone);

    return preferences.setTimezone(
        interaction.user.id,
        cleanTimezone
    );
}

// ─────────────────────────────────────────
// Reminder message
// ─────────────────────────────────────────

export function buildReminderMessage(reminder) {
    const timestamp = Math.floor(
        Number(reminder.due) / 1000
    );

    return {
        content: [
            '## ୨ৎ A little reminder!',
            '',
            'Hey baddie! You asked me to remind you about this task!',
            '',
            `**${escapeMarkdown(reminder.task_name)}**`,
            `Agenda: ${escapeMarkdown(reminder.agenda_name)}`,
            `Scheduled for: <t:${timestamp}:f>`,
            '',
            'One task at a time. You\'ve got this! ♡'
        ].join('\n'),

        allowedMentions: {
            parse: []
        }
    };
}

// ─────────────────────────────────────────
// Process due reminders
// ─────────────────────────────────────────

async function deliverDueReminders(client) {
    const due = await reminders.claimDueReminders(10);

    for (const reminder of due) {
        try {
            // Recheck state before sending.
            const current = await reminders.getReminderById(
                reminder.id
            );

            if (
                !current ||
                current.sent === 1 ||
                current.cancelled
            ) {
                continue;
            }

            const task = await getTaskById(
                reminder.task
            );

            if (!task || task.status === 4) {
                await reminders.cancelReminder(
                    reminder.id,
                    reminder.user
                );

                continue;
            }

            const agenda = await getAgendaById(
                task.list_id
            );

            if (!agenda || agenda.archived) {
                await reminders.cancelReminder(
                    reminder.id,
                    reminder.user
                );

                continue;
            }

            const user = await client.users.fetch(
                reminder.user
            );

            await user.send(
                buildReminderMessage({
                    ...reminder,
                    task_name: task.name,
                    agenda_name: agenda.name
                })
            );

            const marked = await reminders.markReminderSent(
                reminder.id,
                reminder.claimed_until
            );

            if (!marked) {
                log.warn('Reminder sent but state changed.', {
                    reminderId: reminder.id
                });
            } else {
                log.info('Reminder delivered.', {
                    reminderId: reminder.id
                });
            }

        } catch (error) {
            log.warn('Reminder processing failed.', {
                reminderId: reminder.id,
                message: error.message
            });

            try {
                await reminders.markReminderFailed(
                    reminder.id,
                    reminder.claimed_until,
                    error.message
                );
            } catch (retryError) {
                log.error('Could not save reminder retry.', {
                    reminderId: reminder.id,
                    message: retryError.message
                });
            }
        }
    }
}

export function processDueReminders(client) {
    if (config.app.environment !== 'production') {
        return Promise.resolve();
    }

    if (processing) {
        return processing;
    }

    processing = deliverDueReminders(client)
        .finally(() => {
            processing = null;
        });

    return processing;
}

// ─────────────────────────────────────────
// Background reminder worker
// ─────────────────────────────────────────

export function startReminderWorker(client) {
    if (timer) {
        return;
    }

    // Never deliver real reminders during development.
    if (config.app.environment !== 'production') {
        log.info(
            'Automatic reminder delivery disabled in development.'
        );

        return;
    }

    const tick = () => {
        processDueReminders(client).catch(error => {
            log.error('Reminder worker failed.', {
                message: error.message
            });
        });
    };

    timer = setInterval(
        tick,
        config.reminders.checkInterval
    );

    timer.unref?.();

    tick();

    log.info('Reminder worker started.');
}

export async function stopReminderWorker() {
    if (timer) {
        clearInterval(timer);
        timer = null;
    }

    if (processing) {
        await processing;
    }

    log.info('Reminder worker stopped.');
}
