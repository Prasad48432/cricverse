import os
from base64 import b64decode
from dataclasses import dataclass, field
from functools import lru_cache
from json import load
from secrets import compare_digest
from time import monotonic
from typing import Annotated, Literal
from urllib.parse import parse_qsl
from urllib.request import urlopen
from uuid import UUID, uuid4

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import APIRouter, Header, Request, Response
from pydantic import Field

from .draft import POWERS
from .online_api import ActionID, Guest, Store, Strict
from .online_store import fail

router = APIRouter(prefix="/v1/economy")
Power = Literal["reroll", "double", "prime", "swap"]
Placement = Literal["home", "post_match"]
POWER_PRICES = {"reroll": 150, "double": 250, "prime": 300, "swap": 200}
AD_REWARDS = {"home": 25, "post_match": 50}
DAILY_AD_LIMIT = 5


@dataclass(frozen=True)
class Product:
    title: str
    coins: int = 0
    powers: dict[str, int] = field(default_factory=dict)


PRODUCTS = {
    "cricverse_starter": Product("Starter bundle", 2000, dict.fromkeys(POWERS, 2)),
    "cricverse_draft_bundle": Product("Draft bundle", 500, dict.fromkeys(POWERS, 1)),
    "cricverse_coins_500": Product("500 Shop Coins", 500),
    "cricverse_coins_2000": Product("2,000 Shop Coins", 2000),
    "cricverse_reroll": Product("Reroll", powers={"reroll": 1}),
    "cricverse_double": Product("Double Pick", powers={"double": 1}),
    "cricverse_prime": Product("Prime Time", powers={"prime": 1}),
    "cricverse_swap": Product("Player Swap", powers={"swap": 1}),
}


class Exchange(ActionID):
    power: Power


class AdRequest(Strict):
    placement: Placement
    match_id: str | None = Field(default=None, max_length=80)
    platform: Literal["android", "ios"]


def setting_list(name: str) -> set[str]:
    return {entry.strip() for entry in os.getenv(name, "").split(",") if entry.strip()}


def ad_unit(platform: str, placement: str) -> str:
    return os.getenv(f"CRICVERSE_ADMOB_{platform.upper()}_{placement.upper()}", "").strip()


@router.get("/catalog")
def catalog(guest: Guest):
    return {
        "products": [{"id": key, "title": product.title, "coins": product.coins, "powers": product.powers}
                     for key, product in PRODUCTS.items()],
        "purchases_enabled": bool(os.getenv("CRICVERSE_REVENUECAT_AUTH") and setting_list("CRICVERSE_REVENUECAT_APPS")),
        "power_prices": POWER_PRICES,
        "ads": {platform: {placement: coins for placement, coins in AD_REWARDS.items() if ad_unit(platform, placement)}
                for platform in ("android", "ios")},
    }


@router.post("/exchange")
def exchange(command: Exchange, store: Store, guest: Guest):
    price = POWER_PRICES[command.power]

    def perform(db):
        store.lock_wallet(db, guest)
        if store.wallet_balance(db, guest)["shop_coins"] < price:
            fail(409, "You need more Shop Coins for this power.")
        store.coin_entry(db, guest, "power_exchange", command.action_id, -price)
        store.change_power(db, guest, command.power, 1, "purchase", command.action_id)
        return {"quantities": store.balances(db, guest), "wallet": store.wallet_balance(db, guest)}

    return store.transaction(guest, command.action_id, "shop_exchange", {"power": command.power}, perform)


