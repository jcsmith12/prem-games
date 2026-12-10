/**
 * Points are Bad chooser: fixed rotation (Q2). Void weeks move the rotation
 * on (Q3 default), so week n's chooser is simply order[(n - 1) % length],
 * unless the admin has overridden that week.
 */
export function chooserForWeek(
  order: readonly string[],
  week: number,
  overrides: Readonly<Record<number, string>> = {},
): string {
  if (order.length === 0) throw new Error("Rotation is empty");
  if (!Number.isInteger(week) || week < 1) throw new Error(`Bad week ${week}`);
  return overrides[week] ?? order[(week - 1) % order.length];
}

export const PAB_ROTATION_2026_27 = ["Andrew", "Kai", "James", "Payton", "Rio", "Jace"] as const;
