
import * as tasks from
    '../database/repositories/tasks.js';

import {
    logActivity
} from '../database/repositories/audit.js';

import {
    assertAgendaAccess
} from './permissions.js';

import {
    validateTaskName,
    validateTaskDescription,
    validateDiscordId,
    parseBulkTasks
} from '../utils/validation.js';

import {
    NotFoundError,
    ValidationError
} from '../utils/errors.js';

import {
    createLogger
} from '../utils/logger.js';

const log = createLogger('TASK SERVICE');

const validPriorities = [
    'low',
    'normal',
    'high',
    'urgent'
];

// ─────────────────────────────────────────
// Internal helpers
// ─────────────────────────────────────────

async function recordActivity(entry) {
    try {
        await logActivity(entry);
    } catch (error) {
        log.error('Task audit logging failed.', {
            action: entry.action,
            agendaId: entry.agendaId,
            message: error.message
        });
    }
}

function requireTask(task) {
    if (!task) {
        throw new NotFoundError(
            'This task no longer exists.'
        );
    }

    return task;
}

function validatePriority(priority) {
    if (!validPriorities.includes(priority)) {
        throw new ValidationError(
            'Invalid task priority.'
        );
    }

    return priority;
}

function validateDueDate(value) {
    if (value === null) {
        return null;
    }

    const date = new Date(value);

    if (!Number.isFinite(date.getTime())) {
        throw new ValidationError(
            'Invalid due date.'
        );
    }

    return date.toISOString();
}

// ─────────────────────────────────────────
// Add individual task
// ─────────────────────────────────────────

export async function addTask(
    interaction,
    agendaId,
    {
        name,
        description = null,
        priority = 'normal',
        assignedTo = null,
        dueAt = null
    }
) {
    await assertAgendaAccess(
        interaction,
        agendaId
    );

    const task = await tasks.createTask({
        agendaId,
        name: validateTaskName(name),

        description: description
            ? validateTaskDescription(description)
            : null,

        priority: validatePriority(priority),

        assignedTo: assignedTo
            ? validateDiscordId(assignedTo)
            : null,

        dueAt: validateDueDate(dueAt),

        createdBy: interaction.user.id
    });

    await recordActivity({
        userId: interaction.user.id,
        agendaId,
        action: 'TASK_CREATED',
        detail: `Added task: ${task.name}`,
        metadata: {
            taskId: task.id
        }
    });

    return task;
}

// ─────────────────────────────────────────
// Add multiple tasks
// ─────────────────────────────────────────

export async function addBulkTasks(
    interaction,
    agendaId,
    input
) {
    await assertAgendaAccess(
        interaction,
        agendaId
    );

    const names = parseBulkTasks(input);

    const created = await tasks.createTasksBulk({
        agendaId,
        names,
        createdBy: interaction.user.id
    });

    await recordActivity({
        userId: interaction.user.id,
        agendaId,
        action: 'TASKS_BULK_CREATED',
        detail: `Added ${created.length} tasks`,
        metadata: {
            taskIds: created.map(task => task.id)
        }
    });

    return created;
}

// ─────────────────────────────────────────
// Retrieve individual task
// ─────────────────────────────────────────

export async function getTask(
    interaction,
    agendaId,
    taskId
) {
    await assertAgendaAccess(
        interaction,
        agendaId
    );

    const task = requireTask(
        await tasks.getTaskById(taskId)
    );

    if (String(task.list_id) !== String(agendaId)) {
        throw new NotFoundError(
            'This task does not belong to this agenda.'
        );
    }

    return task;
}

// ─────────────────────────────────────────
// Edit task
// ─────────────────────────────────────────

export async function editTask(
    interaction,
    agendaId,
    taskId,
    changes
) {
    const previous = await getTask(
        interaction,
        agendaId,
        taskId
    );

    const updates = {};

    if (changes.name !== undefined) {
        updates.name = validateTaskName(
            changes.name
        );
    }

    if (changes.description !== undefined) {
        updates.description = changes.description
            ? validateTaskDescription(
                changes.description
            )
            : null;
    }

    if (changes.priority !== undefined) {
        updates.priority = validatePriority(
            changes.priority
        );
    }

    if (changes.assignedTo !== undefined) {
        updates.assignedTo = changes.assignedTo
            ? validateDiscordId(changes.assignedTo)
            : null;
    }

    if (changes.dueAt !== undefined) {
        updates.dueAt = validateDueDate(
            changes.dueAt
        );
    }

    if (!Object.keys(updates).length) {
        return previous;
    }

    const updated = requireTask(
        await tasks.updateTask(
            agendaId,
            taskId,
            updates
        )
    );

    await recordActivity({
        userId: interaction.user.id,
        agendaId,
        action: 'TASK_UPDATED',
        detail: `Updated task: ${updated.name}`,
        metadata: {
            taskId,
            fields: Object.keys(updates)
        }
    });

    return updated;
}

