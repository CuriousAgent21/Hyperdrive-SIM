// config/training.js - secure training mode (the More button). The database side is supabase/training.sql.
// These are recording settings, not physics.
export const TRAINING = {
  sampleHz: 10,          // how many times a second the robots are noted down
  ringsEverySeconds: 1,  // how often the places of all CORE are noted down
  keepUnsent: 3,         // matches kept on the device if the upload fails (tried again next time)
};