@router.post("/revenuecat")
def revenuecat(payload: dict, store: Store, authorization: Annotated[str | None, Header()] = None):
    expected = os.getenv("CRICVERSE_REVENUECAT_AUTH")
    if not expected or not compare_digest((authorization or "").encode(), expected.encode()):
        fail(401, "Invalid purchase notification credentials.")
    event = payload.get("event")
    if not isinstance(event, dict):
        fail(422, "Missing purchase event.")
    kind = event.get("type")
    if kind not in ("NON_RENEWING_PURCHASE", "CANCELLATION"):
        return {"accepted": False}
    store_name, app, environment = (event.get(name, "") for name in ("store", "app_id", "environment"))
    allowed_environment = os.getenv("CRICVERSE_REVENUECAT_ENVIRONMENT", "PRODUCTION")
    if (store_name not in ("APP_STORE", "PLAY_STORE", "RC_BILLING", "TEST_STORE")
            or environment != allowed_environment or f"{store_name}:{app}" not in setting_list("CRICVERSE_REVENUECAT_APPS")):
        return {"accepted": False}
    product_id, transaction_id = event.get("product_id"), event.get("transaction_id")
    if not isinstance(product_id, str):
        return {"accepted": False}
    if not isinstance(transaction_id, str) or not 1 <= len(transaction_id) <= 255:
        fail(422, "Missing store transaction ID.")
    product = PRODUCTS.get(product_id)
    refund = kind == "CANCELLATION"
    if product is None and not refund:
        return {"accepted": False}
    key = (store_name, environment, transaction_id)
    with store.connect() as db:
        db.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 3))", (":".join(key),))
        existing = db.execute(
            """SELECT guest_id,product_id,grant_id,refunded FROM store_purchases
               WHERE store=%s AND environment=%s AND transaction_id=%s""", key,
        ).fetchone()
        if existing:
            if existing["product_id"] != product_id:
                fail(409, "Purchase product changed for this transaction.")
            if not refund or existing["refunded"]:
                return {"accepted": True}
            guest, grant = existing["guest_id"], uuid4()
            store.lock_wallet(db, guest)
            coins = db.execute(
                "SELECT delta FROM coin_ledger WHERE guest_id=%s AND reason='shop_purchase' AND source_id=%s",
                (guest, str(existing["grant_id"])),
            ).fetchone()
            if coins:
                store.coin_entry(db, guest, "shop_refund", existing["grant_id"], -coins["delta"])
            powers = db.execute(
                """SELECT power,delta FROM power_ledger WHERE guest_id=%s AND action_id=%s AND reason='purchase'
                   ORDER BY power""", (guest, existing["grant_id"]),
            ).fetchall()
            for entry in powers:
                power = entry["power"]
                available = db.execute("SELECT quantity FROM power_inventory WHERE guest_id=%s AND power=%s FOR UPDATE",
                                       (guest, power)).fetchone()["quantity"]
                if available:
                    store.change_power(db, guest, power, -min(entry["delta"], available), "refund", grant)
            db.execute("UPDATE store_purchases SET refunded=true WHERE store=%s AND environment=%s AND transaction_id=%s", key)
        else:
            if product is None:
                return {"accepted": False}
            try:
                guest = UUID(event["app_user_id"])
            except (KeyError, ValueError, TypeError, AttributeError):
                fail(422, "A purchase must identify a CRICVERSE account.")
            account = db.execute(
                "SELECT 1 FROM guests WHERE id=%s AND (username IS NOT NULL OR email IS NOT NULL)", (guest,),
            ).fetchone()
            if account is None:
                fail(422, "Purchase account unavailable.")
            grant = uuid4()
            store.lock_wallet(db, guest)
            db.execute(
                """INSERT INTO store_purchases (store,environment,transaction_id,guest_id,product_id,grant_id,refunded)
                   VALUES (%s,%s,%s,%s,%s,%s,%s)""", (*key, guest, product_id, grant, refund),
            )
            if not refund:
                if product.coins:
                    store.coin_entry(db, guest, "shop_purchase", grant, product.coins)
                for power, quantity in sorted(product.powers.items()):
                    store.change_power(db, guest, power, quantity, "purchase", grant)
    return {"accepted": True}


@router.post("/ads/claims")
def new_ad_claim(command: AdRequest, store: Store, guest: Guest):
    unit = ad_unit(command.platform, command.placement)
    if not unit:
        fail(503, "Rewarded videos are unavailable.")
    match = command.match_id
    if (command.placement == "post_match") != bool(match):
        fail(422, "Select a completed match for this reward.")
    with store.connect() as db:
        store.lock_wallet(db, guest)
        if match:
            eligible = db.execute(
                """SELECT 1 FROM account_drafts WHERE guest_id=%s AND id=%s AND state->'result' IS NOT NULL
                          AND state->'result' <> 'null'::jsonb
                   UNION ALL
                   SELECT 1 FROM rewards JOIN results ON id=match_id WHERE guest_id=%s AND match_id=%s
                            AND payload ? 'match'""", (guest, match, guest, match),
            ).fetchone()
            if not eligible:
                fail(404, "Completed match unavailable.")
            if db.execute("""SELECT 1 FROM rewarded_ad_claims WHERE guest_id=%s AND match_id=%s
                             AND transaction_id IS NOT NULL""", (guest, match)).fetchone():
                fail(409, "You already collected this match reward.")
        counts = db.execute(
            """SELECT count(*) FILTER (WHERE transaction_id IS NOT NULL AND created_at>=date_trunc('day',now(),'UTC')) AS paid,
                      count(*) FILTER (WHERE transaction_id IS NULL AND created_at>now()-interval '2 minutes') AS pending
               FROM rewarded_ad_claims WHERE guest_id=%s AND created_at>=now()-interval '1 day'""", (guest,),
        ).fetchone()
        if counts["paid"] >= DAILY_AD_LIMIT:
            fail(429, "Daily video rewards collected. Come back tomorrow.")
        if counts["pending"]:
            fail(429, "A video reward is already pending. Try again in two minutes.")
        claim, coins = uuid4(), AD_REWARDS[command.placement]
        db.execute("""INSERT INTO rewarded_ad_claims (id,guest_id,placement,match_id,ad_unit,coins)
                      VALUES (%s,%s,%s,%s,%s,%s)""", (claim, guest, command.placement, match, unit, coins))
        return {"id": str(claim), "ad_unit": unit}


