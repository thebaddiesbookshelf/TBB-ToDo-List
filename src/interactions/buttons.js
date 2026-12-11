import { config } from '../config.js';

import {
    assertBotAccess,
    assertAgendaAccess,
    assertAgendaManagement
} from '../services/permissions.js';

import {
    getDirectory,
    getAgendaDetails,
    deleteAgenda
} from '../services/agendas.js';

import {
    getTask,
    completeTask,
    reopenTask,
    deleteTask
} from '../services/tasks.js';

import {
    getMyTimezone,
    cancelMyReminder
} from '../services/reminders.js';

import {
    changePanelPage,
    changePanelView
} from '../services/panels.js';

import {
    createAgendaModal,
    editAgendaModal,
    agendaColorModal,
    addTaskModal,
    bulkTasksModal,
    editTaskModal,
    scheduleReminderModal,
    timezoneModal
} from '../ui/modals.js';

import {
    renderDirectory
} from '../ui/directory.js';

import {
    renderTaskDeleteConfirmation,
    rendertaskMoveMenu
} from '../ui/task-manager.js';

import {
    renderAgendaDeleteConfirmation,
} from '../ui/settings.js';

import {
    feedback,
    MessageFlags
} from '../ui/components.js';

import {
    validateId,
    deferPrivate,
    replyPrivate,
    updatePrivate,
    assertPublicPanel,
    taskManagerPayload,
    settingsPayload,
    remindersPayload,
    refreshAfterChange
} from './helpers.js';

import {
    ValidationError,
    PermissionError
} from '../utils/errors.js';

// ─────────────────────────────────────────
// Private menu guard
// ─────────────────────────────────────────

function assertPrivateMenu(interaction) {
    if (
        !interaction.message?.flags?.has(
            MessageFlags.Ephemeral
        )
    ) {
        throw new PermissionError(
            'Please use the private management menu.'
        );
    }
}

async function deferMenu(interaction) {
    assertPrivateMenu(interaction);

    await interaction.deferUpdate();
}

// ─────────────────────────────────────────
// Directory buttons
// ─────────────────────────────────────────

async function handleDirectory(
    interaction,
    action,
    value
) {
    assertPrivateMenu(interaction);

    switch (action) {
        case 'create':
            return interaction.showModal(
                createAgendaModal()
            );

        case 'page': {
            await deferMenu(interaction);

            let agendas = await getDirectory(
                interaction
            );

            if (
                config.app.environment !==
                'production'
            ) {
                const prefix =
                    process.env.DEV_AGENDA_PREFIX ||
                    '[TEST]';

                agendas = agendas.filter(
                    agenda =>
                        agenda.name.startsWith(prefix)
                );
            }

            return updatePrivate(
                interaction,
                renderDirectory(
                    agendas,
                    Number(value)
                )
            );
        }

        default:
            throw new ValidationError(
                'Unknown directory action.'
            );
    }
}

// ─────────────────────────────────────────
// Public agenda buttons
// ─────────────────────────────────────────

async function handleAgenda(
    interaction,
    action,
    agendaId,
    value
) {
    const id = validateId(agendaId);

    const panel = await assertPublicPanel(
        interaction,
        id
    );

    switch (action) {
        case 'add':
            return interaction.showModal(
                addTaskModal(id)
            );

        case 'bulk':
            return interaction.showModal(
                bulkTasksModal(id)
            );

        case 'settings': {
            await deferPrivate(interaction);

            return replyPrivate(
                interaction,
                await settingsPayload(
                    interaction,
                    id
                )
            );
        }

        case 'page': {
            if (
                value !== 'previous' &&
                value !== 'next'
            ) {
                throw new ValidationError(
                    'Invalid page action.'
                );
            }

            await interaction.deferUpdate();

            const page =
                Number(panel.page) +
                (value === 'next' ? 1 : -1);

            return changePanelPage(
                interaction.client,
                interaction.message.id,
                page
            );
        }

        case 'view': {
            if (
                value !== 'active' &&
                value !== 'completed'
            ) {
                throw new ValidationError(
                    'Invalid agenda view.'
                );
            }

            await interaction.deferUpdate();

            return changePanelView(
                interaction.client,
                interaction.message.id,
                value
            );
        }

        default:
            throw new ValidationError(
                'Unknown agenda action.'
            );
    }
}

