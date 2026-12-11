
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
    }).trim();

    const now = DateTime.now().setZone(zone);

    let normalized = text
        .replace(/\s+/g, ' ')
        .replace(/\s*(am|pm)$/i, (_, period) =>
            ` ${period.toUpperCase()}`
        );

    const relative = normalized.match(
        /^(today|tomorrow)\s+(.+)$/i
    );

    if (relative) {
        const day = relative[1].toLowerCase() === 'tomorrow'
            ? now.plus({ days: 1 })
            : now;

        normalized =
            `${day.toFormat('yyyy-MM-dd')} ${relative[2]}`;
    }

    const shortDate = normalized.match(
        /^(\d{1,2})\/(\d{1,2})\s+(.+)$/
    );

    if (shortDate) {
        normalized =
            `${shortDate[1]}/${shortDate[2]}/${now.year} ${shortDate[3]}`;
    }

    const formats = [
        'yyyy-MM-dd HH:mm',
        'yyyy-MM-dd H:mm',
        'yyyy-MM-dd h:mm a',
        'yyyy-MM-dd h a',
        'M/d/yyyy H:mm',
        'M/d/yyyy h:mm a',
        'M/d/yyyy h a'
    ];

    let date = null;

    for (const format of formats) {
        const candidate = DateTime.fromFormat(
            normalized,
            format,
            {
                zone,
                locale: 'en-US'
            }
        );

        if (candidate.isValid) {
            const requestedTime = DateTime.fromFormat(
                normalized,
                format,
                {
                    zone: 'UTC',
                    locale: 'en-US'
                }
            );

            if (
                candidate.toFormat('yyyy-MM-dd HH:mm') !==
                requestedTime.toFormat('yyyy-MM-dd HH:mm')
            ) {
                continue;
            }

            date = candidate;
            break;
        }
    }

    if (!date) {
        throw new ValidationError(
            'Please enter a date and time, such as tomorrow 9am, 01/09/2027 2pm, or 2027-01-09 14:00.'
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
