import unittest
from datetime import date, datetime, timezone
from unittest.mock import patch
import subprocess
import update_issue_hallways as h

TODAY=date(2026,12,30)
WIKI="https://en.wikipedia.org/wiki/2028_United_States_Senate_election_in_Utah"
OLD={"slug":"old", "name":"Ada Example", "state":"UT", "office":"Candidate for U.S. Senate", "year":2028, "party":"Independent", "source":WIKI+"#Declared", "campaign":"https://example.org"}
FEC={"slug":"fec-1", "name":"New Example", "state":"CA", "office":"Candidate for U.S. House", "year":2028, "party":"Independent", "source":"https://www.fec.gov/data/candidate/1/"}

class HallwayRateLimitTests(unittest.TestCase):
    def test_cached_declarations_keep_existing_records_and_publish_fresh_fec(self):
        past={"asOf":"2026-12-26", "upcoming":[OLD]}
        state={}
        with patch.object(h,"federal_candidates",return_value={"1":FEC}), patch.object(h,"declarations",side_effect=RuntimeError("HTTP 429 from "+WIKI)):
            result=h.candidates(TODAY,[],past=past,declaration_state=state)
        self.assertEqual({x["slug"] for x in result},{"old","fec-1"})
        self.assertEqual(state,{"declarationsAsOf":"2026-12-26","declarationsStatus":"cached"})
        self.assertEqual(OLD["source"],next(x["source"] for x in result if x["slug"]=="old"))

    def test_successful_refresh_does_not_resurrect_removed_candidates(self):
        state={}
        with patch.object(h,"federal_candidates",return_value={"1":FEC}), patch.object(h,"declarations",return_value=[]):
            result=h.candidates(TODAY,[],past={"asOf":"2026-12-26","upcoming":[OLD]},declaration_state=state)
        self.assertEqual([x["slug"] for x in result],["fec-1"])
        self.assertEqual(state,{"declarationsAsOf":str(TODAY),"declarationsStatus":"fresh"})

    def test_repeated_rate_limit_preserves_last_complete_date_and_merges_by_identity(self):
        past={"asOf":"2026-12-29","declarationsAsOf":"2026-12-26","upcoming":[OLD]}
        current=dict(FEC,name=OLD["name"],state=OLD["state"],office=OLD["office"])
        state={}
        with patch.object(h,"federal_candidates",return_value={"1":current}), patch.object(h,"declarations",side_effect=RuntimeError("HTTP 429 from "+WIKI)):
            result=h.candidates(TODAY,[],past=past,declaration_state=state)
        self.assertEqual(len(result),1)
        self.assertEqual(result[0]["source"],current["source"])
        self.assertEqual(result[0]["campaign"],OLD["campaign"])
        self.assertEqual(state["declarationsAsOf"],"2026-12-26")

    def test_required_source_failure_not_hidden(self):
        with patch.object(h,"federal_candidates",side_effect=RuntimeError("HTTP 503 from FEC")):
            with self.assertRaisesRegex(RuntimeError,"FEC"):
                h.candidates(TODAY,[],past={"asOf":"2026-12-26","upcoming":[OLD]},declaration_state={})

    def test_without_previous_snapshot_does_not_claim_success(self):
        with patch.object(h,"federal_candidates",return_value={}), patch.object(h,"declarations",side_effect=RuntimeError("HTTP 429 from "+WIKI)):
            with self.assertRaisesRegex(RuntimeError,"HTTP 429"):
                h.candidates(TODAY,[],past={},declaration_state={})

    def test_actual_wikipedia_429_falls_back_without_losing_prior_declarations(self):
        with patch.object(h,"federal_candidates",return_value={"1":FEC}), patch.object(h.subprocess,"run",return_value=subprocess.CompletedProcess([],0,b"rate limited429")), patch.object(h.time,"sleep"):
            state={}
            result=h.candidates(TODAY,[],past={"asOf":"2026-12-26","upcoming":[OLD]},declaration_state=state)
        self.assertEqual({x["slug"] for x in result},{"old","fec-1"})
        self.assertEqual(state["declarationsStatus"],"cached")

    def test_wikipedia_fetch_identifies_client_and_limits_retries(self):
        with patch.object(h.subprocess,"run",return_value=subprocess.CompletedProcess([],0,b"hello200")) as curl:
            with patch.object(h.time,"sleep") as sleep:
                self.assertEqual(h.read(WIKI,optional=True),b"hello")
        args=curl.call_args.args[0]
        self.assertIn("--user-agent",args)
        self.assertIn("--retry-max-time",args)
        sleep.assert_called_once()

class TermTimingTests(unittest.TestCase):
    def test_pre_noon_job_uses_the_previous_roster_day_only(self):
        for stamp in ("2027-01-03T12:42:00+00:00", "2027-01-03T11:59:59-05:00"):
            self.assertEqual(h.roster_day(datetime.fromisoformat(stamp)),date(2027,1,2))
        self.assertEqual(h.roster_day(datetime(2027,1,3,17,tzinfo=timezone.utc)),date(2027,1,3))
        self.assertEqual(h.roster_day(datetime(2027,1,4,12,42,tzinfo=timezone.utc)),date(2027,1,4))

if __name__=="__main__":
    unittest.main()
