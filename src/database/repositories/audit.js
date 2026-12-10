
import {
    schema,
    one,
    many
} from '../connection.js';

const table = `${schema}.audit`;

export async function logActivity({
    userId,
    action,
    detail = null,
    agendaId = null,
    metadata = {}
}) {
    return one(`
        INSERT INTO ${table} (
            "user",
            action,
            detail,
            at,
            list_id,
            metadata
        )
        VALUES ($1, $2, $3, $4, $5, $6::JSONB)
        RETURNING *
    `, [
        userId,
        action,
        detail,
        Date.now(),
        agendaId,
        JSON.stringify(metadata)
    ]);
}

export async function getRecentActivity({
    limit = 20,
    offset = 0
} = {}) {
    return many(`
        SELECT *
        FROM ${table}
        ORDER BY at DESC NULLS LAST, id DESC
        LIMIT $1
        OFFSET $2
    `, [limit, offset]);
}

export async function getAgendaActivity(
    agendaId,
    {
        limit = 20,
        offset = 0
    } = {}
) {
    return many(`
        SELECT *
        FROM ${table}
        WHERE list_id = $1
        ORDER BY at DESC NULLS LAST, id DESC
        LIMIT $2
        OFFSET $3
    `, [agendaId, limit, offset]);
}

export async function getUserActivity(
    userId,
    {
        limit = 20,
        offset = 0
    } = {}
) {
    return many(`
        SELECT *
        FROM ${table}
        WHERE "user" = $1
        ORDER BY at DESC NULLS LAST, id DESC
        LIMIT $2
        OFFSET $3
    `, [userId, limit, offset]);
}