// ─────────────────────────────────────────
// Task management buttons
// ─────────────────────────────────────────

async function handleTask(
    interaction,
    action,
    agendaId,
    taskId,
    value
) {
    assertPrivateMenu(interaction);

    const id = validateId(agendaId);
    const taskReference = validateId(taskId);

    const agenda = await assertAgendaAccess(
        interaction,
        id
    );

    const task = await getTask(
        interaction,
        id,
        taskReference
    );

    switch (action) {
                case 'move':
        case 'move-page': {
            await deferMenu(interaction);

            let destinations = await getDirectory(
                interaction
            );

            destinations = destinations.filter(
                destination =>
                    String(destination.id) !== String(id) &&
                    !destination.archived &&
                    !destination.deleted
            );

            if (config.app.environment !== 'production') {
                const prefix =
                    process.env.DEV_AGENDA_PREFIX || '[TEST]';

                destinations = destinations.filter(
                    destination =>
                        destination.name.startsWith(prefix)
                );
            }

            const page = action === 'move-page'
                ? Number(value)
                : 0;

            return updatePrivate(
                interaction,
                renderTaskMoveMenu({
                    agenda,
                    task,
                    destinations,
                    page: Number.isInteger(page) ? page : 0
                })
            );
        }

        case 'cancel-move': {
            await deferMenu(interaction);

            return updatePrivate(
                interaction,
                await taskManagerPayload(
                    interaction,
                    id,
                    taskReference
                )
            );
        }

        case 'edit': {
            const timezone = await getMyTimezone(
                interaction
            );

            return interaction.showModal(
                editTaskModal(
                    id,
                    task,
                    timezone
                )
            );
        }

        case 'reminder': {
            if (task.status === 4) {
                throw new ValidationError(
                    'This task is already completed.'
                );
            }

            const timezone = await getMyTimezone(
                interaction
            );

            return interaction.showModal(
                scheduleReminderModal(
                    id,
                    taskReference,
                    timezone
                )
            );
        }

        case 'complete':
        case 'reopen': {
            await deferMenu(interaction);

            if (action === 'complete') {
                await completeTask(
                    interaction,
                    id,
                    taskReference
                );
            } else {
                await reopenTask(
                    interaction,
                    id,
                    taskReference
                );
            }

            const refresh = await refreshAfterChange(
                interaction,
                id
            );

            await updatePrivate(
                interaction,
                await taskManagerPayload(
                    interaction,
                    id,
                    taskReference
                )
            );

            if (refresh.failed) {
                await interaction.followUp(
                    feedback({
                        title: 'Task saved',
                        description:
                            'A posted agenda could not be refreshed.',
                        type: 'warning'
                    })
                );
            }

            return;
        }

        case 'delete':
            return updatePrivate(
                interaction,
                renderTaskDeleteConfirmation({
                    agenda,
                    task
                })
            );

        case 'cancel-delete':
            return updatePrivate(
                interaction,
                await taskManagerPayload(
                    interaction,
                    id,
                    taskReference
                )
            );

        case 'confirm-delete': {
            await deferMenu(interaction);

            await deleteTask(
                interaction,
                id,
                taskReference
            );

            const refresh = await refreshAfterChange(
                interaction,
                id
            );

            return updatePrivate(
                interaction,
                feedback({
                    title: 'Task deleted!',
                    description: refresh.failed
                        ? 'The task was removed, but a posted agenda could not be refreshed.'
                        : 'Your agenda has been updated. ♡',

                    type: refresh.failed
                        ? 'warning'
                        : 'success'
                })
            );
        }

        default:
            throw new ValidationError(
                'Unknown task action.'
            );
    }
}

