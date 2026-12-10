
import { DateTime, IANAZone } from 'luxon';
import { config } from '../config.js';
import { ValidationError } from './errors.js';

// ─────────────────────────────────────────
// Text validation
// ─────────────────────────────────────────

export function validateText(
    value,
    {
        label = 'Text',
        min = 1,
        max = 200,
        optional = false
    } = {}
) {
    if (value == null && optional) {
        return null;
    }

    if (typeof value !== 'string') {
        throw new ValidationError(
            `${label} must be text.`
        );
    }

    const text = value.trim();

    if (!text && optional) {
        return null;
    }

    if (text.length < min) {
        throw new ValidationError(
            `${label} cannot be empty.`
        );
    }

    if (text.length > max) {
        throw new ValidationError(
            `${label} cannot exceed ${max} characters.`
        );
    }

    return text;
}

// ─────────────────────────────────────────
// Agenda validation
// ─────────────────────────────────────────

export function validateAgendaName(value) {
    return validateText(value, {
        label: 'Agenda name',
        max: config.limits.agendaName
    });
}

export function validateAgendaDescription(value) {
    return validateText(value, {
        label: 'Agenda description',
        max: config.limits.agendaDescription,
        optional: true
    });
}

// ─────────────────────────────────────────
// Task validation
// ─────────────────────────────────────────

export function validateTaskName(value) {
    return validateText(value, {
        label: 'Task name',
        max: config.limits.taskName
    });
}

export function validateTaskDescription(value) {
    return validateText(value, {
        label: 'Task description',
        max: config.limits.taskDescription,
        optional: true
    });
}

export function parseBulkTasks(value) {
    const text = validateText(value, {
        label: 'Tasks',
        max: 4000
    });

    const tasks = text
        .split(/\r?\n/)
        .map(line => line.trim())
        .map(line =>
            line.replace(
                /^(?:[-*•]\s+|\d+[.)]\s+)/,
                ''
            )
        )
        .filter(Boolean);

    if (!tasks.length) {
        throw new ValidationError(
            'Please enter at least one task.'
        );
    }

    if (tasks.length > config.limits.bulkTasks) {
        throw new ValidationError(
            `You can add up to ${config.limits.bulkTasks} tasks at once.`
        );
    }

    return tasks.map(validateTaskName);
}

// ─────────────────────────────────────────
// Colors and Discord IDs
// ─────────────────────────────────────────

export function validateHexColor(value) {
    if (typeof value !== 'string') {
        throw new ValidationError(
            'Please enter a valid hex color.'
        );
    }

    const color = value.trim().replace(/^#/, '');

    if (!/^[0-9a-fA-F]{6}$/.test(color)) {
        throw new ValidationError(
            'Please use a hex color such as #E8B5CA.'
        );
    }

    return `#${color.toUpperCase()}`;
}

export function validateDiscordId(value) {
    if (typeof value !== 'string' ||
        !/^\d{17,20}$/.test(value)) {
        throw new ValidationError(
            'An invalid Discord ID was provided.'
        );
    }

    return value;
}

// ─────────────────────────────────────────
// Dates and timezones
// ─────────────────────────────────────────

export function validateTimezone(value) {
    if (
        typeof value !== 'string' ||
        !IANAZone.isValidZone(value.trim())
    ) {
        throw new ValidationError(
            'Please enter a valid timezone, such as America/Chicago.'
        );
    }

    return value.trim();
}

export function parseDateTime(
    value,
    timezone = config.app.timezone,
    { futureOnly = false } = {}
) {
    const zone = validateTimezone(timezone);

    const text = validateText(value, {
        label: 'Date and time',
        max: 50
    });

    const date = DateTime.fromFormat(
        text,
        'yyyy-MM-dd HH:mm',
        { zone }
    );

    if (
        !date.isValid ||
        date.toFormat('yyyy-MM-dd HH:mm') !== text
    ) {
        throw new ValidationError(
            'Please use YYYY-MM-DD HH:mm, for example 2027-01-09 14:00.'
        );
    }

    if (date.getPossibleOffsets().length > 1) {
        throw new ValidationError(
            'This time is ambiguous due to daylight saving time. Please choose another time.'
        );
    }

    if (futureOnly && date.toMillis() <= Date.now()) {
        throw new ValidationError(
            'Please choose a date and time in the future.'
        );
    }

    return date.toUTC().toISO();
}

// ─────────────────────────────────────────
// Safe Discord display text
// ─────────────────────────────────────────

export function escapeMarkdown(value) {
    return String(value ?? '')
        .replace(/([\\`*_{}\[\]()#+\-.!|>~])/g, '\\$1')
        .replace(/@/g, '@\u200b');
}
