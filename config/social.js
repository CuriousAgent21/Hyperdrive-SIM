// config/social.js - the Share and Feedback buttons on the Home screen.
export const SHARE = {
  link: 'https://play.hyperdrive-sim.workers.dev',
  message: 'Try HYPERDRIVE, a 2v2 robot game based on NRL 2026. Play it here:',   // the link is added after this
  subject: 'Try this robot game, HYPERDRIVE!',                  // the email subject
};

// Feedback goes into the Google Form "HYPERDRIVE feedback", which fills a Google Sheet.
// These are public addresses of the form, not passwords.
export const FORM = {
  url: 'https://docs.google.com/forms/d/e/1FAIpQLSf1fghivk0WZ-Qzt8HmVi4K2camufZMl13RqbcE9BDI58tN8g/formResponse',
  rating: 'entry.666913388',     // the "Rating" question (1 to 5)
  comment: 'entry.2015390726',   // the "Comment" question
};

// When the pop-ups appear by themselves (always on the Home screen only).
export const WHEN = {
  feedbackAfterMatches: 1,
  shareAfterMatches: 3,
  laterDays: 3,          // wait this long after "Maybe later"
};
