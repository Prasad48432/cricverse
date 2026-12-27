from statistics import median

PRIMARY_ROLES = ("keeper", "batter", "all_rounder", "bowler")


def batting_position(evidence: dict) -> float | None:
    positions = [position for position in range(1, 13)
                 for _ in range(evidence.get(f"position_{position}", 0))]
    return median(positions) if positions else None


def classify(format_name: str, evidence: dict, career: dict, bat_balls: int, bowl_balls: int) -> dict:
    position = batting_position(evidence)
    if evidence.get("batting_innings", 0) < 3:
        position = batting_position(career) or position
    innings = evidence.get("bowling_innings", 0)
    minimum = {"ipl": 24, "t20i": 24, "odi": 36, "test": 48}[format_name]
    capable = bowl_balls >= minimum and (innings >= 2 or bowl_balls >= 2 * minimum)
    keeping = bool(evidence.get("stumpings")) or (
        bowl_balls < minimum and career.get("stumpings", 0) >= 2
    )
    if keeping:
        primary = "keeper"
    elif capable:
        primary = "all_rounder" if position is not None and position <= 8 and bat_balls >= 18 else "bowler"
    elif bowl_balls > bat_balls and (position is None or position >= 8):
        primary = "bowler"
    else:
        primary = "batter"
    secondary = []
    if position is not None:
        if position <= 2:
            secondary.append("opener")
        elif position <= 6:
            secondary.append("middle")
        elif position <= 8 and format_name != "test":
            secondary.append("finisher")
    return {
        "primary_role": primary, "secondary_roles": secondary,
        "batting_position": position, "can_bowl": capable, "bowling_innings": innings,
        "bowling_style": None, "keeper_eligible": keeping,
    }
