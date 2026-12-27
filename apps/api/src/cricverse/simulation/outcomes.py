from dataclasses import dataclass
from typing import Literal

Phase = Literal["powerplay", "middle", "death"]
PHASES: tuple[Phase, ...] = ("powerplay", "middle", "death")


@dataclass(frozen=True)
class Outcome:
    code: str
    bat_runs: int = 0
    extras: int = 0
    extra_kind: str | None = None
    wicket: str | None = None

    @property
    def legal(self) -> bool:
        return self.extra_kind not in ("wide", "no_ball")

    @property
    def completed_runs(self) -> int:
        automatic = int(self.extra_kind in ("wide", "no_ball"))
        return self.bat_runs + self.extras - automatic

    @property
    def bowler_runs(self) -> int:
        return self.bat_runs + (self.extras if self.extra_kind in ("wide", "no_ball") else 0)


OUTCOMES = (
    *(Outcome(f"bat_{runs}", bat_runs=runs) for runs in range(7)),
    Outcome("wicket", wicket="bowler"),
    Outcome("run_out", wicket="run_out"),
    *(Outcome(f"wide_{runs}", extras=runs, extra_kind="wide") for runs in range(1, 6)),
    *(Outcome(f"no_ball_{runs}", runs, 1, "no_ball") for runs in range(7)),
    *(Outcome(f"bye_{runs}", extras=runs, extra_kind="bye") for runs in range(1, 5)),
    *(Outcome(f"leg_bye_{runs}", extras=runs, extra_kind="leg_bye") for runs in range(1, 5)),
)
OUTCOME_INDEX = {outcome.code: i for i, outcome in enumerate(OUTCOMES)}
BATTER_BOWLER_OUTCOMES = tuple(
    index for index, outcome in enumerate(OUTCOMES) if outcome.code.startswith("bat_") or outcome.code == "wicket"
)


def phase_for(format_name: str, over: int) -> Phase:
    if format_name == "test":
        return "middle"
    powerplay, death = (10, 40) if format_name == "odi" else (6, 16)
    if over < powerplay:
        return "powerplay"
    return "death" if over >= death else "middle"
