import {
    Client,
    Events,
    GatewayIntentBits
} from 'discord.js';

import { config } from './config.js';

import {
    checkDatabase,
    closeDatabase
} from './database/connection.js';

import {
    routeInteraction
} from './interactions/router.js';

import {
    setPanelRenderer
} from './services/panels.js';

import {
    startReminderWorker,
    stopReminderWorker
} from './services/reminders.js';

import {
    renderAgenda
} from './ui/agenda.js';

import {
    assertStartupSafety
} from './utils/startup-safety.js';

import {
    createLogger
} from './utils/logger.js';

const logger = createLogger('bot');

// ─────────────────────────────────────────
// Discord client
// ─────────────────────────────────────────

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds
    ],

    allowedMentions: {
        parse: [],
        repliedUser: false
    }
});

let shuttingDown = false;

// ─────────────────────────────────────────
// Register the agenda renderer
// ─────────────────────────────────────────

setPanelRenderer(renderAgenda);

// ─────────────────────────────────────────
// Discord ready
// ─────────────────────────────────────────

client.once(
    Events.ClientReady,
    readyClient => {
        logger.info(
            `Logged in as ${readyClient.user.tag}`
        );

        logger.info(
            `Environment: ${config.app.environment}`
        );

        logger.info(
            `Database schema: ${config.database.schema}`
        );

        logger.info(
            `Allowed channels: ${config.discord.channelIds.length}`
        );

        readyClient.user.setActivity(
            'The Agenda Edit ♡'
        );

        if (
            config.app.environment ===
            'production'
        ) {
            startReminderWorker(client);
        } else {
            logger.info(
                'Reminder delivery disabled during development.'
            );
        }

        logger.info(
            'Baddie Agenda is ready!'
        );
    }
);

// ─────────────────────────────────────────
// Incoming interactions
// ─────────────────────────────────────────

client.on(
    Events.InteractionCreate,
    async interaction => {
        if (shuttingDown) {
            return;
        }

        try {
            await routeInteraction(
                interaction
            );
        } catch (error) {
            logger.error(
                'Unhandled interaction error.',
                error
            );
        }
    }
);

// ─────────────────────────────────────────
// Discord errors
// ─────────────────────────────────────────

client.on(
    Events.Error,
    error => {
        logger.error(
            'Discord client error.',
            error
        );
    }
);

client.on(
    Events.Warn,
    warning => {
        logger.warn(warning);
    }
);

// ─────────────────────────────────────────
// Graceful shutdown
// ─────────────────────────────────────────

async function shutdown(
    reason,
    exitCode = 0
) {
    if (shuttingDown) {
        return;
    }

    shuttingDown = true;

    logger.info(
        `Shutting down: ${reason}`
    );

    const timeout = setTimeout(
        () => process.exit(1),
        15000
    );

    timeout.unref();

    try {
        await stopReminderWorker();
    } catch (error) {
        logger.error(
            'Could not stop reminder worker.',
            error
        );

        exitCode = 1;
    }

    try {
        await client.destroy();
    } catch (error) {
        logger.error(
            'Could not close Discord client.',
            error
        );

        exitCode = 1;
    }

    try {
        await closeDatabase();
    } catch (error) {
        logger.error(
            'Could not close database.',
            error
        );

        exitCode = 1;
    }

    clearTimeout(timeout);

    process.exitCode = exitCode;
}

process.once(
    'SIGINT',
    () => void shutdown('SIGINT')
);

process.once(
    'SIGTERM',
    () => void shutdown('SIGTERM')
);

process.on(
    'unhandledRejection',
    error => {
        logger.error(
            'Unhandled promise rejection.',
            error
        );

        void shutdown(
            'Unhandled rejection',
            1
        );
    }
);

process.on(
    'uncaughtException',
    error => {
        logger.error(
            'Uncaught exception.',
            error
        );

        void shutdown(
            'Uncaught exception',
            1
        );
    }
);

// ─────────────────────────────────────────
// Startup
// ─────────────────────────────────────────

async function start() {
    logger.info(
        'Starting Baddie Agenda...'
    );

    assertStartupSafety();

    await checkDatabase();

    logger.info(
        'Database connection verified.'
    );

    await client.login(
        config.discord.token
    );
}

start().catch(error => {
    logger.error(
        'Bot startup failed.',
        error
    );

    void shutdown(
        'Startup failure',
        1
    );
});