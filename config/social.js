// config/social.js - the Share and Feedback buttons on the Home screen.
export const SHARE = {
  link: 'https://play.hyperdrive-sim.workers.dev',
  message: 'Try HYPERDRIVE, a 2v2 robot game based on NRL 2026. Play it here:',   // the link is added after this
  subject: 'Try this robot game, HYPERDRIVE!',                  // the email subject
};

// Feedback is saved in Supabase (supabase/feedback.sql). Read it there: Table Editor -> feedback.

// When the pop-ups appear by themselves (always on the Home screen only).
export const WHEN = {
  feedbackAfterMatches: 1,
  shareAfterMatches: 3,
  laterDays: 3,          // wait this long after "Maybe later"
};
