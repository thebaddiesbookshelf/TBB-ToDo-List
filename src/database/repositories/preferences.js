
import {
    schema,
    one,
    execute
} from '../connection.js';

import { config } from '../../config.js';

const table = `${schema}.preferences`;

export async function getPreferences(userId) {
    const preferences = await one(`
        SELECT *
        FROM ${table}
        WHERE "user" = $1
    `, [userId]);

    return preferences ?? {
        user: userId,
        zone: config.app.timezone
    };
}

export async function getTimezone(userId) {
    const preferences = await getPreferences(userId);

    return preferences.zone;
}

export async function setTimezone(userId, timezone) {
    return one(`
        INSERT INTO ${table} (
            "user",
            zone
        )
        VALUES ($1, $2)
        ON CONFLICT ("user")
        DO UPDATE SET zone = EXCLUDED.zone
        RETURNING *
    `, [userId, timezone]);
}

export async function resetPreferences(userId) {
    return execute(`
        DELETE FROM ${table}
        WHERE "user" = $1
    `, [userId]);
}
