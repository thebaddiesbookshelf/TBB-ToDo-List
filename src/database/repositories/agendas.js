
import {
    schema,
    many,
    one,
    transaction
} from '../connection.js';

import { config } from '../../config.js';

const table = `${schema}.lists`;
const tasks = `${schema}.tasks`;
const members = `${schema}.agenda_members`;

// ─────────────────────────────────────────
// Create an agenda
// ─────────────────────────────────────────

export async function createAgenda({
    name,
    ownerId,
    description = null,
    subtitle = null,
    color = config.theme.accentColor,
    visibility = 'shared'
}) {
    return one(`
        INSERT INTO ${table} (
            name,
            owner,
            description,
            subtitle,
            color,
            visibility
        )
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING *
    `, [
        name,
        ownerId,
        description,
        subtitle,
        color,
        visibility
    ]);
}

// ─────────────────────────────────────────
// Retrieve agendas
// ─────────────────────────────────────────

export async function getAgendaById(
    agendaId,
    { includeDeleted = false } = {}
) {
    return one(`
        SELECT *
        FROM ${table}
        WHERE id = $1
        AND ($2::BOOLEAN OR deleted = 0)
    `, [agendaId, includeDeleted]);
}

export async function getOwnedAgendas(
    userId,
    { includeArchived = false } = {}
) {
    return many(`
        SELECT *
        FROM ${table}
        WHERE owner = $1
        AND deleted = 0
        AND ($2::BOOLEAN OR archived = FALSE)
        ORDER BY updated_at DESC, id DESC
    `, [userId, includeArchived]);
}

export async function getSharedAgendas(
    userId,
    { includeArchived = false } = {}
) {
    return many(`
        SELECT
            l.*,
            m.role AS member_role,
            m.expires_at AS access_expires_at
        FROM ${table} AS l
        INNER JOIN ${members} AS m
            ON m.list_id = l.id
        WHERE m.user_id = $1
        AND l.owner <> $1
        AND l.deleted = 0
        AND ($2::BOOLEAN OR l.archived = FALSE)
        AND (
            m.expires_at IS NULL
            OR m.expires_at > NOW()
        )
        ORDER BY l.updated_at DESC, l.id DESC
    `, [userId, includeArchived]);
}

export async function getPublicAgendas({
    includeArchived = false
} = {}) {
    return many(`
        SELECT *
        FROM ${table}
        WHERE visibility = 'shared'
        AND deleted = 0
        AND ($1::BOOLEAN OR archived = FALSE)
        ORDER BY updated_at DESC, id DESC
    `, [includeArchived]);
}

export async function getAllAgendas({
    includeDeleted = false,
    includeArchived = false
} = {}) {
    return many(`
        SELECT *
        FROM ${table}
        WHERE ($1::BOOLEAN OR deleted = 0)
        AND ($2::BOOLEAN OR archived = FALSE)
        ORDER BY updated_at DESC, id DESC
    `, [includeDeleted, includeArchived]);
}

// ─────────────────────────────────────────
// Agenda statistics
// ─────────────────────────────────────────

export async function getAgendaStats(agendaId) {
    const result = await one(`
        SELECT
            COUNT(*)::INTEGER AS total,

            COUNT(*) FILTER (
                WHERE status = 0
            )::INTEGER AS agenda,

            COUNT(*) FILTER (
                WHERE status = 1
            )::INTEGER AS next,

            COUNT(*) FILTER (
                WHERE status = 2
            )::INTEGER AS busy,

            COUNT(*) FILTER (
                WHERE status = 3
            )::INTEGER AS paused,

            COUNT(*) FILTER (
                WHERE status = 4
            )::INTEGER AS completed,

            COUNT(*) FILTER (
                WHERE status <> 4
                AND due_at < NOW()
            )::INTEGER AS overdue

        FROM ${tasks}
        WHERE list_id = $1
        AND deleted = 0
    `, [agendaId]);

    return {
        ...result,
        active: result.total - result.completed,

        progress: result.total === 0
            ? 0
            : Math.round(
                result.completed / result.total * 100
            )
    };
}

// ─────────────────────────────────────────
// Update agenda details
// ─────────────────────────────────────────

const editableFields = Object.freeze({
    name: 'name',
    description: 'description',
    subtitle: 'subtitle',
    color: 'color',
    visibility: 'visibility',
    archived: 'archived'
});

export async function updateAgenda(
    agendaId,
    changes
) {
    const entries = Object.entries(changes)
        .filter(([key, value]) =>
            Object.hasOwn(editableFields, key) &&
            value !== undefined
        );

    if (!entries.length) {
        return getAgendaById(agendaId);
    }

    const assignments = entries.map(
        ([key], index) =>
            `${editableFields[key]} = $${index + 2}`
    );

    const values = entries.map(
        ([, value]) => value
    );

    return one(`
        UPDATE ${table}
        SET ${assignments.join(', ')}
        WHERE id = $1
        AND deleted = 0
        RETURNING *
    `, [agendaId, ...values]);
}

// ─────────────────────────────────────────
// Archive and restore
// ─────────────────────────────────────────

export async function archiveAgenda(agendaId) {
    return updateAgenda(agendaId, {
        archived: true
    });
}

export async function unarchiveAgenda(agendaId) {
    return updateAgenda(agendaId, {
        archived: false
    });
}

// ─────────────────────────────────────────
// Soft deletion
// ─────────────────────────────────────────

export async function deleteAgenda(agendaId) {
    return transaction(async client => {
        const result = await client.query(`
            UPDATE ${table}
            SET deleted = 1
            WHERE id = $1
            AND deleted = 0
            RETURNING *
        `, [agendaId]);

        if (!result.rows.length) {
            return null;
        }

        // Cancel pending reminders for this agenda.
        await client.query(`
            UPDATE ${schema}.reminders
            SET cancelled = TRUE
            WHERE sent = 0
            AND task IN (
                SELECT id
                FROM ${tasks}
                WHERE list_id = $1
            )
        `, [agendaId]);

        return result.rows[0];
    });
}

export async function restoreAgenda(agendaId) {
    return one(`
        UPDATE ${table}
        SET deleted = 0
        WHERE id = $1
        AND deleted = 1
        RETURNING *
    `, [agendaId]);
}
