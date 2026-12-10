
import assert from 'node:assert/strict';

import { DateTime } from 'luxon';

import * as reminderService from
    '../src/services/reminders.js';

import * as panelService from
    '../src/services/panels.js';

import * as agendas from
    '../src/database/repositories/agendas.js';

import * as tasks from
    '../src/database/repositories/tasks.js';

import * as access from
    '../src/database/repositories/access.js';

import * as preferences from
    '../src/database/repositories/preferences.js';

import * as reminderRepo from
    '../src/database/repositories/reminders.js';

import {
    schema,
    execute,
    closeDatabase
} from '../src/database/connection.js';

import { config } from '../src/config.js';

import {
    createLogger
} from '../src/utils/logger.js';

const log = createLogger('FINAL SERVICE TEST');

const testUser = `test-final-${Date.now()}`;

const interaction = {
    guildId: config.discord.guildId,
    channelId: config.discord.channelIds[0],

    user: {
        id: testUser
    },

    member: {
        user: {
            id: testUser
        },
        roles: []
    }
};

let agendaId = null;

try {
    assert.equal(
        config.app.environment,
        'development',
        'Run this test in development mode.'
    );

    assert.ok(interaction.channelId);

    await access.grantAccess(
        testUser,
        Date.now() + 600000
    );

    const agenda = await agendas.createAgenda({
        name: '[TEST] Final services',
        ownerId: testUser
    });

    agendaId = agenda.id;

    const created = await tasks.createTasksBulk({
        agendaId,
        names: Array.from(
            { length: 12 },
            (_, index) => `Test task ${index + 1}`
        )
    });

    // ─────────────────────────────────────
    // Panel data
    // ─────────────────────────────────────

    const firstPage = await panelService.getPanelData(
        agendaId
    );

    assert.equal(firstPage.stats.total, 12);
    assert.equal(firstPage.page, 0);

    assert.equal(
        firstPage.tasks.length,
        Math.min(
            12,
            config.limits.tasksPerPage
        )
    );

    log.info('PASS: Panel data generated');

    const lastPage = await panelService.getPanelData(
        agendaId,
        {
            page: 999
        }
    );

    assert.equal(
        lastPage.page,
        lastPage.pageCount - 1
    );

    log.info('PASS: Pagination bounds enforced');

    await tasks.completeTask(
        agendaId,
        created[0].id
    );

    const completed = await panelService.getPanelData(
        agendaId,
        {
            viewMode: 'completed'
        }
    );

    assert.equal(completed.totalTasks, 1);
    assert.equal(completed.tasks[0].status, 4);

    log.info('PASS: Completed task view');

    const active = await panelService.getPanelData(
        agendaId
    );

    assert.equal(active.totalTasks, 11);

    log.info('PASS: Active task view');

    // ─────────────────────────────────────
    // Development safety
    // ─────────────────────────────────────

    assert.equal(
        panelService.canRefreshPanel({
            channel: interaction.channelId,
            ui_version: 1
        }),
        false
    );

    log.info('PASS: Legacy panels protected');

    assert.equal(
        panelService.canRefreshPanel({
            channel: 'invalid-channel',
            ui_version: 2
        }),
        false
    );

    log.info('PASS: Unauthorized channel protected');

    assert.equal(
        panelService.canRefreshPanel({
            channel: interaction.channelId,
            ui_version: 2
        }),
        true
    );

    log.info('PASS: Test panel allowed');

    // ─────────────────────────────────────
    // Timezone
    // ─────────────────────────────────────

    await reminderService.setMyTimezone(
        interaction,
        'America/Chicago'
    );

    assert.equal(
        await reminderService.getMyTimezone(
            interaction
        ),
        'America/Chicago'
    );

    log.info('PASS: Reminder timezone');

    // ─────────────────────────────────────
    // Reminder scheduling
    // ─────────────────────────────────────

    const future = DateTime.now()
        .setZone('America/Chicago')
        .plus({ days: 1 })
        .toFormat('yyyy-MM-dd HH:mm');

    const reminder =
        await reminderService.scheduleReminder(
            interaction,
            agendaId,
            created[1].id,
            future
        );

    assert.ok(reminder.id);
    assert.ok(Number(reminder.due) > Date.now());

    log.info('PASS: Reminder scheduling');

    const myReminders =
        await reminderService.getMyReminders(
            interaction
        );

    assert.equal(myReminders.length, 1);

    log.info('PASS: Personal reminders retrieved');

    const message =
        reminderService.buildReminderMessage(
            myReminders[0]
        );

    assert.ok(
        message.content.includes('Test task 2')
    );

    assert.deepEqual(
        message.allowedMentions.parse,
        []
    );

    log.info('PASS: Reminder message generated');

    await assert.rejects(
        () => reminderService.scheduleReminder(
            interaction,
            agendaId,
            created[0].id,
            future
        )
    );

    log.info('PASS: Completed task reminder rejected');

    await assert.rejects(
        () => reminderService.scheduleReminder(
            interaction,
            agendaId,
            created[1].id,
            '2000-01-01 12:00'
        )
    );

    log.info('PASS: Past reminder rejected');

    await reminderService.cancelMyReminder(
        interaction,
        reminder.id
    );

    assert.equal(
        (
            await reminderService.getMyReminders(
                interaction
            )
        ).length,
        0
    );

    log.info('PASS: Reminder cancellation');

    // ─────────────────────────────────────
    // Worker safety
    // ─────────────────────────────────────

    reminderService.startReminderWorker({
        users: {
            fetch() {
                throw new Error(
                    'Development must not send DMs.'
                );
            }
        }
    });

    await reminderService.stopReminderWorker();

    log.info('PASS: Development worker disabled');

    log.info('ALL 15 FINAL SERVICE CHECKS PASSED.');

} catch (error) {
    log.error('Final service test failed.', error);
    process.exitCode = 1;

} finally {
    try {
        await access.revokeAccess(testUser);

        await preferences.resetPreferences(
            testUser
        );

        await execute(`
            DELETE FROM ${schema}.audit
            WHERE "user" = $1
        `, [testUser]);

        if (agendaId !== null) {
            await execute(`
                DELETE FROM ${schema}.lists
                WHERE id = $1
                AND owner = $2
            `, [
                agendaId,
                testUser
            ]);
        }

        log.info('Temporary test data removed.');

    } catch (error) {
        log.error('Test cleanup failed.', error);
        process.exitCode = 1;

    } finally {
        await closeDatabase();
    }
}
