import { config } from '../config.js';

import {
    assertBotAccess,
    assertAgendaAccess,
    assertAgendaManagement
} from '../services/permissions.js';

import {
    createAgenda,
    editAgenda
} from '../services/agendas.js';

import {
    addTask,
    addBulkTasks,
    editTask
} from '../services/tasks.js';

import {
    getMyTimezone,
    setMyTimezone,
    scheduleReminder
} from '../services/reminders.js';

import {
    publishAgendaPanel
} from '../services/panels.js';

import {
    validateDiscordId,
    validateTimezone,
    parseDateTime
} from '../utils/validation.js';

import {
    ValidationError
} from '../utils/errors.js';

import {
    feedback
} from '../ui/components.js';

import {
    validateId,
    deferPrivate,
    replyPrivate,
    refreshAfterChange
} from './helpers.js';

// ─────────────────────────────────────────
// Form helpers
// ─────────────────────────────────────────

function field(interaction, name) {
    return interaction.fields
        .getTextInputValue(name)
        .trim();
}

export function normalizeAgendaName(name) {
    if (
        config.app.environment === 'production'
    ) {
        return name;
    }

    const prefix =
        process.env.DEV_AGENDA_PREFIX ||
        '[TEST]';

    return name.startsWith(prefix)
        ? name
        : `${prefix} ${name}`;
}

export function normalizePriority(value) {
    const priority = String(value ?? '')
        .trim()
        .toLowerCase() || 'normal';

    if (
        !['low', 'normal', 'high', 'urgent']
            .includes(priority)
    ) {
        throw new ValidationError(
            'Priority must be low, normal, high or urgent.'
        );
    }

    return priority;
}

export function normalizeAssignment(value) {
    const input = String(value ?? '').trim();

    if (!input) {
        return null;
    }

    const mention = input.match(
        /^<@!?(\d{17,20})>$/
    );

    const id = mention
        ? mention[1]
        : input;

    validateDiscordId(id);

    return id;
}

async function resolveAssignment(
    interaction,
    value
) {
    const id = normalizeAssignment(value);

    if (!id) {
        return null;
    }

    let member;

    try {
        member = await interaction.guild
            .members.fetch(id);
    } catch (error) {
        if (Number(error.code) === 10007) {
            throw new ValidationError(
                'That user is not a member of this server.'
            );
        }

        throw error;
    }

    if (member.user.bot) {
        throw new ValidationError(
            'Tasks cannot be assigned to bots.'
        );
    }

    return id;
}

async function readTaskFields(interaction) {
    const timezone = await getMyTimezone(
        interaction
    );

    const due = field(
        interaction,
        'due'
    );

    const priority = interaction.fields
        .getStringSelectValues('priority')[0]
        ?? 'normal';

    const assigned = interaction.fields
        .getSelectedUsers('assigned', false);

    const assignedId = assigned?.first()?.id ?? '';

    return {
        name: field(
            interaction,
            'name'
        ),

        description: field(
            interaction,
            'description'
        ) || null,

        priority: normalizePriority(priority),

        assignedTo: await resolveAssignment(
            interaction,
            assignedId
        ),

        dueAt: due
            ? parseDateTime(due, timezone)
            : null
    };
}

// ─────────────────────────────────────────
// Mutation feedback
// ─────────────────────────────────────────

async function savedResponse(
    interaction,
    agendaId,
    title,
    description
) {
    const refresh = await refreshAfterChange(
        interaction,
        agendaId
    );

    return replyPrivate(
        interaction,
        feedback({
            title,

            description: refresh.failed
                ? 'Your changes were saved, but a posted agenda could not be refreshed.'
                : description,

            type: refresh.failed
                ? 'warning'
                : 'success'
        })
    );
}

// ─────────────────────────────────────────
// Agenda form submissions
// ─────────────────────────────────────────

