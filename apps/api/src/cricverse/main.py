import asyncio
import os
from contextlib import asynccontextmanager, suppress
from dataclasses import dataclass
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .data.catalog import load_catalog
from .draft_api import DraftRooms, router as draft_router
from .draft_catalog import DraftCatalog
from .economy_api import router as economy_router
from .local_store import LocalDraftStore
from .online_api import router as online_router, turn_clock
from .online_store import OnlineStore
from .practice import FixtureRequest, PracticeCatalog
from .simulation.ipl import Match, RULES_VERSION


@dataclass(frozen=True)
class PracticeResult:
    catalog_version: str
    players: dict[str, str]
    match: Match


def create_app(
    catalog_path: Path | None = None, draft_catalog_dir: Path | None = None, draft_store: Path | None = None,
    online_dsn: str | None = None, *, dev_power_grants: bool = False,
) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        ipl_data = load_catalog(catalog_path) if catalog_path and catalog_path.is_file() else None
        app.state.catalog = PracticeCatalog(ipl_data) if ipl_data else None
        catalogs = {}
        if draft_catalog_dir:
            for name in ("test", "odi", "t20i", "ipl"):
                path = draft_catalog_dir / f"{name}.json"
                if path.is_file():
                    data = ipl_data if name == "ipl" and path == catalog_path else load_catalog(path)
                    if data["format"] != name:
                        raise ValueError(f"{path} contains a different format")
                    catalogs[name] = DraftCatalog(data)
        versions = {}
        if draft_catalog_dir:
            for path in (draft_catalog_dir / "versions").glob("*.json"):
                data = load_catalog(path)
                versions[data["version"]] = DraftCatalog(data)
        app.state.drafts = DraftRooms(catalogs, LocalDraftStore(draft_store) if draft_store else None, versions)
        app.state.online = OnlineStore(
            online_dsn, {**catalogs, **versions}, dev_power_grants=dev_power_grants,
        ) if online_dsn else None
        clock = asyncio.create_task(turn_clock(app.state.online)) if app.state.online else None
        try:
            yield
        finally:
            if clock:
                clock.cancel()
                with suppress(asyncio.CancelledError):
                    await clock

    app = FastAPI(title="CRICVERSE", version="0.1.0", lifespan=lifespan)
    app.include_router(draft_router)
    app.include_router(online_router)
    app.include_router(economy_router)
    origins = os.getenv("CRICVERSE_WEB_ORIGINS", "http://localhost:8081,http://127.0.0.1:8081").split(",")
    app.add_middleware(
        CORSMiddleware, allow_origins=[origin.strip() for origin in origins],
        allow_methods=["GET", "POST", "PUT", "DELETE"], allow_headers=["Content-Type", "Authorization"],
    )

    @app.exception_handler(RequestValidationError)
    async def validation(request: Request, error: RequestValidationError):
        if request.url.path in ("/v1/accounts", "/v1/sessions", "/v1/guests/me/email"):
            return JSONResponse({"detail": "Check your sign-in details. Passwords must be 12 to 128 characters."}, status_code=422)
        return await request_validation_exception_handler(request, error)

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok", "ipl_rules_version": RULES_VERSION}

    @app.get("/v1/ipl/catalog")
    def catalog(request: Request) -> dict:
        data: PracticeCatalog | None = request.app.state.catalog
        return {
            "version": data.version if data else None,
            "source": data.source if data else None,
            "seasons": data.seasons if data else [],
        }

    @app.post("/v1/ipl/practice", response_model=PracticeResult)
    def practice(fixture: FixtureRequest, request: Request) -> PracticeResult:
        data: PracticeCatalog | None = request.app.state.catalog
        if data is None:
            raise HTTPException(503, "An IPL catalog is required for practice")
        try:
            match, players = data.play(fixture)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
        return PracticeResult(data.version, players, match)

    return app


catalog_setting = os.getenv("CRICVERSE_CATALOG", "data/ipl.json")
draft_setting = os.getenv("CRICVERSE_CATALOG_DIR", str(Path(catalog_setting).parent))
draft_state = os.getenv("CRICVERSE_DRAFT_STATE", str(Path(draft_setting) / "drafts.sqlite"))
app = create_app(
    Path(catalog_setting), Path(draft_setting), Path(draft_state), os.getenv("DATABASE_URL"),
    dev_power_grants=os.getenv("CRICVERSE_DEV_POWER_GRANTS") == "1",
)
