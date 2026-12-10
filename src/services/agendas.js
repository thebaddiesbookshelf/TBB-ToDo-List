
import * as agendas from
    '../database/repositories/agendas.js';

import * as tasks from
    '../database/repositories/tasks.js';

import {
    logActivity
} from '../database/repositories/audit.js';

import {
    assertBotAccess,
    assertAgendaAccess,
    assertAgendaManagement
} from './permissions.js';

import {
    validateAgendaName,
    validateAgendaDescription,
    validateHexColor
} from '../utils/validation.js';

import {
    NotFoundError
} from '../utils/errors.js';

import {
    createLogger
} from '../utils/logger.js';

const log = createLogger('AGENDA SERVICE');

// ─────────────────────────────────────────
// Activity logging
// ─────────────────────────────────────────

async function recordActivity(entry) {
    try {
        await logActivity(entry);
    } catch (error) {
        log.error('Agenda audit logging failed.', {
            action: entry.action,
            agendaId: entry.agendaId,
            message: error.message
        });
    }
}

// ─────────────────────────────────────────
// Create agenda
// ─────────────────────────────────────────

export async function createAgenda(
    interaction,
    {
        name,
        description = null,
        color = undefined
    }
) {
    await assertBotAccess(interaction);

    const cleanName = validateAgendaName(name);

    const cleanDescription = description
        ? validateAgendaDescription(description)
        : null;

    const cleanColor = color
        ? parseInt(
            validateHexColor(color).slice(1),
            16
        )
        : undefined;

    const agenda = await agendas.createAgenda({
        name: cleanName,
        ownerId: interaction.user.id,
        description: cleanDescription,
        color: cleanColor,
        visibility: 'shared'
    });

    await recordActivity({
        userId: interaction.user.id,
        agendaId: agenda.id,
        action: 'AGENDA_CREATED',
        detail: `Created agenda: ${agenda.name}`
    });

    return agenda;
}

// ─────────────────────────────────────────
// Agenda directory
// ─────────────────────────────────────────

export async function getDirectory(interaction) {
    await assertBotAccess(interaction);

    const available = await agendas.getPublicAgendas();

    return Promise.all(
        available.map(async agenda => ({
            ...agenda,
            stats: await agendas.getAgendaStats(
                agenda.id
            )
        }))
    );
}

// ─────────────────────────────────────────
// Retrieve agenda and tasks
// ─────────────────────────────────────────

export async function getAgendaDetails(
    interaction,
    agendaId,
    { view = 'active' } = {}
) {
    const agenda = await assertAgendaAccess(
        interaction,
        agendaId
    );

    const [stats, taskList] = await Promise.all([
        agendas.getAgendaStats(agendaId),

        tasks.getAgendaTasks(agendaId, {
            view
        })
    ]);

    return {
        agenda,
        stats,
        tasks: taskList
    };
}

// ─────────────────────────────────────────
// Edit agenda
// ─────────────────────────────────────────

export async function editAgenda(
    interaction,
    agendaId,
    changes
) {
    const previous = await assertAgendaManagement(
        interaction,
        agendaId
    );

    const updates = {};

    if (changes.name !== undefined) {
        updates.name = validateAgendaName(
            changes.name
        );
    }

    if (changes.description !== undefined) {
        updates.description = changes.description
            ? validateAgendaDescription(
                changes.description
            )
            : null;
    }

    if (changes.color !== undefined) {
        updates.color = parseInt(
            validateHexColor(changes.color).slice(1),
            16
        );
    }

    if (!Object.keys(updates).length) {
        return previous;
    }

    const updated = await agendas.updateAgenda(
        agendaId,
        updates
    );

    if (!updated) {
        throw new NotFoundError(
            'This agenda no longer exists.'
        );
    }

    await recordActivity({
        userId: interaction.user.id,
        agendaId,
        action: 'AGENDA_UPDATED',
        detail: `Updated agenda: ${updated.name}`,
        metadata: {
            fields: Object.keys(updates)
        }
    });

    return updated;
}

// ─────────────────────────────────────────
// Delete agenda
// ─────────────────────────────────────────

export async function deleteAgenda(
    interaction,
    agendaId
) {
    await assertAgendaManagement(
        interaction,
        agendaId
    );

    const deleted = await agendas.deleteAgenda(
        agendaId
    );

    if (!deleted) {
        throw new NotFoundError(
            'This agenda no longer exists.'
        );
    }

    await recordActivity({
        userId: interaction.user.id,
        agendaId,
        action: 'AGENDA_DELETED',
        detail: `Deleted agenda: ${deleted.name}`
    });

    return deleted;
}
