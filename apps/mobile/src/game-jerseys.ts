import type { ImageSourcePropType } from "react-native";

import type { Format } from "./game-api";
import { palette } from "./game-design";

const suppliedKits = {
  chennai: require("../assets/cricket-vectors/jerseys/ipl/chennai.png"),
  bangalore: require("../assets/cricket-vectors/jerseys/ipl/bangalore.png"),
  gujarat: require("../assets/cricket-vectors/jerseys/ipl/gujarat.png"),
  punjab: require("../assets/cricket-vectors/jerseys/ipl/punjab.png"),
  delhi: require("../assets/cricket-vectors/jerseys/ipl/delhi.png"),
  mumbai: require("../assets/cricket-vectors/jerseys/ipl/mumbai.png"),
  kolkata: require("../assets/cricket-vectors/jerseys/ipl/kolkata.png"),
  hyderabad: require("../assets/cricket-vectors/jerseys/ipl/hyderabad.png"),
  rajasthan: require("../assets/cricket-vectors/jerseys/ipl/rajasthan.png"),
  deccan: require("../assets/cricket-vectors/jerseys/ipl/deccan.png"),
  lucknow: require("../assets/cricket-vectors/jerseys/ipl/lucknow.png"),
  kochi: require("../assets/cricket-vectors/jerseys/ipl/kochi.png"),
  puneWarriors: require("../assets/cricket-vectors/jerseys/ipl/pune-warriors.png"),
  risingPune: require("../assets/cricket-vectors/jerseys/ipl/rising-pune.png"),
} satisfies Record<string, ImageSourcePropType>;
const teamKits: Partial<Record<string, keyof typeof suppliedKits>> = {
  "chennai super kings": "chennai",
  "royal challengers bangalore": "bangalore",
  "royal challengers bengaluru": "bangalore",
  "gujarat titans": "gujarat",
  "punjab kings": "punjab",
  "kings xi punjab": "punjab",
  "delhi capitals": "delhi",
  "delhi daredevils": "delhi",
  "mumbai indians": "mumbai",
  "kolkata knight riders": "kolkata",
  "sunrisers hyderabad": "hyderabad",
  "rajasthan royals": "rajasthan",
  "deccan chargers": "deccan",
  "deccan chargers hyderabad": "deccan",
  "lucknow super giants": "lucknow",
  "kochi tuskers kerala": "kochi",
  "pune warriors": "puneWarriors",
  "pune warriors india": "puneWarriors",
  "rising pune supergiant": "risingPune",
  "rising pune supergiants": "risingPune",
};
export const defaultKit: ImageSourcePropType = require("../assets/cricket-vectors/jerseys/default-jersey.png");
const kitAccents: Record<keyof typeof suppliedKits, string> = {
  chennai: "#E4BC59", bangalore: "#DB8177", gujarat: "#A6B8DF", punjab: "#D98F93",
  delhi: "#84AFE4", mumbai: "#82B1E3", kolkata: "#BDA4E1", hyderabad: "#E6A578",
  rajasthan: "#E1A3C1", deccan: "#9EACC3", lucknow: "#83C5C6", kochi: "#E8A76F",
  puneWarriors: "#88BFD6", risingPune: "#CA9BC2",
};

type InternationalKit = {
  aliases: readonly string[];
  limited: ImageSourcePropType;
  test?: ImageSourcePropType;
};

