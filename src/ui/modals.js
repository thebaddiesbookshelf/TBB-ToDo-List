import {
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    LabelBuilder,
    StringSelectMenuBuilder,
    UserSelectMenuBuilder
} from 'discord.js';

import { DateTime } from 'luxon';

// ─────────────────────────────────────────
// Reusable modal builders
// ─────────────────────────────────────────

function field({
    id,
    label,
    placeholder,
    value,
    required = true,
    maxLength = 100,
    paragraph = false
}) {
    const input = new TextInputBuilder()
        .setCustomId(id)
        .setStyle(
            paragraph
                ? TextInputStyle.Paragraph
                : TextInputStyle.Short
        )
        .setRequired(required)
        .setMaxLength(maxLength);

    if (placeholder) {
        input.setPlaceholder(placeholder);
    }

    if (
        value !== undefined &&
        value !== null &&
        String(value).length
    ) {
        input.setValue(
            String(value).slice(0, maxLength)
        );
    }

    return new LabelBuilder()
        .setLabel(label)
        .setTextInputComponent(input);
}

function priorityField(value = 'normal') {
    const priorities = [
        { label: 'Low', value: 'low', emoji: '🟢' },
        { label: 'Normal', value: 'normal', emoji: '⚪' },
        { label: 'High', value: 'high', emoji: '🟠' },
        { label: 'Urgent', value: 'urgent', emoji: '🔴' }
    ];

    const menu = new StringSelectMenuBuilder()
        .setCustomId('priority')
        .setPlaceholder('Choose a priority...')
        .setRequired(true)
        .setMinValues(1)
        .setMaxValues(1)
        .addOptions(
            priorities.map(priority => ({
                ...priority,
                default: priority.value === value
            }))
        );

    return new LabelBuilder()
        .setLabel('Priority')
        .setStringSelectMenuComponent(menu);
}

function assignmentField(userId = null) {
    const menu = new UserSelectMenuBuilder()
        .setCustomId('assigned')
        .setPlaceholder('Search for a member...')
        .setRequired(false)
        .setMinValues(0)
        .setMaxValues(1);

    if (userId) {
        menu.setDefaultUsers(String(userId));
    }

    return new LabelBuilder()
        .setLabel('Assigned member (optional)')
        .setUserSelectMenuComponent(menu);
}

function modal(id, title, fields) {
    return new ModalBuilder()
        .setCustomId(id)
        .setTitle(title)
        .addLabelComponents(fields);
}

function formatDueDate(dueAt, timezone) {
    if (!dueAt) {
        return '';
    }

    const date = DateTime
        .fromJSDate(new Date(dueAt))
        .setZone(timezone);

    return date.isValid
        ? date.toFormat('yyyy-MM-dd HH:mm')
        : '';
}

// ─────────────────────────────────────────
// Create agenda
// ─────────────────────────────────────────

export function createAgendaModal() {
    return modal(
        'modal:agenda:create',
        'Create an Agenda',
        [
            field({
                id: 'name',
                label: 'Agenda name',
                placeholder: 'January Planning',
                maxLength: 100
            }),

            field({
                id: 'description',
                label: 'Description (optional)',
                placeholder: 'What is this agenda for?',
                required: false,
                paragraph: true,
                maxLength: 300
            }),

            field({
                id: 'color',
                label: 'Accent color (optional)',
                placeholder: '#E8B5CA',
                required: false,
                maxLength: 7
            })
        ]
    );
}

// ─────────────────────────────────────────
// Edit agenda
// ─────────────────────────────────────────

export function editAgendaModal(agenda) {
    return modal(
        `modal:agenda:edit:${agenda.id}`,
        'Edit Agenda Details',
        [
            field({
                id: 'name',
                label: 'Agenda name',
                value: agenda.name,
                maxLength: 100
            }),

            field({
                id: 'description',
                label: 'Description (optional)',
                value: agenda.description,
                required: false,
                paragraph: true,
                maxLength: 300
            })
        ]
    );
}