@router.get("/ads/claims/{claim}")
def read_ad_claim(claim: UUID, store: Store, guest: Guest, response: Response):
    response.headers["Cache-Control"] = "no-store"
    with store.connect() as db:
        row = db.execute("SELECT transaction_id,coins FROM rewarded_ad_claims WHERE id=%s AND guest_id=%s",
                         (claim, guest)).fetchone()
        if row is None:
            fail(404, "Video reward unavailable.")
        return {"credited": row["transaction_id"] is not None, "coins": row["coins"]}


@lru_cache(maxsize=2)
def admob_keys(cache_period: int):
    with urlopen("https://www.gstatic.com/admob/reward/verifier-keys.json", timeout=4) as response:
        keys = load(response)["keys"]
    return {str(key["keyId"]): serialization.load_pem_public_key(key["pem"].encode()) for key in keys}


def verify_admob(query: bytes) -> dict[str, str]:
    try:
        signed, signature, key_parameter = query.rsplit(b"&", 2)
        if not signature.startswith(b"signature=") or not key_parameter.startswith(b"key_id="):
            raise ValueError
        signature = signature.removeprefix(b"signature=")
        signature = b64decode(signature + b"=" * (-len(signature) % 4), altchars=b"-_", validate=True)
        key_id = key_parameter.removeprefix(b"key_id=").decode("ascii")
        if not key_id.isdecimal():
            raise ValueError
        pairs = parse_qsl(signed.decode("ascii"), strict_parsing=True, max_num_fields=16)
        fields = dict(pairs)
        if len(pairs) != len(fields):
            raise ValueError
    except ValueError:
        fail(400, "Invalid video verification callback.")
    try:
        key = admob_keys(int(monotonic() // 600)).get(key_id)
    except (OSError, ValueError, KeyError):
        fail(503, "Video verification keys unavailable.")
    if not isinstance(key, ec.EllipticCurvePublicKey):
        fail(503, "Video verification key unavailable.")
    try:
        key.verify(signature, signed, ec.ECDSA(hashes.SHA256()))
    except InvalidSignature:
        fail(401, "Invalid video verification signature.")
    return fields


@router.get("/ads/admob")
def admob_callback(request: Request, store: Store):
    fields = verify_admob(request.scope["query_string"])
    if not fields.get("custom_data") and not fields.get("user_id"):
        return {"accepted": False}
    try:
        claim = UUID(fields["custom_data"])
        if UUID(fields["user_id"]) != claim:
            raise ValueError
        unit, transaction_id = fields["ad_unit"], fields["transaction_id"]
        if not 1 <= len(transaction_id) <= 255:
            raise ValueError
    except (KeyError, ValueError):
        fail(422, "Missing video claim details.")
    with store.connect() as db:
        owner = db.execute("SELECT guest_id FROM rewarded_ad_claims WHERE id=%s", (claim,)).fetchone()
        if owner is None:
            fail(404, "Video claim unavailable.")
        guest = owner["guest_id"]
        store.lock_wallet(db, guest)
        row = db.execute(
            """SELECT *,created_at>=now()-interval '24 hours' AS active FROM rewarded_ad_claims
               WHERE id=%s AND guest_id=%s""", (claim, guest),
        ).fetchone()
        if row is None or unit not in (row["ad_unit"], row["ad_unit"].rsplit("/", 1)[-1]):
            fail(404, "Video claim unavailable.")
        if row["transaction_id"] == transaction_id:
            return {"accepted": True}
        if row["transaction_id"] or not row["active"]:
            return {"accepted": False}
        daily = db.execute(
            """SELECT count(*) AS total,
                      count(*) FILTER (WHERE match_id=%s) AS match_count
               FROM rewarded_ad_claims WHERE guest_id=%s AND transaction_id IS NOT NULL
                 AND (created_at>=date_trunc('day',%s::timestamptz,'UTC') AND
                      created_at<date_trunc('day',%s::timestamptz,'UTC')+interval '24 hours' OR match_id=%s)""",
            (row["match_id"], guest, row["created_at"], row["created_at"], row["match_id"]),
        ).fetchone()
        if daily["total"] >= DAILY_AD_LIMIT or daily["match_count"]:
            return {"accepted": False}
        db.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 4))", (transaction_id,))
        if db.execute("SELECT 1 FROM rewarded_ad_claims WHERE transaction_id=%s", (transaction_id,)).fetchone():
            return {"accepted": False}
        db.execute("UPDATE rewarded_ad_claims SET transaction_id=%s WHERE id=%s", (transaction_id, claim))
        store.coin_entry(db, guest, "rewarded_ad", transaction_id, row["coins"])
    return {"accepted": True}
