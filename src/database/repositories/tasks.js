
import {
    schema,
    one,
    many,
    transaction
} from '../connection.js';

import {
    NotFoundError,
    ConflictError,
    ValidationError
} from '../../utils/errors.js';

const table = `${schema}.tasks`;
const agendas = `${schema}.lists`;
const reminders = `${schema}.reminders`;

// ─────────────────────────────────────────
// Internal helpers
// ─────────────────────────────────────────

async function lockAgenda(client, agendaId) {
    const result = await client.query(`
        SELECT id, archived
        FROM ${agendas}
        WHERE id = $1
        AND deleted = 0
        FOR UPDATE
    `, [agendaId]);

    const agenda = result.rows[0];

    if (!agenda) {
        throw new NotFoundError(
            'This agenda no longer exists.'
        );
    }

    if (agenda.archived) {
        throw new ConflictError(
            'Unarchive this agenda before modifying its tasks.'
        );
    }

    return agenda;
}

async function touchAgenda(client, agendaId) {
    await client.query(`
        UPDATE ${agendas}
        SET updated_at = NOW()
        WHERE id = $1
    `, [agendaId]);
}

async function getNextPosition(client, agendaId) {
    const result = await client.query(`
        SELECT COALESCE(MAX(pos), -1) + 1 AS next_pos
        FROM ${table}
        WHERE list_id = $1
    `, [agendaId]);

    return result.rows[0].next_pos;
}

// ─────────────────────────────────────────
// Create tasks
// ─────────────────────────────────────────

export async function createTask({
    agendaId,
    name,
    description = null,
    priority = 'normal',
    assignedTo = null,
    createdBy = null,
    dueAt = null
}) {
    return transaction(async client => {
        await lockAgenda(client, agendaId);

        const position = await getNextPosition(
            client,
            agendaId
        );

        const result = await client.query(`
            INSERT INTO ${table} (
                list_id,
                name,
                description,
                priority,
                assigned_to,
                created_by,
                due_at,
                pos
            )
            VALUES (
                $1, $2, $3, $4,
                $5, $6, $7, $8
            )
            RETURNING *
        `, [
            agendaId,
            name,
            description,
            priority,
            assignedTo,
            createdBy,
            dueAt,
            position
        ]);

        await touchAgenda(client, agendaId);

        return result.rows[0];
    });
}

// ─────────────────────────────────────────
// Bulk task creation
// ─────────────────────────────────────────

export async function createTasksBulk({
    agendaId,
    names,
    createdBy = null
}) {
    if (!names.length) {
        return [];
    }

    return transaction(async client => {
        await lockAgenda(client, agendaId);

        const startPosition = await getNextPosition(
            client,
            agendaId
        );

        const result = await client.query(`
            INSERT INTO ${table} (
                list_id,
                name,
                created_by,
                pos
            )
            SELECT
                $1::BIGINT,
                input.name,
                $3::TEXT,
                (
                    $4::INTEGER +
                    input.ordinality - 1
                )::INTEGER
            FROM unnest($2::TEXT[])
                WITH ORDINALITY
                AS input(name, ordinality)
            RETURNING *
        `, [
            agendaId,
            names,
            createdBy,
            startPosition
        ]);

        await touchAgenda(client, agendaId);

        return result.rows.sort(
            (a, b) => a.pos - b.pos
        );
    });
}

// ─────────────────────────────────────────
// Retrieve tasks
// ─────────────────────────────────────────

export async function getTaskById(
    taskId,
    { includeDeleted = false } = {}
) {
    return one(`
        SELECT t.*
        FROM ${table} AS t
        INNER JOIN ${agendas} AS l
            ON l.id = t.list_id
        WHERE t.id = $1
        AND (
            $2::BOOLEAN
            OR (
                t.deleted = 0
                AND l.deleted = 0
            )
        )
    `, [taskId, includeDeleted]);
}

