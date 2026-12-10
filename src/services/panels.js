import { MessageFlags } from 'discord.js';

import { config } from '../config.js';

import * as panels from
    '../database/repositories/panels.js';

import * as agendas from
    '../database/repositories/agendas.js';

import * as tasks from
    '../database/repositories/tasks.js';

import {
    createLogger
} from '../utils/logger.js';

const log = createLogger('PANEL SERVICE');

const refreshQueues = new Map();

let renderer = null;

// ─────────────────────────────────────────
// Renderer registration
// ─────────────────────────────────────────

export function setPanelRenderer(renderFunction) {
    if (typeof renderFunction !== 'function') {
        throw new TypeError(
            'A valid panel renderer is required.'
        );
    }

    renderer = renderFunction;
}

// ─────────────────────────────────────────
// Panel safety
// ─────────────────────────────────────────

export function canRefreshPanel(panel) {
    if (
        !config.discord.channelIds.includes(
            String(panel.channel)
        )
    ) {
        return false;
    }

    if (
        config.app.environment !== 'production' &&
        panel.ui_version < 2
    ) {
        return false;
    }

    return true;
}

// ─────────────────────────────────────────
// Build current agenda data
// ─────────────────────────────────────────

export async function getPanelData(
    agendaId,
    {
        page = 0,
        viewMode = 'active'
    } = {}
) {
    const agenda = await agendas.getAgendaById(
        agendaId,
        {
            includeDeleted: true
        }
    );

    if (!agenda) {
        return null;
    }

    const [stats, taskList] = await Promise.all([
        agendas.getAgendaStats(agendaId),

        tasks.getAgendaTasks(agendaId, {
            view: viewMode
        })
    ]);

    const pageSize = config.limits.tasksPerPage;

    const pageCount = Math.max(
        1,
        Math.ceil(taskList.length / pageSize)
    );

    const currentPage = Math.max(
        0,
        Math.min(
            Number.isInteger(page) ? page : 0,
            pageCount - 1
        )
    );

    const start = currentPage * pageSize;

    return {
        agenda,
        stats,
        tasks: taskList.slice(
            start,
            start + pageSize
        ),
        totalTasks: taskList.length,
        page: currentPage,
        pageCount,
        viewMode,
        pageSize
    };
}

// ─────────────────────────────────────────
// Refresh one Discord message
// ─────────────────────────────────────────

async function refreshSinglePanel(
    client,
    messageId
) {
    if (!renderer) {
        throw new Error(
            'The agenda panel renderer is not configured.'
        );
    }

    const panel = await panels.getPanel(
        messageId
    );

    if (!panel) {
        return {
            status: 'missing'
        };
    }

    if (!canRefreshPanel(panel)) {
        return {
            status: 'skipped'
        };
    }

    try {
        const data = await getPanelData(
            panel.list_id,
            {
                page: panel.page,
                viewMode: panel.view_mode
            }
        );

        if (!data) {
            return {
                status: 'missing-agenda'
            };
        }

        const channel = await client.channels.fetch(
            panel.channel
        );

        if (
            !channel ||
            channel.guildId !== config.discord.guildId ||
            !channel.isTextBased() ||
            !channel.messages
        ) {
            return {
                status: 'unavailable'
            };
        }

        const message = await channel.messages.fetch(
            panel.message
        );

        if (message.author.id !== client.user.id) {
            log.warn('Panel is not owned by this bot.', {
                messageId
            });

            return {
                status: 'skipped'
            };
        }

        const payload = await renderer(data);

        // Components V2 conversion must clear legacy message fields.
        await message.edit(message.flags.has(MessageFlags.IsComponentsV2) ? payload : {
            ...payload,
            content: null,
            embeds: []
        });

        if (data.page !== panel.page) {
            await panels.setPanelPage(
                messageId,
                data.page
            );
        }

        await panels.markPanelSynced(
            messageId,
            2
        );

        return {
            status: 'updated'
        };

    } catch (error) {
        // Discord Unknown Message.
        if (Number(error.code) === 10008) {
            await panels.removePanel(messageId);

            log.info('Removed missing panel registration.', {
                messageId
            });

            return {
                status: 'removed'
            };
        }

        log.error('Panel refresh failed.', {
            messageId,
            code: error.code,
            message: error.message
        });

        return {
            status: 'failed'
        };
    }
}

