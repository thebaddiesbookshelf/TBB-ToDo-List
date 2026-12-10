
import assert from 'node:assert/strict';

import * as access from '../src/database/repositories/access.js';
import * as reminders from '../src/database/repositories/reminders.js';
import * as preferences from '../src/database/repositories/preferences.js';
import * as audit from '../src/database/repositories/audit.js';
import * as panels from '../src/database/repositories/panels.js';

import {
    createAgenda
} from '../src/database/repositories/agendas.js';

import {
    createTask
} from '../src/database/repositories/tasks.js';

import {
    schema,
    execute,
    closeDatabase
} from '../src/database/connection.js';

import { createLogger } from '../src/utils/logger.js';

const log = createLogger('SUPPORT TEST');

const testUser = `test-user-${Date.now()}`;
const testMessage = `test-message-${Date.now()}`;

let agendaId = null;

try {
    // ─────────────────────────────────────
    // Temporary test data
    // ─────────────────────────────────────

    const agenda = await createAgenda({
        name: '[TEST] Support repositories',
        ownerId: testUser
    });

    agendaId = agenda.id;

    const task = await createTask({
        agendaId,
        name: 'Test reminder task',
        createdBy: testUser
    });

    // ─────────────────────────────────────
    // Access
    // ─────────────────────────────────────

    assert.equal(
        await access.hasAccess(testUser),
        false
    );

    await access.grantAccess(
        testUser,
        Date.now() + 3600000
    );

    assert.equal(
        await access.hasAccess(testUser),
        true
    );

    log.info('PASS: Temporary access granted');

    await access.revokeAccess(testUser);

    assert.equal(
        await access.hasAccess(testUser),
        false
    );

    log.info('PASS: Temporary access revoked');

    await access.grantAccess(
        testUser,
        Date.now() - 1000
    );

    assert.equal(
        await access.hasAccess(testUser),
        false
    );

    log.info('PASS: Expired access rejected');

    // ─────────────────────────────────────
    // Preferences
    // ─────────────────────────────────────

    await preferences.setTimezone(
        testUser,
        'America/New_York'
    );

    assert.equal(
        await preferences.getTimezone(testUser),
        'America/New_York'
    );

    log.info('PASS: Timezone saved and retrieved');

    await preferences.resetPreferences(testUser);

    const saved = await preferences.getPreferences(
        testUser
    );

    assert.ok(saved.zone);

    log.info('PASS: Preferences reset');

    // ─────────────────────────────────────
    // Reminders
    // ─────────────────────────────────────

    const reminder = await reminders.createReminder({
        taskId: task.id,
        userId: testUser,
        due: Date.now() + 60000
    });

    assert.ok(reminder.id);

    log.info('PASS: Reminder created');

    const userReminders =
        await reminders.getUserReminders(testUser);

    assert.equal(userReminders.length, 1);
    assert.equal(
        userReminders[0].task_name,
        task.name
    );

    log.info('PASS: Reminder retrieved');

    await reminders.cancelReminder(
        reminder.id,
        testUser
    );

    assert.equal(
        (await reminders.getUserReminders(testUser))
            .length,
        0
    );

    log.info('PASS: Reminder cancelled');

    // ─────────────────────────────────────
    // Audit history
    // ─────────────────────────────────────

    const entry = await audit.logActivity({
        userId: testUser,
        agendaId,
        action: 'TEST_ACTION',
        detail: 'Temporary audit entry.'
    });

    assert.ok(entry.id);

    log.info('PASS: Audit entry created');

    const history = await audit.getAgendaActivity(
        agendaId
    );

    assert.equal(history.length, 1);
    assert.equal(history[0].action, 'TEST_ACTION');

    log.info('PASS: Audit history retrieved');

    // ─────────────────────────────────────
    // Panels
    // ─────────────────────────────────────

    const panel = await panels.registerPanel({
        messageId: testMessage,
        channelId: 'test-channel',
        agendaId,
        uiVersion: 1
    });

    assert.equal(panel.message, testMessage);
    assert.equal(panel.ui_version, 1);

    log.info('PASS: Panel registered');

    await panels.setPanelPage(testMessage, 2);

    assert.equal(
        (await panels.getPanel(testMessage)).page,
        2
    );

    log.info('PASS: Panel pagination');

    await panels.setPanelView(
        testMessage,
        'completed'
    );

    const updatedPanel = await panels.getPanel(
        testMessage
    );

    assert.equal(updatedPanel.view_mode, 'completed');
    assert.equal(updatedPanel.page, 0);

    log.info('PASS: Panel view updated');

    await panels.markPanelSynced(testMessage);

    assert.equal(
        (await panels.getPanel(testMessage)).ui_version,
        2
    );

    log.info('PASS: Panel version updated');

    await panels.removePanel(testMessage);

    assert.equal(
        await panels.getPanel(testMessage),
        null
    );

    log.info('PASS: Panel removed');

    log.info('ALL 15 SUPPORT CHECKS PASSED.');

} catch (error) {
    log.error('Support repository test failed.', error);
    process.exitCode = 1;

} finally {
    try {
        await execute(`
            DELETE FROM ${schema}.audit
            WHERE "user" = $1
        `, [testUser]);

        await access.revokeAccess(testUser);
        await preferences.resetPreferences(testUser);

        if (agendaId !== null) {
            await execute(`
                DELETE FROM ${schema}.lists
                WHERE id = $1
                AND owner = $2
            `, [agendaId, testUser]);
        }

        log.info('Temporary test data removed.');

    } catch (error) {
        log.error('Test cleanup failed.', error);
        process.exitCode = 1;

    } finally {
        await closeDatabase();
    }
}