// ─────────────────────────────────────────
// Agenda settings buttons
// ─────────────────────────────────────────

async function handleSettings(
    interaction,
    action,
    agendaId
) {
    assertPrivateMenu(interaction);

    const id = validateId(agendaId);

    await assertAgendaAccess(
        interaction,
        id
    );

    if (action === 'refresh') {
        await deferMenu(interaction);

        const refresh = await refreshAfterChange(
            interaction,
            id
        );

        return updatePrivate(
            interaction,
            feedback({
                title: refresh.failed
                    ? 'Refresh incomplete'
                    : 'Refresh finished!',

                description: refresh.failed
                    ? 'Some posted agendas could not be refreshed.'
                    : 'Available agenda panels have been refreshed.',

                type: refresh.failed
                    ? 'warning'
                    : 'success'
            })
        );
    }

    if (action === 'cancel-delete') {
        return updatePrivate(
            interaction,
            await settingsPayload(
                interaction,
                id
            )
        );
    }

    await assertAgendaManagement(
        interaction,
        id
    );

    const { agenda, stats } =
        await getAgendaDetails(
            interaction,
            id
        );

    switch (action) {
        case 'edit':
            return interaction.showModal(
                editAgendaModal(agenda)
            );

        case 'color':
            return interaction.showModal(
                agendaColorModal(agenda)
            );

        case 'delete':
            return updatePrivate(
                interaction,
                renderAgendaDeleteConfirmation({
                    agenda,
                    stats
                })
            );

        case 'confirm-delete': {
            await deferMenu(interaction);

            await deleteAgenda(
                interaction,
                id
            );

            const refresh = await refreshAfterChange(
                interaction,
                id
            );

            return updatePrivate(
                interaction,
                feedback({
                    title: 'Agenda deleted!',
                    description: refresh.failed
                        ? 'The agenda was deleted, but a posted panel could not be refreshed.'
                        : 'The agenda has been removed from active use.',

                    type: refresh.failed
                        ? 'warning'
                        : 'success'
                })
            );
        }

        default:
            throw new ValidationError(
                'Unknown settings action.'
            );
    }
}

// ─────────────────────────────────────────
// Reminder buttons
// ─────────────────────────────────────────

async function handleReminders(
    interaction,
    action,
    value
) {
    assertPrivateMenu(interaction);

    switch (action) {
        case 'timezone': {
            const timezone = await getMyTimezone(
                interaction
            );

            return interaction.showModal(
                timezoneModal(timezone)
            );
        }

        case 'page':
            await deferMenu(interaction);

            return updatePrivate(
                interaction,
                await remindersPayload(
                    interaction,
                    Number(value)
                )
            );

        case 'back':
            await deferMenu(interaction);

            return updatePrivate(
                interaction,
                await remindersPayload(
                    interaction
                )
            );

        case 'confirm-cancel': {
            await deferMenu(interaction);

            await cancelMyReminder(
                interaction,
                validateId(value)
            );

            return updatePrivate(
                interaction,
                await remindersPayload(
                    interaction
                )
            );
        }

        default:
            throw new ValidationError(
                'Unknown reminder action.'
            );
    }
}

// ─────────────────────────────────────────
// Main button handler
// ─────────────────────────────────────────

export async function handleButton(interaction) {
    await assertBotAccess(interaction);

    const [
        namespace,
        action,
        first,
        second,
        third
    ] = interaction.customId.split(':');

    switch (namespace) {
        case 'directory':
            return handleDirectory(
                interaction,
                action,
                first
            );

        case 'agenda':
            return handleAgenda(
                interaction,
                action,
                first,
                second
            );

        case 'task':
            return handleTask(
                interaction,
                action,
                first,
                second,
                third
            );

        case 'settings':
            return handleSettings(
                interaction,
                action,
                first
            );

        case 'reminders':
            return handleReminders(
                interaction,
                action,
                first
            );

        default:
            throw new ValidationError(
                'This button is no longer supported.'
            );
    }
}