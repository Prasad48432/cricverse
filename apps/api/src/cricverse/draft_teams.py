TEST_COUNTRIES = frozenset({
    "afghanistan", "australia", "bangladesh", "england", "india", "ireland",
    "new zealand", "pakistan", "south africa", "sri lanka", "west indies", "zimbabwe",
})
LIMITED_OVERS_COUNTRIES = TEST_COUNTRIES | {
    "canada", "namibia", "nepal", "netherlands", "oman", "scotland",
    "united arab emirates", "united states",
}

# Formats absent from this configuration retain all their observed pools.
COUNTRIES_BY_FORMAT = {
    "test": TEST_COUNTRIES,
    "odi": LIMITED_OVERS_COUNTRIES,
    "t20i": LIMITED_OVERS_COUNTRIES,
}

COUNTRY_ALIASES = {
    "the netherlands": "netherlands",
    "the united arab emirates": "united arab emirates",
    "the united states": "united states",
    "united states of america": "united states",
    "the united states of america": "united states",
    "the west indies": "west indies",
}


def country_key(team: str) -> str:
    name = " ".join(team.casefold().replace("-", " ").split())
    return COUNTRY_ALIASES.get(name, name)
