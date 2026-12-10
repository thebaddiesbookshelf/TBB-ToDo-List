import assert from 'node:assert/strict';

import * as agenda from
    '../src/commands/agenda.js';

import * as task from
    '../src/commands/task.js';

import { config } from '../src/config.js';

try {
    const development =
        config.app.environment !== 'production';

    const agendaData = agenda.data.toJSON();
    const taskData = task.data.toJSON();

    assert.equal(
        agendaData.name,
        development ? 'agenda-test' : 'agenda'
    );

    console.log('PASS: Agenda command name');

    assert.equal(
        taskData.name,
        development ? 'task-test' : 'task'
    );

    console.log('PASS: Task command name');

    assert.deepEqual(
        agendaData.options.map(option => option.name),
        ['browse', 'create', 'post']
    );

    console.log('PASS: Agenda subcommands');

    assert.deepEqual(
        taskData.options.map(option => option.name),
        ['add', 'bulk']
    );

    console.log('PASS: Task subcommands');

    for (const command of [agenda, task]) {
        assert.equal(
            typeof command.execute,
            'function'
        );

        assert.equal(
            typeof command.autocomplete,
            'function'
        );
    }

    console.log('PASS: Command handlers exported');

    const post = agendaData.options.find(
        option => option.name === 'post'
    );

    assert.equal(
        post.options.find(
            option => option.name === 'agenda'
        ).autocomplete,
        true
    );

    console.log('PASS: Agenda autocomplete');

    for (const subcommand of taskData.options) {
        assert.equal(
            subcommand.options.find(
                option => option.name === 'agenda'
            ).autocomplete,
            true
        );
    }

    console.log('PASS: Task autocomplete');

    console.log(
        '\nALL 7 COMMAND CHECKS PASSED.'
    );

} catch (error) {
    console.error(
        'Command check failed:',
        error
    );

    process.exitCode = 1;
}