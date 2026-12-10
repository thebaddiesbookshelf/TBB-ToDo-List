import assert from 'node:assert/strict';

import { config } from '../src/config.js';

import {
    schema,
    one,
    checkDatabase,
    closeDatabase
} from '../src/database/connection.js';

import {
    assertStartupSafety
} from '../src/utils/startup-safety.js';

import {
    getCommandDefinitions
} from '../src/interactions/router.js';

function pass(message) {
    console.log(`PASS: ${message}`);
}

try {
    assert.equal(
        config.app.environment,
        'development'
    );

    pass('Development environment');

    assert.equal(
        config.database.schema,
        'baddie_agenda_dev'
    );

    pass('Isolated development schema');

    assert.equal(
        assertStartupSafety(),
        true
    );

    pass('Startup safety checks');

    await checkDatabase();

    pass('Development database connection');

    const tables = [
        'lists',
        'tasks',
        'access',
        'agenda_members',
        'reminders',
        'audit',
        'preferences',
        'panels',
        'migration_history'
    ];

    for (const table of tables) {
        const result = await one(
            `SELECT COUNT(*)::INTEGER AS count
             FROM ${schema}.${table}`
        );

        assert.equal(
            Number(result.count),
            0,
            `Development table ${table} is not empty.`
        );

        pass(`Empty development table: ${table}`);
    }

    const definitions =
        getCommandDefinitions();

    assert.equal(
        definitions.length,
        4
    );

    assert.ok(
        definitions.every(
            command =>
                command.name.endsWith('-test')
        )
    );

    pass('Safe development command names');

    assert.ok(
        config.discord.channelIds.length > 0
    );

    pass('Channel restrictions configured');

    console.log(
        '\nALL 15 STARTUP CHECKS PASSED.'
    );

} catch (error) {
    console.error(
        'Startup check failed:',
        error
    );

    process.exitCode = 1;
} finally {
    await closeDatabase();
}