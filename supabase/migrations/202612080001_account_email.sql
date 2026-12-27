ALTER TABLE cricverse_online.guests ADD COLUMN IF NOT EXISTS email text;
CREATE UNIQUE INDEX IF NOT EXISTS guests_email ON cricverse_online.guests (email);
