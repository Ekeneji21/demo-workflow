/** The app's clock. It follows real time, or runs faster while the plant simulator is on. */
export const clock = { t: Date.now() };
export const now = () => clock.t;