export async function getAgendaTasks(
    agendaId,
    {
        view = 'all',
        includeDeleted = false
    } = {}
) {
    if (!['all', 'active', 'completed'].includes(view)) {
        throw new ValidationError(
            'Invalid task view.'
        );
    }

    return many(`
        SELECT t.*
        FROM ${table} AS t
        INNER JOIN ${agendas} AS l
            ON l.id = t.list_id
        WHERE t.list_id = $1
        AND (
            $2::BOOLEAN
            OR (
                t.deleted = 0
                AND l.deleted = 0
            )
        )
        AND (
            $3::TEXT = 'all'
            OR ($3 = 'active' AND t.status <> 4)
            OR ($3 = 'completed' AND t.status = 4)
        )
        ORDER BY t.status, t.pos, t.id
    `, [agendaId, includeDeleted, view]);
}

export async function getAssignedTasks(userId) {
    return many(`
        SELECT
            t.*,
            l.name AS agenda_name
        FROM ${table} AS t
        INNER JOIN ${agendas} AS l
            ON l.id = t.list_id
        WHERE t.assigned_to = $1
        AND t.deleted = 0
        AND t.status <> 4
        AND l.deleted = 0
        AND l.archived = FALSE
        ORDER BY
            t.due_at ASC NULLS LAST,
            t.pos,
            t.id
    `, [userId]);
}

// ─────────────────────────────────────────
// Update task details
// ─────────────────────────────────────────

const editableFields = Object.freeze({
    name: 'name',
    description: 'description',
    priority: 'priority',
    assignedTo: 'assigned_to',
    dueAt: 'due_at'
});

export async function updateTask(
    agendaId,
    taskId,
    changes
) {
    const entries = Object.entries(changes)
        .filter(([key, value]) =>
            Object.hasOwn(editableFields, key) &&
            value !== undefined
        );

    if (!entries.length) {
        return one(`
            SELECT *
            FROM ${table}
            WHERE id = $1
            AND list_id = $2
            AND deleted = 0
        `, [taskId, agendaId]);
    }

    return transaction(async client => {
        await lockAgenda(client, agendaId);

        const assignments = entries.map(
            ([key], index) =>
                `${editableFields[key]} = $${index + 3}`
        );

        const values = entries.map(
            ([, value]) => value
        );

        const result = await client.query(`
            UPDATE ${table}
            SET ${assignments.join(', ')}
            WHERE id = $1
            AND list_id = $2
            AND deleted = 0
            RETURNING *
        `, [
            taskId,
            agendaId,
            ...values
        ]);

        if (!result.rows.length) {
            return null;
        }

        await touchAgenda(client, agendaId);

        return result.rows[0];
    });
}

// ─────────────────────────────────────────
// Change task status
// ─────────────────────────────────────────

export async function setTaskStatus(
    agendaId,
    taskId,
    status
) {
    if (
        !Number.isInteger(status) ||
        status < 0 ||
        status > 4
    ) {
        throw new ValidationError(
            'Invalid task status.'
        );
    }

    return transaction(async client => {
        await lockAgenda(client, agendaId);

        const result = await client.query(`
            UPDATE ${table}
            SET
                status = $3,
                completed_at = CASE
                    WHEN $3 = 4 THEN
                        COALESCE(completed_at, NOW())
                    ELSE NULL
                END
            WHERE id = $1
            AND list_id = $2
            AND deleted = 0
            RETURNING *
        `, [
            taskId,
            agendaId,
            status
        ]);

        const task = result.rows[0];

        if (!task) {
            return null;
        }

        if (status === 4) {
            await client.query(`
                UPDATE ${reminders}
                SET cancelled = TRUE
                WHERE task = $1
                AND sent = 0
            `, [taskId]);
        }

        await touchAgenda(client, agendaId);

        return task;
    });
}

export async function completeTask(
    agendaId,
    taskId
) {
    return setTaskStatus(
        agendaId,
        taskId,
        4
    );
}

