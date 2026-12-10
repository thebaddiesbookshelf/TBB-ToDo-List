import assert from 'node:assert/strict';

import {
    MessageFlags
} from 'discord.js';

import {
    renderDirectory
} from '../src/ui/directory.js';

import {
    renderAgendaSettings,
    renderAgendaDeleteConfirmation
} from '../src/ui/settings.js';

import {
    renderReminders,
    renderReminderCancellation
} from '../src/ui/reminders.js';

const agenda = {
    id: '999',
    name: 'January Planning',
    description: 'A little planning goes a long way.',
    color: 0xE8B5CA,
    owner: '123456789012345678',
    deleted: 0,
    archived: false,

    stats: {
        total: 10,
        completed: 4,
        active: 6,
        progress: 40
    }
};

const reminder = {
    id: '100',
    task_name: 'Finish January graphics',
    agenda_name: 'January Planning',
    due: Date.now() + 86400000
};

function serialize(payload) {
    return JSON.stringify({
        ...payload,

        components: payload.components.map(
            component => component.toJSON()
        )
    });
}

function pass(message) {
    console.log(`PASS: ${message}`);
}

try {
    // ─────────────────────────────────────
    // Directory
    // ─────────────────────────────────────

    const directory = renderDirectory([
        agenda
    ]);

    const directoryJSON = serialize(directory);

    assert.ok(
        directory.flags & MessageFlags.Ephemeral
    );

    assert.ok(
        directoryJSON.includes('January Planning')
    );

    assert.ok(
        directoryJSON.includes('40%')
    );

    assert.ok(
        directoryJSON.includes('directory:select')
    );

    pass('Agenda directory');

    const emptyDirectory = serialize(
        renderDirectory([])
    );

    assert.ok(
        emptyDirectory.includes('No agendas yet')
    );

    assert.ok(
        !emptyDirectory.includes('directory:select')
    );

    pass('Empty directory');

    const multipleAgendas = Array.from(
        { length: 12 },
        (_, index) => ({
            ...agenda,
            id: String(index + 1),
            name: `Agenda ${index + 1}`
        })
    );

    const paginated = serialize(
        renderDirectory(multipleAgendas, 1)
    );

    assert.ok(
        paginated.includes('Page 2 of 2')
    );

    assert.ok(
        paginated.includes('Agenda 12')
    );

    pass('Directory pagination');

    // ─────────────────────────────────────
    // Settings
    // ─────────────────────────────────────

    const settings = renderAgendaSettings({
        agenda,
        canManage: true
    });

    const settingsJSON = serialize(settings);

    assert.ok(
        settingsJSON.includes('#E8B5CA')
    );

    assert.ok(
        settingsJSON.includes('settings:edit:999')
    );

    pass('Agenda settings');

    const restricted = renderAgendaSettings({
        agenda,
        canManage: false
    });

    const restrictedCard =
        restricted.components[0].toJSON();

    const rows = restrictedCard.components.filter(
        component => component.type === 1
    );

    const buttons = rows.flatMap(
        row => row.components
    );

    assert.equal(
        buttons.find(
            button =>
                button.custom_id === 'settings:edit:999'
        ).disabled,
        true
    );

    assert.equal(
        buttons.find(
            button =>
                button.custom_id === 'settings:delete:999'
        ).disabled,
        true
    );

    assert.equal(
        buttons.find(
            button =>
                button.custom_id === 'settings:refresh:999'
        ).disabled,
        false
    );

    pass('Restricted settings controls');

    const deleteConfirmation = serialize(
        renderAgendaDeleteConfirmation({
            agenda,
            stats: agenda.stats
        })
    );

    assert.ok(
        deleteConfirmation.includes(
            'settings:confirm-delete:999'
        )
    );

    assert.ok(
        deleteConfirmation.includes('10 tasks')
    );

    pass('Agenda deletion confirmation');

    // ─────────────────────────────────────
    // Reminders
    // ─────────────────────────────────────

    const reminders = renderReminders({
        reminders: [reminder],
        timezone: 'America/Chicago'
    });

    const reminderJSON = serialize(reminders);

    assert.ok(
        reminders.flags & MessageFlags.Ephemeral
    );

    assert.ok(
        reminderJSON.includes(
            'Finish January graphics'
        )
    );

    assert.ok(
        reminderJSON.includes('America/Chicago')
    );

    pass('Personal reminders');

    const emptyReminders = serialize(
        renderReminders({
            reminders: [],
            timezone: 'America/Chicago'
        })
    );

    assert.ok(
        emptyReminders.includes(
            'You have no scheduled reminders'
        )
    );

    assert.ok(
        !emptyReminders.includes('reminders:select')
    );

    pass('Empty reminder list');

    const manyReminders = Array.from(
        { length: 10 },
        (_, index) => ({
            ...reminder,
            id: String(index + 1),
            task_name: `Reminder task ${index + 1}`
        })
    );

    const reminderPage = serialize(
        renderReminders({
            reminders: manyReminders,
            timezone: 'America/Chicago',
            page: 1
        })
    );

    assert.ok(
        reminderPage.includes('Page 2 of 2')
    );

    assert.ok(
        reminderPage.includes('Reminder task 10')
    );

    pass('Reminder pagination');

    const cancellation = serialize(
        renderReminderCancellation(reminder)
    );

    assert.ok(
        cancellation.includes(
            'reminders:confirm-cancel:100'
        )
    );

    pass('Reminder cancellation confirmation');

    console.log(
        '\nALL 10 FINAL UI CHECKS PASSED.'
    );

} catch (error) {
    console.error(
        'Final UI test failed:',
        error
    );

    process.exitCode = 1;
}