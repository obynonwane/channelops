-- UP
DO $$
BEGIN
  EXECUTE format('ALTER DATABASE %I SET idle_in_transaction_session_timeout = %L', current_database(), '10min');
  IF current_setting('server_version_num')::int >= 170000 THEN
    EXECUTE format('ALTER DATABASE %I SET transaction_timeout = %L', current_database(), '30min');
  ELSE
    RAISE NOTICE 'transaction_timeout needs PostgreSQL 17 or later: only the idle-in-transaction limit was set.';
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'The transaction time limits were not set: run them as the database owner (deploy/REFERENCE.md).';
END $$;

-- DOWN
DO $$
BEGIN
  EXECUTE format('ALTER DATABASE %I RESET idle_in_transaction_session_timeout', current_database());
  IF current_setting('server_version_num')::int >= 170000 THEN
    EXECUTE format('ALTER DATABASE %I RESET transaction_timeout', current_database());
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'The transaction time limits were not reset: run them as the database owner.';
END $$;