const internationalKits = {
  "India": {
    aliases: ["IND"],
    limited: require("../assets/cricket-vectors/jerseys/limited/india-limited.png"),
    test: require("../assets/cricket-vectors/jerseys/test/india-test.png"),
  },
  "Australia": {
    aliases: ["AUS", "AU"],
    limited: require("../assets/cricket-vectors/jerseys/limited/australia-limited.png"),
    test: require("../assets/cricket-vectors/jerseys/test/australia-test.png"),
  },
  "England": {
    aliases: ["ENG"],
    limited: require("../assets/cricket-vectors/jerseys/limited/england-limited.png"),
    test: require("../assets/cricket-vectors/jerseys/test/england-test.png"),
  },
  "New Zealand": {
    aliases: ["NZ", "NZL"],
    limited: require("../assets/cricket-vectors/jerseys/limited/new-zealand-limited.png"),
    test: require("../assets/cricket-vectors/jerseys/test/new-zealand-test.png"),
  },
  "South Africa": {
    aliases: ["SA", "RSA", "ZAF"],
    limited: require("../assets/cricket-vectors/jerseys/limited/south-africa-limited.png"),
    test: require("../assets/cricket-vectors/jerseys/test/south-africa-test.png"),
  },
  "West Indies": {
    aliases: ["WI", "Windies", "The West Indies"],
    limited: require("../assets/cricket-vectors/jerseys/limited/west-indies-limited.png"),
    test: require("../assets/cricket-vectors/jerseys/test/west-indies-test.png"),
  },
  "Sri Lanka": {
    aliases: ["SL", "LKA"],
    limited: require("../assets/cricket-vectors/jerseys/limited/sri-lanka-limited.png"),
    test: require("../assets/cricket-vectors/jerseys/test/sri-lanka-test.png"),
  },
  "Pakistan": {
    aliases: ["PAK"],
    limited: require("../assets/cricket-vectors/jerseys/limited/pakistan-limited.png"),
    test: require("../assets/cricket-vectors/jerseys/test/pakistan-test.png"),
  },
  "Bangladesh": {
    aliases: ["BAN", "BD", "BGD"],
    limited: require("../assets/cricket-vectors/jerseys/limited/bangladesh-limited.png"),
    test: require("../assets/cricket-vectors/jerseys/test/bangladesh-test.png"),
  },
  "Afghanistan": {
    aliases: ["AFG"],
    limited: require("../assets/cricket-vectors/jerseys/limited/afghanistan-limited.png"),
    test: require("../assets/cricket-vectors/jerseys/test/afghanistan-test.png"),
  },
  "Zimbabwe": {
    aliases: ["ZIM"],
    limited: require("../assets/cricket-vectors/jerseys/limited/zimbabwe-limited.png"),
    test: require("../assets/cricket-vectors/jerseys/test/zimbabwe-test.png"),
  },
  "Ireland": {
    aliases: ["IRE", "IRL"],
    limited: require("../assets/cricket-vectors/jerseys/limited/ireland-limited.png"),
    test: require("../assets/cricket-vectors/jerseys/test/ireland-test.png"),
  },
  "Scotland": {
    aliases: ["SCO"],
    limited: require("../assets/cricket-vectors/jerseys/limited/scotland-limited.png"),
  },
  "Netherlands": {
    aliases: ["NED", "The Netherlands", "Holland", "NL"],
    limited: require("../assets/cricket-vectors/jerseys/limited/netherlands-limited.png"),
  },
  "Nepal": {
    aliases: ["NEP"],
    limited: require("../assets/cricket-vectors/jerseys/limited/nepal-limited.png"),
  },
  "United States": {
    aliases: ["USA", "US", "United States of America", "The United States", "The United States of America"],
    limited: require("../assets/cricket-vectors/jerseys/limited/united-states-limited.png"),
  },
  "Namibia": {
    aliases: ["NAM"],
    limited: require("../assets/cricket-vectors/jerseys/limited/namibia-limited.png"),
  },
  "United Arab Emirates": {
    aliases: ["UAE", "The United Arab Emirates"],
    limited: require("../assets/cricket-vectors/jerseys/limited/united-arab-emirates-limited.png"),
  },
  "Oman": {
    aliases: ["OMA", "OMN"],
    limited: require("../assets/cricket-vectors/jerseys/limited/oman-limited.png"),
  },
  "Canada": {
    aliases: ["CAN", "CA"],
    limited: require("../assets/cricket-vectors/jerseys/limited/canada-limited.png"),
  },
} satisfies Record<string, InternationalKit>;

function normalizeCountry(team: string) {
  return team.toLowerCase().replace(/[^a-z0-9]/g, "");
}

const kitsByCountry = new Map<string, InternationalKit>(
  Object.entries(internationalKits).flatMap(([team, kit]) =>
    [team, ...kit.aliases].map((name) => [normalizeCountry(name), kit] as const),
  ),
);

function franchiseKey(team: string) {
  const name = team.trim().toLowerCase();
  return Object.hasOwn(teamKits, name) ? teamKits[name] : undefined;
}

export function kitAccent(team: string, format: Format) {
  const key = format === "ipl" ? franchiseKey(team) : undefined;
  if (key) return kitAccents[key];
  return format === "t20i" && kitsByCountry.get(normalizeCountry(team)) === internationalKits.India
    ? palette.localText : palette.silver;
}

export function resolveKit(team: string | undefined, format: Format): ImageSourcePropType | undefined {
  if (!team) return undefined;
  if (format === "ipl") {
    const key = franchiseKey(team);
    return key ? suppliedKits[key] : undefined;
  }
  const kit = kitsByCountry.get(normalizeCountry(team));
  return format === "test" ? kit?.test : kit?.limited;
}