// ─────────────────────────────────────────
// Change task status
// ─────────────────────────────────────────

export async function changeTaskStatus(
    interaction,
    agendaId,
    taskId,
    status
) {
    const previous = await getTask(
        interaction,
        agendaId,
        taskId
    );

    if (
        !Number.isInteger(status) ||
        status < 0 ||
        status > 4
    ) {
        throw new ValidationError(
            'Invalid task status.'
        );
    }

    if (previous.status === status) {
        return previous;
    }

    const updated = requireTask(
        await tasks.setTaskStatus(
            agendaId,
            taskId,
            status
        )
    );

    await recordActivity({
        userId: interaction.user.id,
        agendaId,
        action: status === 4
            ? 'TASK_COMPLETED'
            : 'TASK_STATUS_CHANGED',

        detail: `Updated status: ${updated.name}`,

        metadata: {
            taskId,
            previousStatus: previous.status,
            newStatus: status
        }
    });

    return updated;
}

export async function completeTask(
    interaction,
    agendaId,
    taskId
) {
    return changeTaskStatus(
        interaction,
        agendaId,
        taskId,
        4
    );
}

export async function reopenTask(
    interaction,
    agendaId,
    taskId
) {
    return changeTaskStatus(
        interaction,
        agendaId,
        taskId,
        0
    );
}

// ─────────────────────────────────────────
// Delete task
// ─────────────────────────────────────────

export async function deleteTask(
    interaction,
    agendaId,
    taskId
) {
    await getTask(
        interaction,
        agendaId,
        taskId
    );

    const deleted = requireTask(
        await tasks.deleteTask(
            agendaId,
            taskId
        )
    );

    await recordActivity({
        userId: interaction.user.id,
        agendaId,
        action: 'TASK_DELETED',
        detail: `Deleted task: ${deleted.name}`,
        metadata: {
            taskId
        }
    });

    return deleted;
}

// ─────────────────────────────────────────
// Restore task
// ─────────────────────────────────────────

export async function restoreTask(
    interaction,
    agendaId,
    taskId
) {
    await assertAgendaAccess(
        interaction,
        agendaId
    );

    const restored = requireTask(
        await tasks.restoreTask(
            agendaId,
            taskId
        )
    );

    await recordActivity({
        userId: interaction.user.id,
        agendaId,
        action: 'TASK_RESTORED',
        detail: `Restored task: ${restored.name}`,
        metadata: {
            taskId
        }
    });

    return restored;
}

// ─────────────────────────────────────────
// Reorder tasks
// ─────────────────────────────────────────

export async function reorderTasks(
    interaction,
    agendaId,
    orderedTaskIds
) {
    await assertAgendaAccess(
        interaction,
        agendaId
    );

    await tasks.reorderTasks(
        agendaId,
        orderedTaskIds
    );

    await recordActivity({
        userId: interaction.user.id,
        agendaId,
        action: 'TASKS_REORDERED',
        detail: 'Reordered agenda tasks.'
    });

    return true;
}

// ─────────────────────────────────────────
// Move task between agendas
// ─────────────────────────────────────────

export async function moveTask(
    interaction,
    sourceAgendaId,
    taskId,
    destinationAgendaId
) {
    await getTask(
        interaction,
        sourceAgendaId,
        taskId
    );

    const destination = await assertAgendaAccess(
        interaction,
        destinationAgendaId
    );

    const moved = requireTask(
        await tasks.moveTask(
            sourceAgendaId,
            taskId,
            destinationAgendaId
        )
    );

    await recordActivity({
        userId: interaction.user.id,
        agendaId: sourceAgendaId,
        action: 'TASK_MOVED',
        detail: `Moved task: ${moved.name} to ${destination.name}`,
        metadata: {
            taskId,
            sourceAgendaId,
            destinationAgendaId
        }
    });

    await recordActivity({
        userId: interaction.user.id,
        agendaId: destinationAgendaId,
        action: 'TASK_RECEIVED',
        detail: `Received task: ${moved.name}`,
        metadata: {
            taskId,
            sourceAgendaId,
            destinationAgendaId
        }
    });

    return moved;
}