import {
    SlashCommandBuilder
} from 'discord.js';

import { config } from '../config.js';

import {
    getDirectory
} from '../services/agendas.js';

import {
    addTask,
    addBulkTasks
} from '../services/tasks.js';

import {
    assertBotAccess
} from '../services/permissions.js';

import {
    refreshAgendaPanels
} from '../services/panels.js';

import {
    feedback,
    MessageFlags
} from '../ui/components.js';

const development =
    config.app.environment !== 'production';

export const data = new SlashCommandBuilder()
    .setName(
        development ? 'task-test' : 'task'
    )
    .setDescription(
        'Quickly add tasks to an agenda.'
    )

    .addSubcommand(subcommand =>
        subcommand
            .setName('add')
            .setDescription(
                'Add a new task.'
            )

            .addStringOption(option =>
                option
                    .setName('agenda')
                    .setDescription(
                        'Choose an agenda.'
                    )
                    .setRequired(true)
                    .setAutocomplete(true)
            )

            .addStringOption(option =>
                option
                    .setName('name')
                    .setDescription(
                        'What needs to be done?'
                    )
                    .setRequired(true)
                    .setMaxLength(200)
            )

            .addStringOption(option =>
                option
                    .setName('priority')
                    .setDescription(
                        'Optional task priority.'
                    )
                    .addChoices(
                        {
                            name: 'Low',
                            value: 'low'
                        },
                        {
                            name: 'Normal',
                            value: 'normal'
                        },
                        {
                            name: 'High',
                            value: 'high'
                        },
                        {
                            name: 'Urgent',
                            value: 'urgent'
                        }
                    )
            )

            .addUserOption(option =>
                option
                    .setName('assigned')
                    .setDescription(
                        'Optionally assign this task.'
                    )
            )
    )

    .addSubcommand(subcommand =>
        subcommand
            .setName('bulk')
            .setDescription(
                'Add multiple tasks at once.'
            )

            .addStringOption(option =>
                option
                    .setName('agenda')
                    .setDescription(
                        'Choose an agenda.'
                    )
                    .setRequired(true)
                    .setAutocomplete(true)
            )

            .addStringOption(option =>
                option
                    .setName('tasks')
                    .setDescription(
                        'Enter one task per line.'
                    )
                    .setRequired(true)
                    .setMaxLength(4000)
            )
    );

export async function autocomplete(interaction) {
    await assertBotAccess(interaction);

    const focused = interaction.options
        .getFocused()
        .toLowerCase();

    let agendas = await getDirectory(interaction);

    if (development) {
        const prefix =
            process.env.DEV_AGENDA_PREFIX || '[TEST]';

        agendas = agendas.filter(
            agenda => agenda.name.startsWith(prefix)
        );
    }

    await interaction.respond(
        agendas
            .filter(agenda =>
                agenda.name
                    .toLowerCase()
                    .includes(focused)
            )
            .slice(0, 25)
            .map(agenda => ({
                name: agenda.name.slice(0, 100),
                value: String(agenda.id)
            }))
    );
}

export async function execute(interaction) {
    await interaction.deferReply({
        flags: MessageFlags.Ephemeral
    });

    await assertBotAccess(interaction);

    const subcommand =
        interaction.options.getSubcommand();

    const agendaId =
        interaction.options.getString(
            'agenda',
            true
        );

    let count;

    switch (subcommand) {
        case 'add': {
            await addTask(
                interaction,
                agendaId,
                {
                    name:
                        interaction.options.getString(
                            'name',
                            true
                        ),

                    priority:
                        interaction.options.getString(
                            'priority'
                        ) ?? 'normal',

                    assignedTo:
                        interaction.options.getUser(
                            'assigned'
                        )?.id ?? null
                }
            );

            count = 1;
            break;
        }

        case 'bulk': {
            const created = await addBulkTasks(
                interaction,
                agendaId,
                interaction.options.getString(
                    'tasks',
                    true
                )
            );

            count = created.length;
            break;
        }

        default:
            throw new Error(
                'Unknown task subcommand.'
            );
    }

    const results = await refreshAgendaPanels(
        interaction.client,
        agendaId
    );

    const failed = results.some(
        result => result.status === 'failed'
    );

    return interaction.editReply(
        feedback({
            title: count === 1
                ? 'Task added!'
                : `${count} tasks added!`,

            description: failed
                ? 'Your tasks were saved but a posted agenda could not be refreshed.'
                : 'Your agenda has been updated! ♡',

            type: failed
                ? 'warning'
                : 'success'
        })
    );
}