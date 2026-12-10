import assert from 'node:assert/strict';

import { config } from '../src/config.js';

import * as reminders from
    '../src/commands/reminders.js';

import * as admin from
    '../src/commands/admin.js';

import {
    createAgendaModal,
    editAgendaModal,
    agendaColorModal,
    addTaskModal,
    bulkTasksModal,
    editTaskModal,
    scheduleReminderModal,
    timezoneModal
} from '../src/ui/modals.js';

const agenda = {
    id: '999',
    name: 'January Planning',
    description: 'Our monthly plans.',
    color: 0xE8B5CA
};

const task = {
    id: '100',
    name: 'Finish graphics',
    description: 'Prepare January banners.',
    priority: 'high',
    assigned_to: '123456789012345678',
    due_at: '2027-01-10T18:00:00.000Z'
};

function pass(message) {
    console.log(`PASS: ${message}`);
}

function checkModal(builder, expectedId, fieldCount) {
    const result = builder.toJSON();

    assert.equal(
        result.custom_id,
        expectedId
    );

    assert.equal(
        result.components.length,
        fieldCount
    );

    assert.ok(
        result.title.length <= 45
    );

    assert.ok(
        result.custom_id.length <= 100
    );

    assert.ok(
        result.components.length <= 5
    );

    return result;
}

try {
    const development =
        config.app.environment !== 'production';

    const remindersData =
        reminders.data.toJSON();

    const adminData =
        admin.data.toJSON();

    assert.equal(
        remindersData.name,
        development
            ? 'reminders-test'
            : 'reminders'
    );

    pass('Reminders command name');

    assert.equal(
        adminData.name,
        development
            ? 'admin-test'
            : 'admin'
    );

    pass('Admin command name');

    assert.deepEqual(
        remindersData.options.map(
            option => option.name
        ),
        ['list', 'timezone', 'cancel']
    );

    pass('Reminders subcommands');

    assert.deepEqual(
        adminData.options.map(
            option => option.name
        ),
        ['grant', 'revoke', 'access', 'audit']
    );

    pass('Admin subcommands');

    assert.equal(
        typeof reminders.execute,
        'function'
    );

    assert.equal(
        typeof reminders.autocomplete,
        'function'
    );

    assert.equal(
        typeof admin.execute,
        'function'
    );

    pass('Command handlers exported');

    checkModal(
        createAgendaModal(),
        'modal:agenda:create',
        3
    );

    pass('Create agenda modal');

    checkModal(
        editAgendaModal(agenda),
        'modal:agenda:edit:999',
        2
    );

    pass('Edit agenda modal');

    const colorModal = checkModal(
        agendaColorModal(agenda),
        'modal:agenda:color:999',
        1
    );

    assert.equal(
        colorModal.components[0]
            .components[0].value,
        '#E8B5CA'
    );

    pass('Agenda color modal');

    checkModal(
        addTaskModal('999'),
        'modal:task:add:999',
        5
    );

    pass('Add task modal');

    checkModal(
        bulkTasksModal('999'),
        'modal:task:bulk:999',
        1
    );

    pass('Bulk tasks modal');

    const editModal = checkModal(
        editTaskModal(
            '999',
            task,
            'America/Chicago'
        ),
        'modal:task:edit:999:100',
        5
    );

    const dueField = editModal.components
        .flatMap(row => row.components)
        .find(input => input.custom_id === 'due');

    assert.equal(
        dueField.value,
        '2027-01-10 12:00'
    );

    pass('Edit task modal and timezone conversion');

    checkModal(
        scheduleReminderModal(
            '999',
            '100',
            'America/Chicago'
        ),
        'modal:task:reminder:999:100',
        2
    );

    pass('Schedule reminder modal');

    checkModal(
        timezoneModal('America/Chicago'),
        'modal:reminders:timezone',
        1
    );

    pass('Personal timezone modal');

    console.log(
        '\nALL 13 FINAL COMMAND CHECKS PASSED.'
    );

} catch (error) {
    console.error(
        'Final command check failed:',
        error
    );

    process.exitCode = 1;
}