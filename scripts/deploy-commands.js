import {
    REST,
    Routes
} from 'discord.js';

import { config } from '../src/config.js';

import {
    getCommandDefinitions
} from '../src/interactions/router.js';

import {
    assertStartupSafety
} from '../src/utils/startup-safety.js';

import {
    closeDatabase
} from '../src/database/connection.js';

import {
    createLogger
} from '../src/utils/logger.js';

const logger = createLogger('deploy-commands');

async function deploy() {
    assertStartupSafety();

    const development =
        config.app.environment === 'development';

    if (!development && !process.argv.includes('--production')) {
        throw new Error('Production deployment requires --production.');
    }

    const definitions = getCommandDefinitions();
    const names = ['agenda', 'task', 'reminders', 'admin'];
    const expected = names.map(name => development ? `${name}-test` : name);
    if (definitions.length !== expected.length ||
        new Set(definitions.map(d => d.name)).size !== expected.length ||
        definitions.some(d => !expected.includes(d.name))) {
        throw new Error('Unexpected command definitions; deployment aborted.');
    }

    const rest = new REST({
        version: '10'
    }).setToken(
        config.discord.token
    );

    const route =
        Routes.applicationGuildCommands(
            config.discord.clientId,
            config.discord.guildId
        );

    logger.info(
        'Fetching existing guild commands...'
    );

    const existing =
        await rest.get(route);

    for (const definition of definitions) {
        const match = existing.find(
            command =>
                command.name ===
                    definition.name &&
                command.type === 1
        );

        if (match) {
            await rest.patch(
                Routes.applicationGuildCommand(
                    config.discord.clientId,
                    config.discord.guildId,
                    match.id
                ),
                {
                    body: definition
                }
            );

            logger.info(
                `Updated /${definition.name}`
            );
        } else {
            await rest.post(
                route,
                {
                    body: definition
                }
            );

            logger.info(
                `Registered /${definition.name}`
            );
        }
    }

    if (!development) {
        for (const command of existing) {
            if (command.type === 1 && names.some(name => command.name === `${name}-test`)) {
                await rest.delete(Routes.applicationGuildCommand(
                    config.discord.clientId, config.discord.guildId, command.id
                ));
                logger.info(`Removed /${command.name}`);
            }
        }
    }
    logger.info(`${development ? 'Development' : 'Production'} command registration complete.`);

    logger.info(
        'Existing unrelated commands were preserved.'
    );
}

try {
    await deploy();
} catch (error) {
    logger.error(
        'Command deployment failed.',
        error
    );

    process.exitCode = 1;
} finally {
    await closeDatabase();
}