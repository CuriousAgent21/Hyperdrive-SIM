// config/gyro.js - Gyroscope drive mode (phones). All numbers are PLACEHOLDER: tune them on a real phone.
export const GYRO = {
  fullDriveDeg: 25,      // tilt this far forward or back (from where you started) = full speed
  fullSteerDeg: 30,      // turn the phone this far like a steering wheel = full turn
  deadDeg: 4,            // smaller movements than this do nothing
  shakeJolt: 16,         // how sharp a movement must be to count as a shake (m/s2 change)
  shakeCount: 3,         // this many jolts...
  shakeWindowMs: 600,    // ...within this time = one shake (opens or closes the claw)
  shakePauseMs: 900,     // then wait this long before the next shake counts
};
