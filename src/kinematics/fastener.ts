export const SPLIT_PIN_SHAFT_D = 3.5;
export const SPLIT_PIN_HOST_PLAY = 0.2;
export const SPLIT_PIN_ROTOR_PLAY = 0.5;

export function splitPinBores(shaft = SPLIT_PIN_SHAFT_D, runningClearance?: number) {
  const bore = (play: number) => Math.round((shaft + play) * 1000) / 1000;
  const rotorPlay = runningClearance !== undefined && Number.isFinite(runningClearance) && runningClearance >= 0
    ? runningClearance : SPLIT_PIN_ROTOR_PLAY;
  return { host: bore(SPLIT_PIN_HOST_PLAY), rotor: bore(rotorPlay) };
}