export async function reopenTask(
    agendaId,
    taskId
) {
    return setTaskStatus(
        agendaId,
        taskId,
        0
    );
}

// ─────────────────────────────────────────
// Reorder tasks
// ─────────────────────────────────────────

export async function reorderTasks(
    agendaId,
    orderedTaskIds
) {
    const ids = orderedTaskIds.map(String);

    if (new Set(ids).size !== ids.length) {
        throw new ValidationError(
            'Duplicate task IDs are not allowed.'
        );
    }

    return transaction(async client => {
        await lockAgenda(client, agendaId);

        const existing = await client.query(`
            SELECT id
            FROM ${table}
            WHERE list_id = $1
            AND deleted = 0
        `, [agendaId]);

        const currentIds = new Set(
            existing.rows.map(row => String(row.id))
        );

        if (
            currentIds.size !== ids.length ||
            ids.some(id => !currentIds.has(id))
        ) {
            throw new ConflictError(
                'The task list has changed. Refresh it and try again.'
            );
        }

        await client.query(`
            UPDATE ${table} AS t
            SET pos = (input.ordinality - 1)::INTEGER
            FROM unnest($2::BIGINT[])
                WITH ORDINALITY
                AS input(id, ordinality)
            WHERE t.id = input.id
            AND t.list_id = $1
            AND t.deleted = 0
        `, [agendaId, ids]);

        await touchAgenda(client, agendaId);

        return true;
    });
}

// ─────────────────────────────────────────
// Soft deletion
// ─────────────────────────────────────────

export async function deleteTask(
    agendaId,
    taskId
) {
    return transaction(async client => {
        await lockAgenda(client, agendaId);

        const result = await client.query(`
            UPDATE ${table}
            SET deleted = 1
            WHERE id = $1
            AND list_id = $2
            AND deleted = 0
            RETURNING *
        `, [taskId, agendaId]);

        if (!result.rows.length) {
            return null;
        }

        await client.query(`
            UPDATE ${reminders}
            SET cancelled = TRUE
            WHERE task = $1
            AND sent = 0
        `, [taskId]);

        await touchAgenda(client, agendaId);

        return result.rows[0];
    });
}

export async function restoreTask(
    agendaId,
    taskId
) {
    return transaction(async client => {
        await lockAgenda(client, agendaId);

        const result = await client.query(`
            UPDATE ${table}
            SET deleted = 0
            WHERE id = $1
            AND list_id = $2
            AND deleted = 1
            RETURNING *
        `, [taskId, agendaId]);

        if (!result.rows.length) {
            return null;
        }

        await touchAgenda(client, agendaId);

        return result.rows[0];
    });
}

// ─────────────────────────────────────────
// Move task between agendas
// ─────────────────────────────────────────

export async function moveTask(
    sourceAgendaId,
    taskId,
    destinationAgendaId
) {
    if (
        String(sourceAgendaId) ===
        String(destinationAgendaId)
    ) {
        throw new ValidationError(
            'This task is already in that agenda.'
        );
    }

    return transaction(async client => {
        const agendaIds = [
            String(sourceAgendaId),
            String(destinationAgendaId)
        ].sort();

        for (const agendaId of agendaIds) {
            await lockAgenda(client, agendaId);
        }

        const position = await getNextPosition(
            client,
            destinationAgendaId
        );

        const result = await client.query(`
            UPDATE ${table}
            SET
                list_id = $3,
                pos = $4
            WHERE id = $1
            AND list_id = $2
            AND deleted = 0
            RETURNING *
        `, [
            taskId,
            sourceAgendaId,
            destinationAgendaId,
            position
        ]);

        const task = result.rows[0];

        if (!task) {
            throw new NotFoundError(
                'This task no longer exists in the source agenda.'
            );
        }

        await touchAgenda(client, sourceAgendaId);
        await touchAgenda(client, destinationAgendaId);

        return task;
    });
}