/** 60% how much of what was sent arrived, 40% how much of that was confirmed. */
export const effectivenessScore = (total: number, delivered: number, confirmed: number) => {
  const deliveredRate = total > 0 ? delivered / total : 1;
  const confirmationRate = delivered > 0 ? Math.min(confirmed / delivered, 1) : 0;
  return Math.round(deliveredRate * 60 + confirmationRate * 40);
};
