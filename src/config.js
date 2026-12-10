
import 'dotenv/config';
import { IANAZone } from 'luxon';

// ─────────────────────────────────────────
// Environment helpers
// ─────────────────────────────────────────

function readString(key, fallback = '') {
    return process.env[key]?.trim() || fallback;
}

function readRequired(key) {
    const value = readString(key);

    if (!value) {
        throw new Error(`Missing environment variable: ${key}`);
    }

    return value;
}

function readList(key) {
    return [...new Set(
        readString(key)
            .split(',')
            .map(value => value.trim())
            .filter(Boolean)
    )];
}

function readInteger(key, fallback, min, max) {
    const raw = readString(key, String(fallback));
    const value = Number(raw);

    if (!Number.isInteger(value) || value < min || value > max) {
        throw new Error(
            `${key} must be an integer between ${min} and ${max}.`
        );
    }

    return value;
}

function validateId(value, key) {
    if (!/^\d{17,20}$/.test(value)) {
        throw new Error(`${key} contains an invalid Discord ID.`);
    }

    return value;
}

function readColor(key, fallback) {
    const value = readString(key, fallback);

    if (!/^#[0-9a-fA-F]{6}$/.test(value)) {
        throw new Error(`${key} must be a valid hex color.`);
    }

    return Number.parseInt(value.slice(1), 16);
}

function readChoice(key, fallback, choices) {
    const value = readString(key, fallback);

    if (!choices.includes(value)) {
        throw new Error(
            `${key} must be one of: ${choices.join(', ')}`
        );
    }

    return value;
}

// ─────────────────────────────────────────
// Configuration validation
// ─────────────────────────────────────────

const timezone = readString(
    'DEFAULT_TIMEZONE',
    'America/Chicago'
);

if (!IANAZone.isValidZone(timezone)) {
    throw new Error('DEFAULT_TIMEZONE is not a valid IANA timezone.');
}

const schema = readString(
    'DATABASE_SCHEMA',
    'baddie_agenda'
);

if (!/^[a-z_][a-z0-9_]{0,62}$/.test(schema)) {
    throw new Error('DATABASE_SCHEMA is invalid.');
}

// ─────────────────────────────────────────
// Application configuration
// ─────────────────────────────────────────

export const config = Object.freeze({

    discord: Object.freeze({
        token: readRequired('DISCORD_TOKEN'),

        clientId: validateId(
            readRequired('CLIENT_ID'),
            'CLIENT_ID'
        ),

        guildId: validateId(
            readRequired('GUILD_ID'),
            'GUILD_ID'
        ),

        ownerId: validateId(
            readRequired('OWNER_ID'),
            'OWNER_ID'
        ),

        adminRoleIds: Object.freeze(
            readList('ADMIN_ROLE_IDS').map(
                id => validateId(id, 'ADMIN_ROLE_IDS')
            )
        ),

        channelIds: Object.freeze(
            readList('CHANNEL_IDS').map(
                id => validateId(id, 'CHANNEL_IDS')
            )
        )
    }),

    database: Object.freeze({
        url: readString('DATABASE_URL'),
        schema
    }),

    app: Object.freeze({
        name: readString('BOT_NAME', 'Baddie Agenda'),

        environment: readChoice(
            'NODE_ENV',
            'development',
            ['development', 'production', 'test']
        ),

        logLevel: readChoice(
            'LOG_LEVEL',
            'debug',
            ['debug', 'info', 'warn', 'error']
        ),

        timezone
    }),

    theme: Object.freeze({
        accentColor: readColor(
            'DEFAULT_ACCENT_COLOR',
            '#E8B5CA'
        ),

        footer: 'Baddie Agenda ♡ · Your plans, your pace.'
    }),

    emojis: Object.freeze({

        agenda: readString('EMOJI_AGENDA', '♡'),
        next: readString('EMOJI_NEXT', '✦'),
        busy: readString('EMOJI_BUSY', '✧'),
        pause: readString('EMOJI_PAUSE', '⏸️'),
        done: readString('EMOJI_DONE', '✓'),
        progressFilled:
            process.env.EMOJI_PROGRESS_FILLED || '',

        progressEmpty:
            process.env.EMOJI_PROGRESS_EMPTY || '',

        add: readString('EMOJI_ADD', '➕'),
        edit: readString('EMOJI_EDIT', '✏️'),
        delete: readString('EMOJI_DELETE', '🗑️'),
        settings: readString('EMOJI_SETTINGS', '⚙️'),
        reminder: readString('EMOJI_REMINDER', '🔔'),
        back: readString('EMOJI_BACK', '↩️'),
        nextPage: readString('EMOJI_NEXT_PAGE', '➡️'),
        previousPage: readString('EMOJI_PREVIOUS_PAGE', '⬅️'),
        complete: readString('EMOJI_COMPLETE', '✔️'),
        priority: readString('EMOJI_PRIORITY', '⭐')
    }),

    reminders: Object.freeze({
        checkInterval: readInteger(
            'REMINDER_CHECK_INTERVAL',
            30000,
            5000,
            300000
        )
    }),

    limits: Object.freeze({
        agendaName: 100,
        agendaDescription: 300,
        taskName: 200,
        taskDescription: 1000,
        bulkTasks: 25,
        tasksPerPage: 8,
        selectOptions: 25
    })
});
