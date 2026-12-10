import { config } from '../config.js';

export function assertStartupSafety() {
    const environment =
        config.app.environment;

    const schema =
        config.database.schema;

    if (
        !['development', 'production']
            .includes(environment)
    ) {
        throw new Error(
            'Invalid application environment.'
        );
    }

    if (
        environment === 'development' &&
        schema !== 'baddie_agenda_dev'
    ) {
        throw new Error(
            'Development must use the baddie_agenda_dev schema.'
        );
    }

    if (
        environment === 'production' &&
        schema !== 'baddie_agenda'
    ) {
        throw new Error(
            'Production must use the baddie_agenda schema.'
        );
    }

    if (!config.discord.channelIds.length) {
        throw new Error(
            'At least one allowed Discord channel is required.'
        );
    }

    return true;
}