// ─────────────────────────────────────────
// Serialize message refreshes
// ─────────────────────────────────────────

export function refreshPanel(
    client,
    messageId
) {
    const key = String(messageId);

    const previous = refreshQueues.get(key)
        ?? Promise.resolve();

    const next = previous
        .catch(() => {})
        .then(() =>
            refreshSinglePanel(client, key)
        );

    refreshQueues.set(key, next);

    const cleanup = () => {
        if (refreshQueues.get(key) === next) {
            refreshQueues.delete(key);
        }
    };

    next.then(cleanup, cleanup);

    return next;
}

// ─────────────────────────────────────────
// Refresh every panel for an agenda
// ─────────────────────────────────────────

export async function refreshAgendaPanels(
    client,
    agendaId
) {
    const registered = await panels.getAgendaPanels(
        agendaId
    );

    const results = [];

    for (const panel of registered) {
        results.push(
            await refreshPanel(
                client,
                panel.message
            )
        );
    }

    return results;
}

// ─────────────────────────────────────────
// Refresh all registered panels
// ─────────────────────────────────────────

export async function refreshAllPanels(client) {
    const registered = await panels.getAllPanels();

    const results = [];

    for (const panel of registered) {
        if (!canRefreshPanel(panel)) {
            continue;
        }

        results.push(
            await refreshPanel(
                client,
                panel.message
            )
        );
    }

    return results;
}

// ─────────────────────────────────────────
// Publish a new agenda panel
// ─────────────────────────────────────────

export async function publishAgendaPanel(
    channel,
    agendaId
) {
    if (!renderer) {
        throw new Error(
            'The agenda panel renderer is not configured.'
        );
    }

    if (
        channel.guildId !== config.discord.guildId ||
        !config.discord.channelIds.includes(
            String(channel.id)
        )
    ) {
        throw new Error(
            'Cannot publish in this channel.'
        );
    }

    const data = await getPanelData(agendaId);

    if (!data || data.agenda.deleted === 1) {
        throw new Error(
            'This agenda is no longer available.'
        );
    }

    const payload = await renderer(data);

    const message = await channel.send(payload);

    try {
        await panels.registerPanel({
            messageId: message.id,
            channelId: channel.id,
            agendaId,
            page: data.page,
            viewMode: data.viewMode,
            uiVersion: 2
        });

    } catch (error) {
        // Avoid leaving an unregistered public panel.
        await message.delete().catch(cleanupError => {
            log.error('Panel cleanup failed.', {
                messageId: message.id,
                message: cleanupError.message
            });
        });

        throw error;
    }

    return message;
}

// ─────────────────────────────────────────
// Pagination
// ─────────────────────────────────────────

export async function changePanelPage(
    client,
    messageId,
    page
) {
    const panel = await panels.getPanel(messageId);

    if (!panel || !canRefreshPanel(panel)) {
        return {
            status: 'unavailable'
        };
    }

    const data = await getPanelData(
        panel.list_id,
        {
            page,
            viewMode: panel.view_mode
        }
    );

    if (!data) {
        return {
            status: 'missing-agenda'
        };
    }

    await panels.setPanelPage(
        messageId,
        data.page
    );

    return refreshPanel(
        client,
        messageId
    );
}

// ─────────────────────────────────────────
// Switch task view
// ─────────────────────────────────────────

export async function changePanelView(
    client,
    messageId,
    viewMode
) {
    if (
        !['active', 'completed', 'all'].includes(
            viewMode
        )
    ) {
        throw new Error(
            'Invalid panel view.'
        );
    }

    const panel = await panels.getPanel(messageId);

    if (!panel || !canRefreshPanel(panel)) {
        return {
            status: 'unavailable'
        };
    }

    await panels.setPanelView(
        messageId,
        viewMode
    );

    return refreshPanel(
        client,
        messageId
    );
}
