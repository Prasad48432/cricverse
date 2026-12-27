import { playerPrimaryRole } from "./game-api";
import type { Card, Draft, PrimaryRole, Role } from "./game-api";
import { fieldPortraitAspect } from "./game-design";

const rows = [
  { id: "bowlers", roles: ["bowler"], y: 0.184 },
  { id: "all-rounders", roles: ["all_rounder"], y: 0.304 },
  { id: "batters", roles: ["opener", "middle", "keeper"], y: 0.424 },
] as const satisfies readonly { id: string; roles: readonly Role[]; y: number }[];

const rowByRole: Record<PrimaryRole, (typeof rows)[number]["id"]> = {
  bowler: "bowlers", all_rounder: "all-rounders", batter: "batters", keeper: "batters",
};

const rosterSize = 11;
export const shirtLabelHeight = 14;
export const dividerHeight = 16;
// Inset from the grass boundary in the stadium artwork.
const turf = { radiusX: 0.45, radiusY: 0.433 };

export function layoutDraftFormation(
  draft: Pick<Draft, "mode" | "requirements" | "composition">,
  squad: readonly Card[],
  width: number,
  height: number,
  upper: boolean,
) {
  let vacancies = Math.max(0, rosterSize - squad.length);
  const formation = rows.map((row) => {
    const cards = squad.filter((card) => rowByRole[playerPrimaryRole(card)] === row.id);
    const assigned = row.roles.flatMap((role) => Array.from({
      length: Math.max(0, draft.requirements[role] - squad.filter((card) => card.role === role).length),
    }, () => role));
    const preferred = row.roles.reduce((count, role) => count + draft.requirements[role], 0);
    return { ...row, cards, assigned, preferred, placeholders: [] as (Role | null)[] };
  });

  if (draft.mode === "roles") {
    for (const row of formation) {
      row.placeholders.push(...row.assigned.slice(0, vacancies));
      vacancies -= row.placeholders.length;
    }
  }

  const limits = draft.composition?.limits;
  const minimums = limits ? [limits.bowler[0], limits.all_rounder[0], limits.batter[0] + limits.keeper[0]] : [0, 0, 0];
  for (const targets of [minimums, formation.map((row) => row.preferred)]) {
    formation.forEach((row, index) => {
      const count = Math.min(vacancies, Math.max(0, (targets[index] ?? 0) - row.cards.length - row.placeholders.length));
      row.placeholders.push(...Array<null>(count).fill(null));
      vacancies -= count;
    });
  }

  const rowGap = (rows[1].y - rows[0].y) * height;
  const centerGap = (1 - 2 * rows[2].y) * height;
  const slotHeight = Math.floor(Math.min(rowGap - 2, centerGap - dividerHeight));

  return formation.map((row) => {
    const count = row.cards.length + row.placeholders.length;
    const edgeY = (0.5 - row.y + slotHeight / (2 * height)) / turf.radiusY;
    const halfWidth = turf.radiusX * width * Math.sqrt(Math.max(0, 1 - edgeY ** 2));
    const gap = Math.min(3, width * 0.008, halfWidth / Math.max(1, count));
    const slotWidth = Math.min(58, (2 * halfWidth - (Math.max(1, count) - 1) * gap) / Math.max(1, count));
    const portraitSize = Math.min((slotHeight - shirtLabelHeight) * fieldPortraitAspect, slotWidth - 2);
    const centerY = (upper ? row.y : 1 - row.y) * height;
    const left = width / 2 - (count * slotWidth + (count - 1) * gap) / 2;

    return {
      id: row.id,
      portraitSize,
      slots: Array.from({ length: count }, (_, index) => ({
        card: row.cards[index],
        emptyRole: row.placeholders[index - row.cards.length],
        box: { left: left + (slotWidth + gap) * index, top: centerY - slotHeight / 2, width: slotWidth, height: slotHeight },
      })),
    };
  });
}
