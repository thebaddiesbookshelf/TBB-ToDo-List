
import {
    schema,
    one,
    many,
    execute
} from '../connection.js';

const table = `${schema}.access`;

export async function grantAccess(userId, expiresAt) {
    return one(`
        INSERT INTO ${table} ("user", expires)
        VALUES ($1, $2)
        ON CONFLICT ("user")
        DO UPDATE SET expires = EXCLUDED.expires
        RETURNING *
    `, [userId, expiresAt]);
}

export async function getAccess(userId) {
    return one(`
        SELECT *
        FROM ${table}
        WHERE "user" = $1
    `, [userId]);
}

export async function hasAccess(userId) {
    const result = await one(`
        SELECT EXISTS (
            SELECT 1
            FROM ${table}
            WHERE "user" = $1
            AND expires > $2
        ) AS allowed
    `, [userId, Date.now()]);

    return result.allowed;
}

export async function revokeAccess(userId) {
    return execute(`
        DELETE FROM ${table}
        WHERE "user" = $1
    `, [userId]);
}

export async function getActiveAccess() {
    return many(`
        SELECT *
        FROM ${table}
        WHERE expires > $1
        ORDER BY expires ASC
    `, [Date.now()]);
}

export async function clearExpiredAccess() {
    return execute(`
        DELETE FROM ${table}
        WHERE expires <= $1
    `, [Date.now()]);
}
