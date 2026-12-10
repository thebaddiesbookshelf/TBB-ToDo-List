
import {
    schema,
    one,
    many,
    execute
} from '../connection.js';

const table = `${schema}.panels`;

// ─────────────────────────────────────────
// Register agenda messages
// ─────────────────────────────────────────

export async function registerPanel({
    messageId,
    channelId,
    agendaId,
    page = 0,
    viewMode = 'active',
    uiVersion = 2
}) {
    return one(`
        INSERT INTO ${table} (
            message,
            channel,
            list_id,
            page,
            view_mode,
            ui_version,
            last_synced_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, NOW())
        ON CONFLICT (message)
        DO UPDATE SET
            channel = EXCLUDED.channel,
            list_id = EXCLUDED.list_id,
            page = EXCLUDED.page,
            view_mode = EXCLUDED.view_mode,
            ui_version = EXCLUDED.ui_version,
            last_synced_at = NOW()
        RETURNING *
    `, [
        messageId,
        channelId,
        agendaId,
        page,
        viewMode,
        uiVersion
    ]);
}

// ─────────────────────────────────────────
// Retrieve panels
// ─────────────────────────────────────────

export async function getPanel(messageId) {
    return one(`
        SELECT *
        FROM ${table}
        WHERE message = $1
    `, [messageId]);
}

export async function getAgendaPanels(agendaId) {
    return many(`
        SELECT *
        FROM ${table}
        WHERE list_id = $1
        ORDER BY created_at ASC
    `, [agendaId]);
}

export async function getAllPanels() {
    return many(`
        SELECT *
        FROM ${table}
        ORDER BY created_at ASC
    `);
}

export async function getLegacyPanels() {
    return many(`
        SELECT *
        FROM ${table}
        WHERE ui_version < 2
        ORDER BY created_at ASC
    `);
}

// ─────────────────────────────────────────
// Update panel state
// ─────────────────────────────────────────

export async function setPanelPage(
    messageId,
    page
) {
    return one(`
        UPDATE ${table}
        SET page = $2
        WHERE message = $1
        RETURNING *
    `, [messageId, page]);
}

export async function setPanelView(
    messageId,
    viewMode
) {
    return one(`
        UPDATE ${table}
        SET
            view_mode = $2,
            page = 0
        WHERE message = $1
        RETURNING *
    `, [messageId, viewMode]);
}

export async function markPanelSynced(
    messageId,
    uiVersion = 2
) {
    return one(`
        UPDATE ${table}
        SET
            last_synced_at = NOW(),
            ui_version = $2
        WHERE message = $1
        RETURNING *
    `, [messageId, uiVersion]);
}

// ─────────────────────────────────────────
// Remove panel registrations
// ─────────────────────────────────────────

export async function removePanel(messageId) {
    return execute(`
        DELETE FROM ${table}
        WHERE message = $1
    `, [messageId]);
}

export async function removeAgendaPanels(agendaId) {
    return execute(`
        DELETE FROM ${table}
        WHERE list_id = $1
    `, [agendaId]);
}
