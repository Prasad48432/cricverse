import psycopg
from psycopg.types.json import Jsonb


def publish(catalog: dict, database_url: str) -> bool:
    version = catalog["version"]
    with psycopg.connect(database_url) as connection, connection.cursor() as cursor:
        cursor.execute("""
            INSERT INTO cricket.catalogs (version, format, stat_version, source, artifact)
            VALUES (%s, %s, %s, %s, %s)
            ON CONFLICT (version) DO NOTHING
            RETURNING version
            """, (version, catalog["format"], catalog["stat_version"], Jsonb(catalog["source"]), Jsonb(catalog)))
        if cursor.fetchone() is None:
            return False
        cursor.executemany("""
            INSERT INTO cricket.profiles
                (catalog_version, gender, period, player_id, is_prime, payload)
            VALUES (%s, %s, %s, %s, %s, %s)
            """, (
                (version, row["gender"], row["period"], row["player_id"], False, Jsonb(row))
                for row in catalog["profiles"]
            ))
        cursor.executemany("""
            INSERT INTO cricket.profiles
                (catalog_version, gender, period, player_id, is_prime, payload)
            VALUES (%s, %s, %s, %s, %s, %s)
            """, (
                (version, row["gender"], f"{row['start_year']}-{row['end_year']}", row["player_id"], True, Jsonb(row))
                for row in catalog["primes"]
            ))
        cursor.executemany("""
            INSERT INTO cricket.pools (catalog_version, gender, period, team, members)
            VALUES (%s, %s, %s, %s, %s)
            """, (
                (version, row["gender"], row["period"], row["team"], Jsonb(row["members"]))
                for row in catalog["pools"]
            ))
    return True
