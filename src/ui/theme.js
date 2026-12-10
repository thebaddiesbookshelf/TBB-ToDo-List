
import { config } from '../config.js';

export const STATUS = Object.freeze({
    AGENDA: 0,
    NEXT: 1,
    BUSY: 2,
    PAUSED: 3,
    DONE: 4
});

export const STATUSES = Object.freeze([
    Object.freeze({
        id: STATUS.AGENDA,
        key: 'agenda',
        label: 'On the Agenda',
        emoji: config.emojis.agenda,
        description: 'Waiting to be started.'
    }),

    Object.freeze({
        id: STATUS.NEXT,
        key: 'next',
        label: 'Up Next',
        emoji: config.emojis.next,
        description: 'Ready to work on next.'
    }),

    Object.freeze({
        id: STATUS.BUSY,
        key: 'busy',
        label: 'Booked & Busy',
        emoji: config.emojis.busy,
        description: 'Currently in progress.'
    }),

    Object.freeze({
        id: STATUS.PAUSED,
        key: 'paused',
        label: 'On Pause',
        emoji: config.emojis.pause,
        description: 'Taking a little break.'
    }),

    Object.freeze({
        id: STATUS.DONE,
        key: 'done',
        label: 'Signed, Sealed & Slayed',
        emoji: config.emojis.done,
        description: 'Successfully completed.'
    })
]);

export const PRIORITIES = Object.freeze([
    Object.freeze({
        id: 'low',
        label: 'Low',
        emoji: '🌿'
    }),

    Object.freeze({
        id: 'normal',
        label: 'Normal',
        emoji: '🤍'
    }),

    Object.freeze({
        id: 'high',
        label: 'High',
        emoji: '⭐'
    }),

    Object.freeze({
        id: 'urgent',
        label: 'Urgent',
        emoji: '❗'
    })
]);

export const THEME = Object.freeze({
    name: 'The Agenda Edit',

    colors: Object.freeze({
        default: config.theme.accentColor,
        success: 0xA8C5AE,
        warning: 0xE6C48C,
        error: 0xD98B9A,
        neutral: 0xB8B4C2
    }),

    footer: config.theme.footer,

    symbols: Object.freeze({
        bow: '୨ৎ',
        sparkle: '✦',
        heart: '♡',
        diamond: '◇',
        bullet: '·'
    })
});

export function getStatus(statusId) {
    return STATUSES.find(
        status => status.id === Number(statusId)
    ) ?? STATUSES[0];
}

export function getPriority(priorityId) {
    return PRIORITIES.find(
        priority => priority.id === priorityId
    ) ?? PRIORITIES[1];
}

export function createProgressBar(
    completed,
    total,
    length = 10
) {
    const ratio = Number(total) > 0
        ? Number(completed) / Number(total)
        : 0;

    const filled = Math.max(
        0,
        Math.min(
            length,
            Math.round(ratio * length)
        )
    );

    const empty = length - filled;

    const filledEmoji =
        config.emojis.progressFilled || '▰';

    const emptyEmoji =
        config.emojis.progressEmpty || '▱';

    return (
        filledEmoji.repeat(filled) +
        emptyEmoji.repeat(empty)
    );
}
