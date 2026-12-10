
import assert from 'node:assert/strict';

import * as permissions from
    '../src/services/permissions.js';

import * as agendas from
    '../src/services/agendas.js';

import * as tasks from
    '../src/services/tasks.js';

import * as access from
    '../src/database/repositories/access.js';

import {
    getAgendaActivity
} from '../src/database/repositories/audit.js';

import {
    schema,
    execute,
    closeDatabase
} from '../src/database/connection.js';

import { config } from '../src/config.js';

import {
    createLogger
} from '../src/utils/logger.js';

const log = createLogger('SERVICE TEST');

const channelId = config.discord.channelIds[0];

const testUser = `test-service-${Date.now()}`;

let agendaId = null;

function interactionFor(
    userId,
    roles = [],
    channel = channelId
) {
    return {
        guildId: config.discord.guildId,
        channelId: channel,

        user: {
            id: userId
        },

        member: {
            user: {
                id: userId
            },
            roles
        }
    };
}

const owner = interactionFor(
    config.discord.ownerId
);

const guest = interactionFor(testUser);

try {
    assert.ok(
        channelId,
        'Configure a testing channel in CHANNEL_IDS.'
    );

    // ─────────────────────────────────────
    // Permissions
    // ─────────────────────────────────────

    assert.equal(
        await permissions.canUseBot(owner),
        true
    );

    log.info('PASS: Owner access');

    assert.equal(
        await permissions.canUseBot(guest),
        false
    );

    log.info('PASS: Unauthorized user denied');

    const wrongChannel = interactionFor(
        config.discord.ownerId,
        [],
        'invalid-channel'
    );

    assert.equal(
        await permissions.canUseBot(wrongChannel),
        false
    );

    log.info('PASS: Channel restriction');

    await access.grantAccess(
        testUser,
        Date.now() + 600000
    );

    assert.equal(
        await permissions.canUseBot(guest),
        true
    );

    log.info('PASS: Temporary user access');

    assert.throws(
        () => permissions.assertAdmin(guest)
    );

    log.info('PASS: Admin restriction');

    // ─────────────────────────────────────
    // Agenda creation
    // ─────────────────────────────────────

    const agenda = await agendas.createAgenda(
        owner,
        {
            name: '[TEST] Service Check',
            description: 'Temporary test agenda.'
        }
    );

    agendaId = agenda.id;

    assert.ok(agendaId);

    log.info('PASS: Agenda service creation');

    await assert.rejects(
        () => agendas.editAgenda(
            guest,
            agendaId,
            {
                name: 'Unauthorized edit'
            }
        )
    );

    log.info('PASS: Agenda management restriction');

    // ─────────────────────────────────────
    // Task operations
    // ─────────────────────────────────────

    const task = await tasks.addTask(
        guest,
        agendaId,
        {
            name: 'Test task'
        }
    );

    assert.ok(task.id);

    log.info('PASS: Shared task creation');

    const bulk = await tasks.addBulkTasks(
        owner,
        agendaId,
        'Task two\nTask three\nTask four'
    );

    assert.equal(bulk.length, 3);

    log.info('PASS: Bulk task service');

    const edited = await tasks.editTask(
        owner,
        agendaId,
        task.id,
        {
            name: 'Edited test task',
            priority: 'high'
        }
    );

    assert.equal(
        edited.name,
        'Edited test task'
    );

    assert.equal(edited.priority, 'high');

    log.info('PASS: Task editing');

    const completed = await tasks.completeTask(
        owner,
        agendaId,
        task.id
    );

    assert.equal(completed.status, 4);

    log.info('PASS: Task completion');

    const details = await agendas.getAgendaDetails(
        owner,
        agendaId,
        {
            view: 'all'
        }
    );

    assert.equal(details.stats.total, 4);
    assert.equal(details.stats.completed, 1);
    assert.equal(details.stats.progress, 25);

    log.info('PASS: Agenda details and progress');

    await tasks.deleteTask(
        owner,
        agendaId,
        task.id
    );

    await assert.rejects(
        () => tasks.getTask(
            owner,
            agendaId,
            task.id
        )
    );

    log.info('PASS: Deleted task unavailable');

    await tasks.restoreTask(
        owner,
        agendaId,
        task.id
    );

    assert.ok(
        await tasks.getTask(
            owner,
            agendaId,
            task.id
        )
    );

    log.info('PASS: Task restoration');

    // ─────────────────────────────────────
    // Audit logging
    // ─────────────────────────────────────

    const history = await getAgendaActivity(
        agendaId
    );

    assert.ok(
        history.some(entry =>
            entry.action === 'AGENDA_CREATED'
        )
    );

    assert.ok(
        history.some(entry =>
            entry.action === 'TASK_COMPLETED'
        )
    );

    log.info('PASS: Service audit logging');

    // ─────────────────────────────────────
    // Access expiration
    // ─────────────────────────────────────

    await access.revokeAccess(testUser);

    await assert.rejects(
        () => tasks.addTask(
            guest,
            agendaId,
            {
                name: 'Should not be created'
            }
        )
    );

    log.info('PASS: Revoked access enforced');

    log.info('ALL 16 SERVICE CHECKS PASSED.');

} catch (error) {
    log.error('Service test failed.', error);
    process.exitCode = 1;

} finally {
    try {
        await access.revokeAccess(testUser);

        if (agendaId !== null) {
            await execute(`
                DELETE FROM ${schema}.audit
                WHERE list_id = $1
            `, [agendaId]);

            await execute(`
                DELETE FROM ${schema}.lists
                WHERE id = $1
                AND owner = $2
            `, [
                agendaId,
                config.discord.ownerId
            ]);
        }

        log.info('Temporary service data removed.');

    } catch (error) {
        log.error('Test cleanup failed.', error);
        process.exitCode = 1;

    } finally {
        await closeDatabase();
    }
}