// ─────────────────────────────────────────
// Change agenda color
// ─────────────────────────────────────────

export function agendaColorModal(agenda) {
    const hex = agenda.color == null
        ? ''
        : '#' + agenda.color
            .toString(16)
            .padStart(6, '0')
            .toUpperCase();

    return modal(
        `modal:agenda:color:${agenda.id}`,
        'Change Accent Color',
        [
            field({
                id: 'color',
                label: 'Hex color',
                placeholder: '#E8B5CA',
                value: hex,
                maxLength: 7
            })
        ]
    );
}

// ─────────────────────────────────────────
// Add individual task
// ─────────────────────────────────────────

export function addTaskModal(agendaId) {
    return modal(
        `modal:task:add:${agendaId}`,
        'Add a Task',
        [
            field({
                id: 'name',
                label: 'Task name',
                placeholder: 'What needs to be done?',
                maxLength: 200
            }),

            field({
                id: 'description',
                label: 'Description (optional)',
                placeholder: 'Any additional details...',
                required: false,
                paragraph: true,
                maxLength: 1000
            }),

            field({
                id: 'due',
                label: 'Due date (optional)',
                placeholder: 'e.g. tomorrow 9am or 01/09/2027 2pm',
                required: false,
                maxLength: 50
            }),

            priorityField(),

            assignmentField()
        ]
    );
}

// ─────────────────────────────────────────
// Bulk tasks
// ─────────────────────────────────────────

export function bulkTasksModal(agendaId) {
    return modal(
        `modal:task:bulk:${agendaId}`,
        'Add Multiple Tasks',
        [
            field({
                id: 'tasks',
                label: 'One task per line (up to 25)',
                placeholder: [
                    'Finish event graphics',
                    'Update reading challenges',
                    'Post announcements'
                ].join('\n'),
                paragraph: true,
                maxLength: 4000
            })
        ]
    );
}

// ─────────────────────────────────────────
// Edit task
// ─────────────────────────────────────────

export function editTaskModal(
    agendaId,
    task,
    timezone = 'America/Chicago'
) {
    return modal(
        `modal:task:edit:${agendaId}:${task.id}`,
        'Edit Task',
        [
            field({
                id: 'name',
                label: 'Task name',
                value: task.name,
                maxLength: 200
            }),

            field({
                id: 'description',
                label: 'Description (optional)',
                value: task.description,
                required: false,
                paragraph: true,
                maxLength: 1000
            }),

            field({
                id: 'due',
                label: 'Due date (optional)',
                placeholder: 'e.g. tomorrow 9am or 01/09/2027 2pm',
                value: formatDueDate(
                    task.due_at,
                    timezone
                ),
                required: false,
                maxLength: 50
            }),

            priorityField(task.priority ?? 'normal'),

            assignmentField(task.assigned_to)
        ]
    );
}

// ─────────────────────────────────────────
// Schedule reminder
// ─────────────────────────────────────────

export function scheduleReminderModal(
    agendaId,
    taskId,
    timezone
) {
    return modal(
        `modal:task:reminder:${agendaId}:${taskId}`,
        'Schedule a Reminder',
        [
            field({
                id: 'datetime',
                label: 'Reminder date and time',
                placeholder: 'e.g. tomorrow 9am or 01/09/2027 2pm',
                maxLength: 50
            }),

            field({
                id: 'timezone',
                label: 'Your current timezone',
                value: timezone,
                maxLength: 100
            })
        ]
    );
}

// ─────────────────────────────────────────
// Change personal timezone
// ─────────────────────────────────────────

export function timezoneModal(timezone) {
    return modal(
        'modal:reminders:timezone',
        'Change Your Timezone',
        [
            field({
                id: 'timezone',
                label: 'Timezone',
                placeholder: 'America/Chicago',
                value: timezone,
                maxLength: 100
            })
        ]
    );
}