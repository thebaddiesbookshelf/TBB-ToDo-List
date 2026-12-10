import {
    assertAgendaAccess,
    isAdmin
} from '../services/permissions.js';

import {
    getAgendaDetails
} from '../services/agendas.js';

import {
    getTask
} from '../services/tasks.js';

import {
    getMyReminders,
    getMyTimezone
} from '../services/reminders.js';

import {
    getPanel
} from '../database/repositories/panels.js';

import {
    canRefreshPanel,
    refreshAgendaPanels
} from '../services/panels.js';

import {
    renderTaskManager
} from '../ui/task-manager.js';

import {
    renderAgendaSettings
} from '../ui/settings.js';

import {
    renderReminders
} from '../ui/reminders.js';

import {
    PermissionError,
    ValidationError
} from '../utils/errors.js';

import {
    MessageFlags
} from '../ui/components.js';

// ─────────────────────────────────────────
// Validate database IDs
// ─────────────────────────────────────────

export function validateId(value) {
    const id = String(value ?? '');

    if (!/^[1-9]\d{0,18}$/.test(id)) {
        throw new ValidationError(
            'Invalid agenda or task reference.'
        );
    }

    if (BigInt(id) > 9223372036854775807n) {
        throw new ValidationError(
            'Invalid database reference.'
        );
    }

    return id;
}

// ─────────────────────────────────────────
// Private interaction responses
// ─────────────────────────────────────────

export async function deferPrivate(interaction) {
    if (
        !interaction.deferred &&
        !interaction.replied
    ) {
        await interaction.deferReply({
            flags: MessageFlags.Ephemeral
        });
    }
}

export async function replyPrivate(
    interaction,
    payload
) {
    const response = {
        ...payload,
        flags: MessageFlags.IsComponentsV2 |
            MessageFlags.Ephemeral
    };

    if (interaction.deferred) {
        return interaction.editReply({
            ...response,
            flags: MessageFlags.IsComponentsV2
        });
    }

    if (interaction.replied) {
        return interaction.followUp(response);
    }

    return interaction.reply(response);
}

// ─────────────────────────────────────────
// Update an existing private menu
// ─────────────────────────────────────────

export async function updatePrivate(
    interaction,
    payload
) {
    const ephemeral =
        interaction.message?.flags?.has(
            MessageFlags.Ephemeral
        );

    if (!ephemeral) {
        throw new PermissionError(
            'This action requires a private management menu.'
        );
    }

    const response = {
        ...payload,
        flags: MessageFlags.IsComponentsV2
    };

    if (interaction.deferred) {
        return interaction.editReply(response);
    }

    if (interaction.replied) {
        return interaction.editReply(response);
    }

    return interaction.update(response);
}

// ─────────────────────────────────────────
// Validate public agenda panels
// ─────────────────────────────────────────

export async function assertPublicPanel(
    interaction,
    agendaId
) {
    const id = validateId(agendaId);

    await assertAgendaAccess(
        interaction,
        id
    );

    const messageId =
        interaction.message?.id;

    if (!messageId) {
        throw new PermissionError(
            'This agenda panel is unavailable.'
        );
    }

    const panel = await getPanel(messageId);

    if (
        !panel ||
        String(panel.list_id) !== id ||
        String(panel.channel) !==
            String(interaction.channelId) ||
        !canRefreshPanel(panel)
    ) {
        throw new PermissionError(
            'This agenda panel is unavailable or protected.'
        );
    }

    return panel;
}

// ─────────────────────────────────────────
// Agenda management permissions
// ─────────────────────────────────────────

export function canManageAgenda(
    interaction,
    agenda
) {
    return (
        String(agenda.owner) ===
            String(interaction.user.id) ||
        isAdmin(interaction.member)
    );
}

// ─────────────────────────────────────────
// Reusable menu payloads
// ─────────────────────────────────────────

export async function taskManagerPayload(
    interaction,
    agendaId,
    taskId
) {
    const id = validateId(agendaId);

    const agenda = await assertAgendaAccess(
        interaction,
        id
    );

    const task = await getTask(
        interaction,
        id,
        validateId(taskId)
    );

    return renderTaskManager({
        agenda,
        task
    });
}

export async function settingsPayload(
    interaction,
    agendaId
) {
    const agenda = await assertAgendaAccess(
        interaction,
        validateId(agendaId)
    );

    return renderAgendaSettings({
        agenda,
        canManage: canManageAgenda(
            interaction,
            agenda
        )
    });
}

export async function remindersPayload(
    interaction,
    page = 0
) {
    const [reminders, timezone] =
        await Promise.all([
            getMyReminders(interaction),
            getMyTimezone(interaction)
        ]);

    return renderReminders({
        reminders,
        timezone,
        page
    });
}

export async function agendaDetails(
    interaction,
    agendaId
) {
    return getAgendaDetails(
        interaction,
        validateId(agendaId)
    );
}

// ─────────────────────────────────────────
// Refresh posted agendas
// ─────────────────────────────────────────

export async function refreshAfterChange(
    interaction,
    agendaId
) {
    const results = await refreshAgendaPanels(
        interaction.client,
        validateId(agendaId)
    );

    return {
        results,

        failed: results.some(
            result => result.status === 'failed'
        )
    };
}