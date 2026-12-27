import { Easing } from "react-native-reanimated";

// Shared broadcast palette for the game and the development fixture lab.
export const palette = {
  bg: "#080B10",
  inset: "#0D1118",
  panel: "#14191F",
  raised: "#20262F",
  line: "#303943",
  rim: "#55616D",
  silver: "#BFC3C9",
  ink: "#F5F7FA",
  muted: "#9BAAC0",
  accent: "#D4B477",
  goldInset: "#2A2217",
  success: "#7BD9A9",
  local: "#6391C7",
  action: "#31578F",
  localText: "#A8C6F8",
  accentSurface: "#1D3553",
  opponent: "#C38A58",
  opponentText: "#E8B990",
  opponentSurface: "#312923",
  error: "#C95F65",
  errorText: "#F3A5AA",
  fieldRim: "#162C25",
  grass: "#284C39",
  fieldLine: "#769179",
  wicket: "#A18F71",
  crease: "#E8E1C5",
  scrim: "rgba(8, 11, 16, 0.50)",
  backdrop: "rgba(4, 6, 9, 0.83)",
};

export const finishes = {
  graphite: ["#323A44", "#20262E", "#11161D"],
  blue: ["#416797", "#315786", "#203C61"],
  gold: ["#F3DEAE", "#D4B477", "#A78049"],
  selected: ["#2A4666", "#213A57", "#1A2C44"],
  sheet: ["#1B232D", "#171D25", "#14191F"],
  reel: ["#0A0C10", "#293039", "#0A0C10"],
} as const;

export const formatAccents = { test: "#DED1AF", odi: "#A1C2E8", t20i: "#8FCBBC", ipl: "#E1B578" } as const;

export const font = {
  display: "BarlowBold",
  announcement: "BarlowSemiBold",
  body: "InterRegular",
  medium: "InterMedium",
  strong: "InterSemiBold",
};

export const space = { xxs: 3, xs: 6, sm: 10, md: 14, lg: 20, xl: 28, xxl: 40 };
export const radius = { sm: 6, md: 10, lg: 16, xl: 24, pill: 999 };
export const type = { micro: 11, label: 12, body: 14, control: 15, card: 17, section: 22, title: 32, display: 46 };
export const layout = { touch: 44, gutter: 14, gameMax: 520, lobbyMax: 1120, arenaMax: 430 };
export const fieldPortraitAspect = 0.84;

// Contact shadow for overlays only. Default panels and cards are flat.
export const overlayElevation = {
  elevation: 8,
  shadowColor: "#000000",
  shadowOpacity: 0.32,
  shadowRadius: 16,
  shadowOffset: { width: 0, height: 6 },
};

export const playMotion = {
  press: 100,
  reveal: 200,
  sheet: 270,
  placement: 960,
  round: 450,
  spin: 1830,
  reelShine: 380,
  easeOut: Easing.bezier(0.2, 0.72, 0.24, 1),
  reelEase: Easing.bezier(0.36, 0, 0.17, 1),
};
