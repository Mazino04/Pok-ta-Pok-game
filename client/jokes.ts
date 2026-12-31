// What makes people laugh between two points. Only for show: the server knows nothing about it, and no joke ever touches the ball.

/** One scene is a quiet one, so that the others stay a surprise. There must be a prime number of them, or gagAt would miss some. */
export const GAGS = ['chase', 'coconut', 'selfie', 'rodeo', 'trip', 'moonwalk', null] as const;
export type Gag = NonNullable<(typeof GAGS)[number]>;

/** The scene after a point. Everyone in the match has the same seed, so everyone sees the same one; none comes back before all have been. */
export const gagAt = (seed: number, points: number) => GAGS[(seed + points * (1 + (seed % (GAGS.length - 1)))) % GAGS.length];

export const CAPTIONS: Record<Gag, string> = {
  chase: 'Catch that chicken!', coconut: 'Coconut delivery!', selfie: 'Say cheese!', rodeo: 'Mountain cow express!', trip: 'Dropped my phone!', moonwalk: 'Smooth connection',
};

const WON = ['Full bars!', 'They lost signal!', 'Message delivered!', 'Unlimited skills!'], LOST = ['Dropped call!', 'No signal!', 'Buffering…', 'Low battery!'];
export const pointLine = (won: boolean, seed: number, points: number) => (won ? WON : LOST)[(seed + points) % 4];
export const endLine = (won: boolean) => (won ? 'Full bars for you!' : 'Low battery? Recharge and go again.');
