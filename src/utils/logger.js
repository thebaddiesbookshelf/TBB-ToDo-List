
import { config } from '../config.js';

const LEVELS = {
    debug: 0,
    info: 1,
    warn: 2,
    error: 3
};

const COLORS = {
    debug: '\x1b[90m',
    info: '\x1b[36m',
    warn: '\x1b[33m',
    error: '\x1b[31m',
    reset: '\x1b[0m'
};

const sensitiveKey =
    /token|password|secret|authorization|database.?url|api.?key|connection.?string/i;

function redactString(value) {
    let result = value;

    for (const secret of [
        config.discord.token,
        config.database.url
    ]) {
        if (secret) {
            result = result.split(secret).join('[REDACTED]');
        }
    }

    return result.replace(
        /postgres(?:ql)?:\/\/[^\s]+/gi,
        '[REDACTED DATABASE URL]'
    );
}

function sanitize(value, seen = new WeakSet()) {
    if (typeof value === 'string') {
        return redactString(value);
    }

    if (typeof value === 'bigint') {
        return value.toString();
    }

    if (value === null || typeof value !== 'object') {
        return value;
    }

    if (seen.has(value)) {
        return '[Circular]';
    }

    seen.add(value);

    if (value instanceof Error) {
        return {
            name: value.name,
            message: redactString(value.message),
            stack: redactString(value.stack || '')
        };
    }

    if (Array.isArray(value)) {
        return value.map(item => sanitize(item, seen));
    }

    return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [
            key,
            sensitiveKey.test(key)
                ? '[REDACTED]'
                : sanitize(item, seen)
        ])
    );
}

function write(level, scope, message, metadata) {
    const minimumLevel = LEVELS[config.app.logLevel];

    if (LEVELS[level] < minimumLevel) {
        return;
    }

    const timestamp = new Date().toISOString();

    const prefix =
        `[${timestamp}] [${level.toUpperCase()}] [${scope}]`;

    const coloredPrefix = process.stdout.isTTY
        ? `${COLORS[level]}${prefix}${COLORS.reset}`
        : prefix;

    const output = `${coloredPrefix} ${redactString(String(message))}`;

    const method = level === 'error'
        ? console.error
        : level === 'warn'
            ? console.warn
            : console.log;

    if (metadata !== undefined) {
        method(output, sanitize(metadata));
    } else {
        method(output);
    }
}

export function createLogger(scope = 'APP') {
    return Object.freeze({
        debug: (message, metadata) =>
            write('debug', scope, message, metadata),

        info: (message, metadata) =>
            write('info', scope, message, metadata),

        warn: (message, metadata) =>
            write('warn', scope, message, metadata),

        error: (message, metadata) =>
            write('error', scope, message, metadata)
    });
}

export const logger = createLogger('APP');
