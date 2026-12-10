
import assert from 'node:assert/strict';

import {
    createAgenda,
    getAgendaById,
    getAgendaStats,
    updateAgenda,
    archiveAgenda,
    unarchiveAgenda,
    deleteAgenda,
    restoreAgenda
} from '../src/database/repositories/agendas.js';

import {
    createTask,
    createTasksBulk,
    getAgendaTasks,
    updateTask,
    completeTask,
    reopenTask,
    reorderTasks,
    deleteTask,
    restoreTask
} from '../src/database/repositories/tasks.js';

import {
    schema,
    execute,
    closeDatabase
} from '../src/database/connection.js';

import { config } from '../src/config.js';
import { createLogger } from '../src/utils/logger.js';

const log = createLogger('REPOSITORY TEST');

let agendaId = null;

try {
    // Create an isolated temporary agenda.
    const agenda = await createAgenda({
        name: `[TEST] Repository Check ${Date.now()}`,
        ownerId: config.discord.ownerId
    });

    agendaId = agenda.id;

    assert.ok(agendaId);
    assert.equal(agenda.visibility, 'shared');

    log.info('PASS: Agenda creation');

    const retrieved = await getAgendaById(agendaId);

    assert.equal(retrieved.id, agendaId);

    log.info('PASS: Agenda retrieval');

    const updated = await updateAgenda(agendaId, {
        name: '[TEST] Updated Agenda',
        description: 'Temporary repository test.',
        color: 0xD8A0B8
    });

    assert.equal(updated.name, '[TEST] Updated Agenda');
    assert.equal(updated.color, 0xD8A0B8);

    log.info('PASS: Agenda customization');

    const task = await createTask({
        agendaId,
        name: 'First test task',
        createdBy: config.discord.ownerId
    });

    assert.equal(task.status, 0);

    log.info('PASS: Individual task creation');

    const bulk = await createTasksBulk({
        agendaId,
        names: [
            'Second test task',
            'Third test task',
            'Fourth test task'
        ],
        createdBy: config.discord.ownerId
    });

    assert.equal(bulk.length, 3);

    log.info('PASS: Bulk task creation');

    let tasks = await getAgendaTasks(agendaId);

    assert.equal(tasks.length, 4);
    assert.equal(
        new Set(tasks.map(t => t.pos)).size,
        4
    );

    log.info('PASS: Task retrieval and positions');

    const edited = await updateTask(
        agendaId,
        task.id,
        {
            name: 'Edited task',
            priority: 'high',
            assignedTo: config.discord.ownerId
        }
    );

    assert.equal(edited.name, 'Edited task');
    assert.equal(edited.priority, 'high');

    log.info('PASS: Task editing');

    const completed = await completeTask(
        agendaId,
        task.id
    );

    assert.equal(completed.status, 4);
    assert.ok(completed.completed_at);

    log.info('PASS: Task completion');

    let stats = await getAgendaStats(agendaId);

    assert.equal(stats.total, 4);
    assert.equal(stats.completed, 1);
    assert.equal(stats.active, 3);
    assert.equal(stats.progress, 25);

    log.info('PASS: Agenda statistics');

    const reopened = await reopenTask(
        agendaId,
        task.id
    );

    assert.equal(reopened.status, 0);
    assert.equal(reopened.completed_at, null);

    log.info('PASS: Task reopening');

    tasks = await getAgendaTasks(agendaId);

    const reversedIds = tasks
        .map(t => t.id)
        .reverse();

    await reorderTasks(agendaId, reversedIds);

    const reordered = await getAgendaTasks(agendaId);

    assert.deepEqual(
        reordered.map(t => t.id),
        reversedIds
    );

    log.info('PASS: Task reordering');

    await deleteTask(agendaId, task.id);

    tasks = await getAgendaTasks(agendaId);

    assert.equal(tasks.length, 3);

    await restoreTask(agendaId, task.id);

    tasks = await getAgendaTasks(agendaId);

    assert.equal(tasks.length, 4);

    log.info('PASS: Task deletion and restoration');

    const archived = await archiveAgenda(agendaId);

    assert.equal(archived.archived, true);

    await assert.rejects(
        () => createTask({
            agendaId,
            name: 'Should not be created'
        }),
        { code: 'CONFLICT' }
    );

    await unarchiveAgenda(agendaId);

    log.info('PASS: Agenda archiving');

    await deleteAgenda(agendaId);

    assert.equal(
        await getAgendaById(agendaId),
        null
    );

    await restoreAgenda(agendaId);

    assert.ok(
        await getAgendaById(agendaId)
    );

    log.info('PASS: Agenda deletion and restoration');

    log.info('ALL 14 REPOSITORY CHECKS PASSED.');

} catch (error) {
    log.error('Repository test failed.', error);
    process.exitCode = 1;

} finally {
    try {
        if (agendaId !== null) {
            // Permanently remove ONLY the temporary
            // agenda created by this test.
            await execute(`
                DELETE FROM ${schema}.lists
                WHERE id = $1
                AND owner = $2
            `, [
                agendaId,
                config.discord.ownerId
            ]);

            log.info('Temporary test agenda removed.');
        }
    } catch (error) {
        log.error('Test cleanup failed.', error);
        process.exitCode = 1;
    } finally {
        await closeDatabase();
    }
}
