# Town Clerk for WebOS

Town Clerk is in development. Its first two workflows follow a resident's petition and a merchant's permit application from filing through a decision and any appeal. The town owns the case. Each submission, inspection, decision and notice must record its author and date. A resident should be able to follow the same case after signing in again.

## Petition

1. A resident chooses a town accepting filings, enters the request and receives a case reference.
2. A clerk routes the petition to an appointed decision-maker. The town records the decision, reasons and appeal deadline.
3. The resident reads the decision and can appeal within the recorded period. The assigned appeal reviewer records the disposition.
4. If the town publishes a notice, readers see the text approved for publication. The original filing and private case history stay available to their authorized readers.

## Permit or market-stall license

1. A merchant applies for a specific site or stall. The clerk assigns the inspection.
2. The inspector records the result and any conditions. The issued term identifies its start and end, conditions, and fee in the town's denomination.
3. A renewal adds a dated term linked to its predecessor. The prior decision and its supporting evidence remain recoverable. An applicant can appeal a decision.

The WebOS qualification exercises are workflows 25 and 28 in the revised household, town and regional brief. A release must demonstrate the resident, clerk, decision-maker and inspector handoffs through the desktop and reconcile the saved case history.

## Running the rehearsal

Install `server/migrations/001_case_register.sql` as the WebOS schema owner, followed by `002_case_commands.psql` with `files_role` set to the signed Files gateway login. The gateway checks the account session on each command. The app uses PostgreSQL gateway admission and appears in **Management → Records & Reporting → Town Clerk** when the viewer is built with `--town-clerk enabled`. A town manager opens intake before the first filing.

On December 4, 2026, seven test accounts signed in across 23 visible Chromium sessions at desktop and phone widths. The petition retained seven entries including the original decline, appeal deadline, independent disposition and published notice. Retrying a filing after losing its acknowledgement created one entry. The permit retained both inspections, its appeal and distinct 2027 and 2028 terms at €12 each. A neighboring town manager and an unaffiliated reader could read the notice. The gateway returned HTTP 403 to both for the private case. The fees in the permit history are local assessments. Collection and WebOS service charges are separate work.
