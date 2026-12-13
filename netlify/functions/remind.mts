// Sends the household's reminders: birthdays, renewals, car dates and chores.
// Netlify runs this every 15 minutes (scheduled functions only run on the live site).
// What gets sent, and when, is in netlify/shared/reminders.mts; phones turn reminders
// on and choose what they get through /api/push (push.mts).
import type { Config, Context } from '@netlify/functions';
import { runReminders } from '../shared/run-reminders.mts';

export default async (_req: Request, context: Context) => {
  // Scheduled runs are on the published (production) deploy
  const production = !context.deploy?.context || context.deploy.context === 'production';
  const res = await runReminders(new Date(), production, process.env.URL || 'https://shopping-list17.netlify.app');
  console.log(`reminders: ${res.phones} phones, ${res.sent} sent`);
  return new Response(null, { status: 204 });
};

export const config: Config = {
  schedule: '*/15 * * * *',
};
