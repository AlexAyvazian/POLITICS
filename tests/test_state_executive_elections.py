import sys, unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from update_state_executive_elections import office_key,build_current,historical_csv
def payload(rows):
    keys=list(rows[0]) if rows else ["race_id"]
    return {"schema_version":"ctm-results-open-data-v2","columns":[{"name":k} for k in keys],"rows":[[r.get(k) for k in keys] for r in rows]}
class ExecutiveResults(unittest.TestCase):
    def test_aliases_and_exclusions(self):
        self.assertEqual(office_key("Commissioner of Public Lands","WA"),"naturalResources")
        self.assertEqual(office_key("Comptroller (Auditor of State)","IN"),"auditor")
        self.assertEqual(office_key("State Auditor","MT"),"insuranceCommissioner")
        self.assertEqual(office_key("Corporation Commission","AZ"),"publicService")
        self.assertIsNone(office_key("Railroad Commissioner","TX"))
        self.assertIsNone(office_key("County Treasurer","CA"))
    def test_called_and_pending(self):
        rows=[dict(race_id="AG-CA",state="CA",office="Attorney General",title="California AG",status="called",outcome="won",candidate="A",party="I",votes=10),dict(race_id="SOS-CA",state="CA",office="Secretary of State",title="California SOS",status="counting",outcome="not_final",candidate="B",party="D",votes=100)]
        out=build_current(payload(rows),payload([]))
        self.assertEqual(out["attorneyGeneral"]["CA"][0]["mapParty"],"independent")
        self.assertEqual(out["secretaryOfState"]["CA"][0]["mapParty"],"pending")
    def test_partial_county_data_not_promoted(self):
        raw=b"county,office,district,candidate,party,votes\nFresno,Attorney General,,A,D,10\n"
        idx={"06":{"fresno":["06019"],"kings":["06031"]}}
        self.assertEqual(historical_csv(raw,"CA","20221108","https://example.org",idx),{})
        raw+=b"Kings,Attorney General,,A,D,4\n"
        self.assertEqual(historical_csv(raw,"CA","20221108","https://example.org",idx)["attorneyGeneral"]["winner"],"A")

    def test_mississippi_jeff_davis_county_alias(self):
        raw=b"county,office,district,candidate,party,votes\nJeff Davis,Attorney General,,A,D,10\nAdams,Attorney General,,A,D,4\n"
        idx={"28":{"jeffersondavis":["28065"],"adams":["28001"]}}
        race=historical_csv(raw,"MS","20231107","https://example.org",idx)["attorneyGeneral"]
        self.assertEqual(set(race["units"]),{"28065","28001"})
        self.assertEqual(race["totalVotes"],14)
