import {
    STATUS,
    STATUSES,
    THEME,
    getStatus,
    createProgressBar
} from './theme.js';

import {
    container,
    textDisplay,
    separator,
    button,
    buttonRow,
    selectMenu,
    textEmoji,
    truncate,
    v2Message
} from './components.js';

import {
    escapeMarkdown
} from '../utils/validation.js';

const STATUS_EMOJIS = Object.freeze({
    [STATUS.AGENDA]: 'agenda',
    [STATUS.NEXT]: 'next',
    [STATUS.BUSY]: 'busy',
    [STATUS.PAUSED]: 'pause',
    [STATUS.DONE]: 'done'
});

// ─────────────────────────────────────────
// Format individual tasks
// ─────────────────────────────────────────

function formatTask(task, index) {
    const number = String(index)
        .padStart(2, '0');

    const emoji = textEmoji(
        STATUS_EMOJIS[task.status]
    );

    const name = escapeMarkdown(
        truncate(task.name, 180)
    );

    const prefix = `${number}\\. ${emoji}`;

    if (task.status === STATUS.DONE) {
        return `${prefix} ~~${name}~~`;
    }

    const details = [];

    if (
        task.priority === 'high' ||
        task.priority === 'urgent'
    ) {
        details.push(
            textEmoji('priority')
        );
    }

    if (task.assigned_to) {
        details.push(
            `<@${task.assigned_to}>`
        );
    }

    if (task.due_at) {
        const timestamp = Math.floor(
            new Date(task.due_at).getTime() / 1000
        );

        if (Number.isFinite(timestamp)) {
            details.push(
                `<t:${timestamp}:R>`
            );
        }
    }

    const suffix = details.length
        ? ` · ${details.join(' · ')}`
        : '';

    return `${prefix} ${name}${suffix}`;
}

// ─────────────────────────────────────────
// Compact agenda header
// ─────────────────────────────────────────

function buildHeader(agenda) {
    const title = escapeMarkdown(
        truncate(agenda.name, 100)
    );

    const lines = [
        '-# ୨ৎ THE AGENDA EDIT',
        `## ${title}`
    ];

    if (agenda.description) {
        const description = escapeMarkdown(
            truncate(agenda.description, 300)
        );

        lines.push(
            `*${description}*`
        );
    }

    return lines.join('\n');
}

// ─────────────────────────────────────────
// Task groups
// ─────────────────────────────────────────

function addTaskGroups(card, data) {
    const { tasks, viewMode } = data;

    if (!tasks.length) {
        const message = viewMode === 'completed'
            ? 'No completed tasks yet.'
            : 'Nothing on the agenda yet!';

        card.addTextDisplayComponents(
            textDisplay(`*${message}*`)
        );

        return;
    }

    const pageSize = data.pageSize ?? 8;

    let taskNumber =
        (data.page ?? 0) * pageSize + 1;

    for (const status of STATUSES) {
        const group = tasks.filter(
            task => task.status === status.id
        );

        if (!group.length) {
            continue;
        }

        const content = [
            `**${status.label}**`,

            ...group.map(task =>
                formatTask(task, taskNumber++)
            )
        ].join('\n');

        card.addTextDisplayComponents(
            textDisplay(content)
        );
    }
}

// ─────────────────────────────────────────
// Agenda progress
// ─────────────────────────────────────────

function buildProgress(stats) {
    const bar = createProgressBar(
        stats.completed,
        stats.total
    );

    return [
        `**Agenda Progress · ${stats.progress}%**`,
        `${bar}  ${stats.completed} of ${stats.total} completed`
    ].join('\n');
}

// ─────────────────────────────────────────
// Task selection
// ─────────────────────────────────────────

