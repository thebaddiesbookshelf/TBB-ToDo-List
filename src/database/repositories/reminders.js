
import {
    schema,
    one,
    many,
    execute
} from '../connection.js';

const table = `${schema}.reminders`;
const tasks = `${schema}.tasks`;
const agendas = `${schema}.lists`;

// ─────────────────────────────────────────
// Create and retrieve reminders
// ─────────────────────────────────────────

export async function createReminder({
    taskId,
    userId,
    due
}) {
    return one(`
        INSERT INTO ${table} (
            task,
            "user",
            due
        )
        SELECT t.id, $2, $3
        FROM ${tasks} AS t
        JOIN ${agendas} AS l
            ON l.id = t.list_id
        WHERE t.id = $1
        AND t.deleted = 0
        AND t.status <> 4
        AND l.deleted = 0
        AND l.archived = FALSE
        RETURNING *
    `, [taskId, userId, due]);
}

export async function getReminderById(reminderId) {
    return one(`
        SELECT *
        FROM ${table}
        WHERE id = $1
    `, [reminderId]);
}

export async function getUserReminders(userId) {
    return many(`
        SELECT
            r.*,
            t.name AS task_name,
            l.name AS agenda_name,
            l.id AS agenda_id
        FROM ${table} AS r
        JOIN ${tasks} AS t
            ON t.id = r.task
        JOIN ${agendas} AS l
            ON l.id = t.list_id
        WHERE r."user" = $1
        AND r.sent = 0
        AND r.cancelled = FALSE
        AND t.deleted = 0
        AND t.status <> 4
        AND l.deleted = 0
        ORDER BY r.due ASC
    `, [userId]);
}

export async function getTaskReminders(taskId) {
    return many(`
        SELECT *
        FROM ${table}
        WHERE task = $1
        AND sent = 0
        AND cancelled = FALSE
        ORDER BY due ASC
    `, [taskId]);
}

// ─────────────────────────────────────────
// Claim reminders for delivery
// ─────────────────────────────────────────

export async function claimDueReminders(limit = 10) {
    return many(`
        WITH pending AS (
            SELECT r.id
            FROM ${table} AS r
            JOIN ${tasks} AS t
                ON t.id = r.task
            JOIN ${agendas} AS l
                ON l.id = t.list_id
            WHERE r.sent = 0
            AND r.cancelled = FALSE
            AND r.due <= $1
            AND r.retry_at <= $1
            AND (
                r.claimed_until IS NULL
                OR r.claimed_until <= NOW()
            )
            AND t.deleted = 0
            AND t.status <> 4
            AND l.deleted = 0
            AND l.archived = FALSE
            ORDER BY r.due ASC
            LIMIT $2
            FOR UPDATE OF r SKIP LOCKED
        ),
        claimed AS (
            UPDATE ${table} AS r
            SET claimed_until =
                date_trunc('milliseconds', NOW())
                + INTERVAL '5 minutes'
            FROM pending
            WHERE r.id = pending.id
            RETURNING r.*
        )
        SELECT
            c.*,
            t.name AS task_name,
            l.name AS agenda_name,
            l.id AS agenda_id
        FROM claimed AS c
        JOIN ${tasks} AS t
            ON t.id = c.task
        JOIN ${agendas} AS l
            ON l.id = t.list_id
    `, [Date.now(), limit]);
}

// ─────────────────────────────────────────
// Delivery results
// ─────────────────────────────────────────

export async function markReminderSent(
    reminderId,
    claimedUntil
) {
    return one(`
        UPDATE ${table}
        SET
            sent = 1,
            delivered_at = NOW(),
            claimed_until = NULL,
            last_error = NULL
        WHERE id = $1
        AND sent = 0
        AND cancelled = FALSE
        AND claimed_until = $2
        RETURNING *
    `, [reminderId, claimedUntil]);
}

export async function markReminderFailed(
    reminderId,
    claimedUntil,
    errorMessage
) {
    return one(`
        UPDATE ${table}
        SET
            attempts = attempts + 1,
            retry_at = $3::BIGINT + (
                LEAST(
                    3600000,
                    60000 * POWER(
                        2,
                        LEAST(attempts, 6)
                    )
                )
            )::BIGINT,
            claimed_until = NULL,
            last_error = $4,
            cancelled = (attempts + 1 >= 5)
        WHERE id = $1
        AND sent = 0
        AND cancelled = FALSE
        AND claimed_until = $2
        RETURNING *
    `, [
        reminderId,
        claimedUntil,
        Date.now(),
        String(errorMessage).slice(0, 500)
    ]);
}

// ─────────────────────────────────────────
// Cancel reminders
// ─────────────────────────────────────────

export async function cancelReminder(
    reminderId,
    userId
) {
    return one(`
        UPDATE ${table}
        SET
            cancelled = TRUE,
            claimed_until = NULL
        WHERE id = $1
        AND "user" = $2
        AND sent = 0
        AND cancelled = FALSE
        RETURNING *
    `, [reminderId, userId]);
}

export async function cancelTaskReminders(taskId) {
    return execute(`
        UPDATE ${table}
        SET
            cancelled = TRUE,
            claimed_until = NULL
        WHERE task = $1
        AND sent = 0
        AND cancelled = FALSE
    `, [taskId]);
}
