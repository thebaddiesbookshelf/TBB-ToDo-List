import { REST, Routes } from 'discord.js';
import { config } from '../src/config.js';

const emojiNames = [
    'agenda',
    'next',
    'busy',
    'pause',
    'done',
    'add',
    'edit',
    'delete',
    'settings',
    'reminder',
    'back',
    'next_page',
    'previous_page',
    'complete',
    'priority',
    'progress_filled',
    'progress_empty'
];

const rest = new REST({
    version: '10'
}).setToken(config.discord.token);

try {
    const response = await rest.get(
        Routes.applicationEmojis(
            config.discord.clientId
        )
    );

    const emojis = response.items;

    const missing = [];

    console.log('\n# BADDIE AGENDA EMOJIS\n');

    for (const name of emojiNames) {
        const emoji = emojis.find(
            item => item.name === name
        );

        if (!emoji) {
            missing.push(name);
            continue;
        }

        const prefix = emoji.animated
            ? 'a'
            : '';

        const markup =
            `<${prefix}:${emoji.name}:${emoji.id}>`;

        console.log(
            `EMOJI_${name.toUpperCase()}="${markup}"`
        );
    }

    console.log(
        `\nFound ${emojiNames.length - missing.length}/${emojiNames.length} emojis.`
    );

    if (missing.length) {
        console.log(
            '\nMissing emojis:',
            missing.join(', ')
        );
    } else {
        console.log(
            '\nAll 17 emojis are ready!'
        );
    }

} catch (error) {
    console.error(
        'Could not retrieve application emojis:',
        error.message
    );

    process.exitCode = 1;
}