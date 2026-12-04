BEGIN;

CREATE SCHEMA webos_clerk;
REVOKE ALL ON SCHEMA webos_clerk FROM PUBLIC;
SET LOCAL search_path = webos_clerk, pg_catalog;

-- An intake office belongs to the existing party. Opening an office does not
-- grant a mandate or create a new identity, membership, or wallet.
CREATE TABLE office (
    town uuid PRIMARY KEY REFERENCES webos_teams.business(id),
    accepting boolean NOT NULL
);

CREATE TABLE case_file (
    id uuid PRIMARY KEY,
    town uuid NOT NULL REFERENCES office,
    kind text NOT NULL CHECK (kind IN ('petition','permit')),
    applicant text NOT NULL REFERENCES webos_identity.subject,
    title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
    site text CHECK (length(btrim(site)) BETWEEN 1 AND 240),
    CHECK (kind <> 'permit' OR site IS NOT NULL)
);
CREATE INDEX case_file_applicant ON case_file(applicant, town);
CREATE INDEX case_file_town ON case_file(town);

-- An accepted command has one reference, a position in one case's history,
-- and the immutable person who acted. Typed facts below share that evidence.
CREATE TABLE entry (
    id uuid PRIMARY KEY,
    case_id uuid NOT NULL REFERENCES case_file,
    revision bigint NOT NULL CHECK (revision > 0),
    action text NOT NULL CHECK (action IN ('file','renew','route','inspect','decide','appeal','resolve','publish')),
    actor text NOT NULL REFERENCES webos_identity.subject,
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    request_digest bytea NOT NULL CHECK (octet_length(request_digest)=32),
    UNIQUE (case_id, revision),
    UNIQUE (case_id, id)
);

CREATE TABLE filing (
    case_id uuid NOT NULL,
    number integer NOT NULL CHECK (number > 0),
    entry_id uuid NOT NULL UNIQUE,
    request text NOT NULL CHECK (length(btrim(request)) BETWEEN 1 AND 6000),
    PRIMARY KEY (case_id, number),
    FOREIGN KEY (case_id, entry_id) REFERENCES entry(case_id, id)
);

CREATE TABLE routing (
    case_id uuid NOT NULL,
    filing_number integer NOT NULL,
    entry_id uuid PRIMARY KEY,
    duty text NOT NULL CHECK (duty IN ('inspect','decide','resolve')),
    assignee text NOT NULL REFERENCES webos_identity.subject,
    FOREIGN KEY (case_id, filing_number) REFERENCES filing,
    FOREIGN KEY (case_id, entry_id) REFERENCES entry(case_id, id)
);
CREATE INDEX routing_recipient ON routing(assignee,case_id,filing_number);

CREATE TABLE inspection (
    case_id uuid NOT NULL,
    filing_number integer NOT NULL,
    entry_id uuid PRIMARY KEY,
    passed boolean NOT NULL,
    findings text NOT NULL CHECK (length(btrim(findings)) BETWEEN 1 AND 6000),
    FOREIGN KEY (case_id, filing_number) REFERENCES filing,
    FOREIGN KEY (case_id, entry_id) REFERENCES entry(case_id, id)
);

CREATE TABLE decision (
    case_id uuid NOT NULL,
    filing_number integer NOT NULL,
    entry_id uuid NOT NULL UNIQUE,
    granted boolean NOT NULL,
    reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 6000),
    appeal_until timestamptz NOT NULL,
    PRIMARY KEY (case_id, filing_number),
    FOREIGN KEY (case_id, filing_number) REFERENCES filing,
    FOREIGN KEY (case_id, entry_id) REFERENCES entry(case_id, id)
);
CREATE TABLE appeal (
    case_id uuid NOT NULL,
    filing_number integer NOT NULL,
    entry_id uuid NOT NULL UNIQUE,
    grounds text NOT NULL CHECK (length(btrim(grounds)) BETWEEN 1 AND 6000),
    PRIMARY KEY (case_id, filing_number),
    FOREIGN KEY (case_id, filing_number) REFERENCES decision,
    FOREIGN KEY (case_id, entry_id) REFERENCES entry(case_id, id)
);
CREATE TABLE disposition (
    case_id uuid NOT NULL,
    filing_number integer NOT NULL,
    entry_id uuid NOT NULL UNIQUE,
    granted boolean NOT NULL,
    reasons text NOT NULL CHECK (length(btrim(reasons)) BETWEEN 1 AND 6000),
    PRIMARY KEY (case_id, filing_number),
    FOREIGN KEY (case_id, filing_number) REFERENCES appeal,
    FOREIGN KEY (case_id, entry_id) REFERENCES entry(case_id, id)
);

-- A reviewed outcome can issue a term, including a successful appeal. Keep the
-- denomination and amount actually assessed, independently of payment.
CREATE TABLE permit_term (
    case_id uuid NOT NULL,
    filing_number integer NOT NULL,
    entry_id uuid PRIMARY KEY,
    starts_on date NOT NULL,
    ends_on date NOT NULL CHECK (ends_on >= starts_on),
    conditions text NOT NULL CHECK (length(conditions) <= 6000),
    currency text NOT NULL CHECK (currency ~ '^[A-Z][A-Z0-9]{1,11}$'),
    fee numeric NOT NULL CHECK (fee >= 0 AND fee < 10000000000000000000 AND scale(fee) <= 8),
    FOREIGN KEY (case_id, filing_number) REFERENCES decision,
    FOREIGN KEY (case_id, entry_id) REFERENCES entry(case_id, id)
);

-- Only this explicitly approved text and its public reference belong in a
-- public notice. Private grounds, applicant IDs and inspection notes do not.
CREATE TABLE notice (
    id uuid PRIMARY KEY,
    case_id uuid NOT NULL,
    filing_number integer NOT NULL,
    text text NOT NULL CHECK (length(btrim(text)) BETWEEN 1 AND 4000),
    FOREIGN KEY (case_id, filing_number) REFERENCES decision,
    FOREIGN KEY (case_id, id) REFERENCES entry(case_id, id)
);

COMMIT;
