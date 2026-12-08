// Put this tag in rebate_codes.applicable_to (next to the preset slugs) to take the
// discount off the box's remainder instead of the deposit. 100 % = half a box,
// paid in full with the normal deposit.
export const REMAINDER_REBATE_TAG = 'restbetaling';

export function isRemainderRebate(applicableTo?: string[] | null) {
  return Boolean(applicableTo?.includes(REMAINDER_REBATE_TAG));
}