async function handleAgendaModal(
    interaction,
    action,
    agendaId
) {
    switch (action) {
        case 'create': {
            const agenda = await createAgenda(
                interaction,
                {
                    name: normalizeAgendaName(
                        field(interaction, 'name')
                    ),

                    description: field(
                        interaction,
                        'description'
                    ) || null,

                    color: field(
                        interaction,
                        'color'
                    ) || undefined
                }
            );

            try {
                await publishAgendaPanel(
                    interaction.channel,
                    agenda.id
                );
            } catch {
                return replyPrivate(
                    interaction,
                    feedback({
                        title: 'Agenda saved!',
                        description:
                            'Your agenda was created, but could not be posted. You can post it using the agenda slash command.',
                        type: 'warning'
                    })
                );
            }

            return replyPrivate(
                interaction,
                feedback({
                    title: 'Agenda created!',
                    description:
                        'Your new agenda has been posted. ♡',
                    type: 'success'
                })
            );
        }

        case 'edit': {
            const id = validateId(agendaId);

            await assertAgendaAccess(
                interaction,
                id
            );

            await assertAgendaManagement(
                interaction,
                id
            );

            await editAgenda(
                interaction,
                id,
                {
                    name: normalizeAgendaName(
                        field(interaction, 'name')
                    ),

                    description: field(
                        interaction,
                        'description'
                    ) || null
                }
            );

            return savedResponse(
                interaction,
                id,
                'Agenda updated!',
                'Your changes have been saved. ♡'
            );
        }

        case 'color': {
            const id = validateId(agendaId);

            await assertAgendaAccess(
                interaction,
                id
            );

            await assertAgendaManagement(
                interaction,
                id
            );

            await editAgenda(
                interaction,
                id,
                {
                    color: field(
                        interaction,
                        'color'
                    )
                }
            );

            return savedResponse(
                interaction,
                id,
                'Accent color updated!',
                'A little makeover never hurt anybody. ♡'
            );
        }

        default:
            throw new ValidationError(
                'Unknown agenda form.'
            );
    }
}

// ─────────────────────────────────────────
// Task form submissions
// ─────────────────────────────────────────

async function handleTaskModal(
    interaction,
    action,
    agendaId,
    taskId
) {
    const id = validateId(agendaId);

    await assertAgendaAccess(
        interaction,
        id
    );

    switch (action) {
        case 'add': {
            const values = await readTaskFields(
                interaction
            );

            await addTask(
                interaction,
                id,
                values
            );

            return savedResponse(
                interaction,
                id,
                'Task added!',
                'Your agenda is up to date. ♡'
            );
        }

        case 'bulk': {
            const tasks = await addBulkTasks(
                interaction,
                id,
                field(interaction, 'tasks')
            );

            return savedResponse(
                interaction,
                id,
                `${tasks.length} tasks added!`,
                'Look at you getting organized. ♡'
            );
        }

        case 'edit': {
            const taskReference =
                validateId(taskId);

            const values = await readTaskFields(
                interaction
            );

            await editTask(
                interaction,
                id,
                taskReference,
                values
            );

            return savedResponse(
                interaction,
                id,
                'Task updated!',
                'Your changes have been saved. ♡'
            );
        }

        case 'reminder': {
            const taskReference =
                validateId(taskId);

            const timezone = await getMyTimezone(
                interaction
            );

            const submittedTimezone =
                validateTimezone(
                    field(interaction, 'timezone')
                );

            if (submittedTimezone !== timezone) {
                throw new ValidationError(
                    'Please update your timezone through My Reminders before scheduling a reminder.'
                );
            }

            const reminder = await scheduleReminder(
                interaction,
                id,
                taskReference,
                field(interaction, 'datetime')
            );

            const timestamp = Math.floor(
                Number(reminder.due) / 1000
            );

            return replyPrivate(
                interaction,
                feedback({
                    title: 'Reminder scheduled!',
                    description: [
                        'A little nudge for future you. ♡',
                        '',
                        `**Scheduled for:** <t:${timestamp}:f>`,
                        `-# <t:${timestamp}:R>`
                    ].join('\n'),
                    type: 'success'
                })
            );
        }

        default:
            throw new ValidationError(
                'Unknown task form.'
            );
    }
}

// ─────────────────────────────────────────
// Reminder form submissions
// ─────────────────────────────────────────

async function handleReminderModal(
    interaction,
    action
) {
    if (action !== 'timezone') {
        throw new ValidationError(
            'Unknown reminder form.'
        );
    }

    const timezone = field(
        interaction,
        'timezone'
    );

    await setMyTimezone(
        interaction,
        timezone
    );

    return replyPrivate(
        interaction,
        feedback({
            title: 'Timezone updated!',
            description:
                `New reminders will use \`${timezone}\`. Previously scheduled reminders are unchanged.`,
            type: 'success'
        })
    );
}

// ─────────────────────────────────────────
// Main modal handler
// ─────────────────────────────────────────

export async function handleModal(interaction) {
    await deferPrivate(interaction);

    await assertBotAccess(interaction);

    const [
        prefix,
        namespace,
        action,
        first,
        second
    ] = interaction.customId.split(':');

    if (prefix !== 'modal') {
        throw new ValidationError(
            'This form is no longer supported.'
        );
    }

    switch (namespace) {
        case 'agenda':
            return handleAgendaModal(
                interaction,
                action,
                first
            );

        case 'task':
            return handleTaskModal(
                interaction,
                action,
                first,
                second
            );

        case 'reminders':
            return handleReminderModal(
                interaction,
                action
            );

        default:
            throw new ValidationError(
                'This form is no longer supported.'
            );
    }
}