function buildTaskSelect(data) {
    if (!data.tasks.length) {
        return null;
    }

    const pageSize = data.pageSize ?? 8;
    let taskNumber = (data.page ?? 0) * pageSize + 1;

    const orderedTasks = STATUSES.flatMap(status =>
        data.tasks.filter(task => task.status === status.id)
    );

    return selectMenu({
        id: `agenda:select:${data.agenda.id}`,

        placeholder: 'Select a task to manage...',

        options: orderedTasks.map(task => {
            const number = String(taskNumber++)
                .padStart(2, '0');

            return {
                label: truncate(`${number}. ${task.name}`, 100),
                value: String(task.id),

                description: getStatus(task.status).label,

                emoji: STATUS_EMOJIS[task.status]
            };
        })
    });
}

// ─────────────────────────────────────────
// Main agenda controls
// ─────────────────────────────────────────

function buildControls(data) {
    const id = data.agenda.id;

    const completedView =
        data.viewMode === 'completed';

    return buttonRow(
        button({
            id: `agenda:add:${id}`,
            label: 'Add Task',
            emoji: 'add'
        }),

        button({
            id: `agenda:bulk:${id}`,
            label: 'Add Multiple',
            emoji: 'add'
        }),

        button({
            id: `agenda:view:${id}:${
                completedView
                    ? 'active'
                    : 'completed'
            }`,

            label: completedView
                ? 'Active Tasks'
                : 'Completed',

            emoji: completedView
                ? 'back'
                : 'complete'
        }),

        button({
            id: `agenda:settings:${id}`,
            emoji: 'settings'
        })
    );
}

// ─────────────────────────────────────────
// Pagination
// ─────────────────────────────────────────

function buildPagination(data) {
    const id = data.agenda.id;

    return buttonRow(
        button({
            id: `agenda:page:${id}:previous`,
            emoji: 'previousPage',
            disabled: data.page === 0
        }),

        button({
            id: `agenda:page:${id}:indicator`,
            label: `${data.page + 1} / ${data.pageCount}`,
            disabled: true
        }),

        button({
            id: `agenda:page:${id}:next`,
            emoji: 'nextPage',

            disabled:
                data.page >= data.pageCount - 1
        })
    );
}

// ─────────────────────────────────────────
// Deleted or archived agendas
// ─────────────────────────────────────────

function renderUnavailableAgenda(agenda) {
    const card = container(
        agenda.color ?? THEME.colors.default
    );

    const message = agenda.deleted === 1
        ? 'This agenda has been deleted.'
        : 'This agenda has been archived.';

    card.addTextDisplayComponents(
        textDisplay([
            '-# ୨ৎ THE AGENDA EDIT',
            `## ${escapeMarkdown(agenda.name)}`,
            `*${message}*`
        ].join('\n'))
    );

    return v2Message(card);
}

// ─────────────────────────────────────────
// Main renderer
// ─────────────────────────────────────────

export function renderAgenda(data) {
    const { agenda, stats } = data;

    if (
        agenda.deleted === 1 ||
        agenda.archived
    ) {
        return renderUnavailableAgenda(agenda);
    }

    const card = container(
        agenda.color ?? THEME.colors.default
    );

    // Compact header

    card.addTextDisplayComponents(
        textDisplay(
            buildHeader(agenda)
        )
    );

    card.addSeparatorComponents(
        separator()
    );

    // Numbered task groups

    addTaskGroups(card, data);

    card.addSeparatorComponents(
        separator()
    );

    // Progress and completion count

    card.addTextDisplayComponents(
        textDisplay(
            buildProgress(stats)
        )
    );

    card.addSeparatorComponents(
        separator()
    );

    // Task selection

    const taskSelect = buildTaskSelect(data);

    if (taskSelect) {
        card.addActionRowComponents(
            taskSelect
        );
    }

    // Main controls

    card.addActionRowComponents(
        buildControls(data)
    );

    // Pagination

    if (data.pageCount > 1) {
        card.addActionRowComponents(
            buildPagination(data)
        );
    }

    // Footer

    card.addTextDisplayComponents(
        textDisplay(
            `-# Page ${data.page + 1} of ${data.pageCount} · ${THEME.footer}`
        )
    );

    return v2Message(card);
}