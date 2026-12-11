-- v53 Implementation 02: align validator volatility with JSONB construction.
-- No validator body, privilege, or historical data changes.
begin;
alter function blindstats_protocol.validate_extras_v2(jsonb, jsonb) stable;
alter function blindstats_protocol.validate_content_v2(jsonb) stable;
commit;
