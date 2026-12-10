import { SlashCommandBuilder } from 'discord.js';

import { config } from '../config.js';

import {
    assertBotAccess
} from '../services/permissions.js';

import {
    getMyReminders,
    getMyTimezone,
    setMyTimezone,
    cancelMyReminder
} from '../services/reminders.js';

import {
    renderReminders
} from '../ui/reminders.js';

import {
    feedback,
    MessageFlags
} from '../ui/components.js';

const development =
    config.app.environment !== 'production';

export const data = new SlashCommandBuilder()
    .setName(
        development ? 'reminders-test' : 'reminders'
    )
    .setDescription(
        'Manage your personal task reminders.'
    )

    .addSubcommand(subcommand =>
        subcommand
            .setName('list')
            .setDescription(
                'View your scheduled reminders.'
            )
    )

    .addSubcommand(subcommand =>
        subcommand
            .setName('timezone')
            .setDescription(
                'Set your personal timezone.'
            )

            .addStringOption(option =>
                option
                    .setName('zone')
                    .setDescription(
                        'Your timezone.'
                    )
                    .setRequired(true)
                    .addChoices(
                        {
                            name: 'Eastern Time',
                            value: 'America/New_York'
                        },
                        {
                            name: 'Central Time',
                            value: 'America/Chicago'
                        },
                        {
                            name: 'Mountain Time',
                            value: 'America/Denver'
                        },
                        {
                            name: 'Pacific Time',
                            value: 'America/Los_Angeles'
                        },
                        {
                            name: 'Arizona',
                            value: 'America/Phoenix'
                        },
                        {
                            name: 'Alaska',
                            value: 'America/Anchorage'
                        },
                        {
                            name: 'Hawaii',
                            value: 'Pacific/Honolulu'
                        },
                        {
                            name: 'United Kingdom',
                            value: 'Europe/London'
                        },
                        {
                            name: 'Central Europe',
                            value: 'Europe/Paris'
                        },
                        {
                            name: 'India',
                            value: 'Asia/Kolkata'
                        },
                        {
                            name: 'Philippines',
                            value: 'Asia/Manila'
                        },
                        {
                            name: 'Australian Eastern',
                            value: 'Australia/Sydney'
                        },
                        {
                            name: 'New Zealand',
                            value: 'Pacific/Auckland'
                        },
                        {
                            name: 'UTC',
                            value: 'UTC'
                        }
                    )
            )
    )

    .addSubcommand(subcommand =>
        subcommand
            .setName('cancel')
            .setDescription(
                'Cancel a scheduled reminder.'
            )

            .addStringOption(option =>
                option
                    .setName('reminder')
                    .setDescription(
                        'Choose a reminder to cancel.'
                    )
                    .setRequired(true)
                    .setAutocomplete(true)
            )
    );

export async function autocomplete(interaction) {
    await assertBotAccess(interaction);

    const focused = interaction.options
        .getFocused()
        .toLowerCase();

    const reminders = await getMyReminders(
        interaction
    );

    const matches = reminders
        .filter(reminder =>
            reminder.task_name
                .toLowerCase()
                .includes(focused)
        )
        .slice(0, 25)
        .map(reminder => ({
            name: `${reminder.task_name} — ${reminder.agenda_name}`
                .slice(0, 100),

            value: String(reminder.id)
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
        case 'list': {
            const [reminders, timezone] =
                await Promise.all([
                    getMyReminders(interaction),
                    getMyTimezone(interaction)
                ]);

            return interaction.editReply(
                renderReminders({
                    reminders,
                    timezone
                })
            );
        }

        case 'timezone': {
            const timezone =
                interaction.options.getString(
                    'zone',
                    true
                );

            await setMyTimezone(
                interaction,
                timezone
            );

            return interaction.editReply(
                feedback({
                    title: 'Timezone updated!',
                    description:
                        `Your reminders will now be scheduled using \`${timezone}\`.`,
                    type: 'success'
                })
            );
        }

        case 'cancel': {
            const reminderId =
                interaction.options.getString(
                    'reminder',
                    true
                );

            await cancelMyReminder(
                interaction,
                reminderId
            );

            return interaction.editReply(
                feedback({
                    title: 'Reminder cancelled!',
                    description:
                        'Your task has not been affected.',
                    type: 'success'
                })
            );
        }

        default:
            throw new Error(
                'Unknown reminders subcommand.'
            );
    }
}