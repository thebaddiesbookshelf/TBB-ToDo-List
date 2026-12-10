import {
    assertBotAccess,
    assertAgendaAccess
} from '../services/permissions.js';

import {
    changeTaskStatus
} from '../services/tasks.js';

import {
    getMyReminders
} from '../services/reminders.js';

import {
    getPanelData
} from '../services/panels.js';

import {
    renderAgenda
} from '../ui/agenda.js';

import {
    renderReminderCancellation
} from '../ui/reminders.js';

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
    refreshAfterChange
} from './helpers.js';

import {
    ValidationError,
    PermissionError,
    NotFoundError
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
            'This action requires a private menu.'
        );
    }
}

// ─────────────────────────────────────────
// Directory selection
// ─────────────────────────────────────────

async function selectAgenda(interaction) {
    assertPrivateMenu(interaction);

    const agendaId = validateId(
        interaction.values[0]
    );

    await interaction.deferUpdate();

    await assertAgendaAccess(
        interaction,
        agendaId
    );

    const data = await getPanelData(
        agendaId,
        {
            page: 0,
            viewMode: 'active'
        }
    );

    const preview = renderAgenda(data);

    // The directory preview is read-only.
    // Public agenda controls require a
    // registered public panel.

    const card = preview.components[0];

    card.spliceComponents(
        0,
        card.components.length,

        ...card.components.filter(
            component =>
                component.toJSON().type !== 1
        )
    );

    return updatePrivate(
        interaction,
        preview
    );
}

// ─────────────────────────────────────────
// Task selection
// ─────────────────────────────────────────

async function selectTask(
    interaction,
    agendaId
) {
    const id = validateId(agendaId);

    const taskId = validateId(
        interaction.values[0]
    );

    await deferPrivate(interaction);

    await assertPublicPanel(
        interaction,
        id
    );

    return replyPrivate(
        interaction,
        await taskManagerPayload(
            interaction,
            id,
            taskId
        )
    );
}

// ─────────────────────────────────────────
// Change task status
// ─────────────────────────────────────────

async function selectStatus(
    interaction,
    agendaId,
    taskId
) {
    assertPrivateMenu(interaction);

    const id = validateId(agendaId);
    const taskReference = validateId(taskId);

    const rawStatus = interaction.values[0];

    if (!/^[0-4]$/.test(rawStatus)) {
        throw new ValidationError(
            'Invalid task status.'
        );
    }

    const status = Number(rawStatus);

    await interaction.deferUpdate();

    await changeTaskStatus(
        interaction,
        id,
        taskReference,
        status
    );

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
                title: 'Status saved',
                description:
                    'A posted agenda could not be refreshed.',
                type: 'warning'
            })
        );
    }
}

// ─────────────────────────────────────────
// Select reminder to cancel
// ─────────────────────────────────────────

async function selectReminder(interaction) {
    assertPrivateMenu(interaction);

    const reminderId = validateId(
        interaction.values[0]
    );

    await interaction.deferUpdate();

    const reminders = await getMyReminders(
        interaction
    );

    const reminder = reminders.find(
        entry =>
            String(entry.id) === reminderId
    );

    if (!reminder) {
        throw new NotFoundError(
            'This reminder is no longer available.'
        );
    }

    return updatePrivate(
        interaction,
        renderReminderCancellation(
            reminder
        )
    );
}

// ─────────────────────────────────────────
// Main select handler
// ─────────────────────────────────────────

export async function handleSelect(interaction) {
    await assertBotAccess(interaction);

    if (interaction.values.length !== 1) {
        throw new ValidationError(
            'Please select one option.'
        );
    }

    const [
        namespace,
        action,
        first,
        second
    ] = interaction.customId.split(':');

    if (
        namespace === 'directory' &&
        action === 'select'
    ) {
        return selectAgenda(interaction);
    }

    if (
        namespace === 'agenda' &&
        action === 'select'
    ) {
        return selectTask(
            interaction,
            first
        );
    }

    if (
        namespace === 'task' &&
        action === 'status'
    ) {
        return selectStatus(
            interaction,
            first,
            second
        );
    }

    if (
        namespace === 'reminders' &&
        action === 'select'
    ) {
        return selectReminder(interaction);
    }

    throw new ValidationError(
        'This menu is no longer supported.'
    );
}