import {
    SlashCommandBuilder
} from 'discord.js';

import { config } from '../config.js';

import {
    getDirectory,
    createAgenda
} from '../services/agendas.js';

import {
    assertBotAccess,
    assertAgendaAccess
} from '../services/permissions.js';

import {
    publishAgendaPanel
} from '../services/panels.js';

import {
    renderDirectory
} from '../ui/directory.js';

import {
    feedback,
    MessageFlags
} from '../ui/components.js';

const development =
    config.app.environment !== 'production';

export const data = new SlashCommandBuilder()
    .setName(
        development ? 'agenda-test' : 'agenda'
    )
    .setDescription(
        'Organize your tasks with Baddie Agenda.'
    )

    .addSubcommand(subcommand =>
        subcommand
            .setName('browse')
            .setDescription(
                'Browse available agendas.'
            )
    )

    .addSubcommand(subcommand =>
        subcommand
            .setName('create')
            .setDescription(
                'Create a new agenda.'
            )

            .addStringOption(option =>
                option
                    .setName('name')
                    .setDescription(
                        'Name of your agenda.'
                    )
                    .setRequired(true)
                    .setMaxLength(100)
            )

            .addStringOption(option =>
                option
                    .setName('description')
                    .setDescription(
                        'An optional agenda description.'
                    )
                    .setMaxLength(300)
            )

            .addStringOption(option =>
                option
                    .setName('color')
                    .setDescription(
                        'Optional hex color, e.g. #E8B5CA.'
                    )
                    .setMaxLength(7)
            )
    )

    .addSubcommand(subcommand =>
        subcommand
            .setName('post')
            .setDescription(
                'Post an existing agenda in this channel.'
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
    );

function developmentName(name) {
    if (!development) {
        return name;
    }

    const prefix =
        process.env.DEV_AGENDA_PREFIX || '[TEST]';

    return name.startsWith(prefix)
        ? name
        : `${prefix} ${name}`;
}

async function availableAgendas(interaction) {
    const agendas = await getDirectory(interaction);

    if (!development) {
        return agendas;
    }

    const prefix =
        process.env.DEV_AGENDA_PREFIX || '[TEST]';

    return agendas.filter(
        agenda => agenda.name.startsWith(prefix)
    );
}

export async function autocomplete(interaction) {
    await assertBotAccess(interaction);

    const focused = interaction.options
        .getFocused()
        .toLowerCase();

    const agendas = await availableAgendas(
        interaction
    );

    const matches = agendas
        .filter(agenda =>
            agenda.name.toLowerCase().includes(focused)
        )
        .slice(0, 25)
        .map(agenda => ({
            name: agenda.name.slice(0, 100),
            value: String(agenda.id)
        }));

    await interaction.respond(matches);
}

export async function execute(interaction) {
    await interaction.deferReply({
        flags: MessageFlags.Ephemeral
    });

    await assertBotAccess(interaction);

    const subcommand =
        interaction.options.getSubcommand();

    switch (subcommand) {
        case 'browse': {
            const agendas = await availableAgendas(
                interaction
            );

            return interaction.editReply(
                renderDirectory(agendas)
            );
        }

        case 'create': {
            const agenda = await createAgenda(
                interaction,
                {
                    name: developmentName(
                        interaction.options.getString(
                            'name',
                            true
                        )
                    ),

                    description:
                        interaction.options.getString(
                            'description'
                        ),

                    color:
                        interaction.options.getString(
                            'color'
                        ) ?? undefined
                }
            );

            await publishAgendaPanel(
                interaction.channel,
                agenda.id
            );

            return interaction.editReply(
                feedback({
                    title: 'Agenda created!',
                    description:
                        'Your new agenda has been posted. ♡',
                    type: 'success'
                })
            );
        }

        case 'post': {
            const agendaId =
                interaction.options.getString(
                    'agenda',
                    true
                );

            await assertAgendaAccess(
                interaction,
                agendaId
            );

            await publishAgendaPanel(
                interaction.channel,
                agendaId
            );

            return interaction.editReply(
                feedback({
                    title: 'Agenda posted!',
                    description:
                        'Your agenda is ready to use.',
                    type: 'success'
                })
            );
        }

        default:
            throw new Error(
                'Unknown agenda subcommand.'
            );
    }
}