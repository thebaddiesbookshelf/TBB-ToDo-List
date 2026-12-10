import * as agendaCommand from
    '../commands/agenda.js';

import * as taskCommand from
    '../commands/task.js';

import * as remindersCommand from
    '../commands/reminders.js';

import * as adminCommand from
    '../commands/admin.js';

import {
    handleButton
} from './buttons.js';

import {
    handleSelect
} from './selects.js';

import {
    handleModal
} from './modals.js';

import {
    assertAllowedLocation
} from '../services/permissions.js';

import {
    feedback,
    MessageFlags
} from '../ui/components.js';

import {
    getUserMessage,
    ValidationError
} from '../utils/errors.js';

import {
    createLogger
} from '../utils/logger.js';

const logger = createLogger('interactions');

// ─────────────────────────────────────────
// Command registry
// ─────────────────────────────────────────

export const commands = new Map(
    [
        agendaCommand,
        taskCommand,
        remindersCommand,
        adminCommand
    ].map(command => [
        command.data.toJSON().name,
        command
    ])
);

export function getCommandDefinitions() {
    return Array.from(
        commands.values(),
        command => command.data.toJSON()
    );
}

// ─────────────────────────────────────────
// Interaction identification
// ─────────────────────────────────────────

export function getInteractionType(interaction) {
    if (interaction.isAutocomplete()) {
        return 'autocomplete';
    }

    if (interaction.isChatInputCommand()) {
        return 'command';
    }

    if (interaction.isButton()) {
        return 'button';
    }

    if (interaction.isStringSelectMenu()) {
        return 'select';
    }

    if (interaction.isModalSubmit()) {
        return 'modal';
    }

    return 'unsupported';
}

// ─────────────────────────────────────────
// Error responses
// ─────────────────────────────────────────

export async function respondToError(
    interaction,
    error
) {
    if (interaction.isAutocomplete()) {
        if (!interaction.responded) {
            await interaction.respond([]);
        }

        return;
    }

    const message = getUserMessage(error);

    const payload = feedback({
        title: 'A little hiccup!',
        description: message,
        type: 'error'
    });

    if (
        interaction.deferred &&
        interaction.ephemeral === true
    ) {
        return interaction.editReply({
            ...payload,
            flags: MessageFlags.IsComponentsV2
        });
    }

    if (
        interaction.deferred ||
        interaction.replied
    ) {
        return interaction.followUp(payload);
    }

    return interaction.reply(payload);
}

// ─────────────────────────────────────────
// Slash commands
// ─────────────────────────────────────────

async function routeCommand(interaction) {
    const command = commands.get(
        interaction.commandName
    );

    if (!command) {
        throw new ValidationError(
            'This command is not available in the current bot version.'
        );
    }

    return command.execute(interaction);
}

// ─────────────────────────────────────────
// Autocomplete
// ─────────────────────────────────────────

async function routeAutocomplete(interaction) {
    const command = commands.get(
        interaction.commandName
    );

    if (
        !command ||
        typeof command.autocomplete !== 'function'
    ) {
        return interaction.respond([]);
    }

    return command.autocomplete(interaction);
}

// ─────────────────────────────────────────
// Central interaction router
// ─────────────────────────────────────────

export async function routeInteraction(
    interaction
) {
    const type = getInteractionType(
        interaction
    );

    if (type === 'unsupported') {
        return;
    }

    try {
        await assertAllowedLocation(
            interaction
        );

        switch (type) {
            case 'autocomplete':
                return await routeAutocomplete(
                    interaction
                );

            case 'command':
                return await routeCommand(
                    interaction
                );

            case 'button':
                return await handleButton(
                    interaction
                );

            case 'select':
                return await handleSelect(
                    interaction
                );

            case 'modal':
                return await handleModal(
                    interaction
                );
        }
    } catch (error) {
        logger.error(
            `Interaction failed: ${type}`,
            error
        );

        if (Number(error.code) === 10062) {
            logger.warn('Interaction expired before acknowledgment.');
            return;
        }

        try {
            await respondToError(
                interaction,
                error
            );
        } catch (responseError) {
            if (Number(responseError.code) === 10062) {
                logger.warn('Interaction expired before error response.');
                return;
            }
            logger.error(
                'Could not send interaction error response.',
                responseError
            );
        }
    }
}