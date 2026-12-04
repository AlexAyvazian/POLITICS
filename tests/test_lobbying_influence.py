import base64
import gzip
import io
import json
import unittest
import zipfile
from unittest.mock import patch

from scripts.update_lobbying_influence import classify_client, parse_house_xml, iter_context_batch_bytes, reclassify_index


class LobbyingInfluenceClassifierTests(unittest.TestCase):
    def test_state_local_government_uses_official_flag_first(self):
        self.assertEqual(
            classify_client({"name":"LOS ANGELES COUNTY","country":"US","client_government_entity":True}),
            "state-local-governments",
        )

    def test_state_local_government_handles_clear_us_public_entity_names(self):
        self.assertEqual(
            classify_client({"name":"CITY OF SANTA CLARA","country":"US","client_government_entity":None}),
            "state-local-governments",
        )

        for name in [
            "City of Dallas",
            "Miami-Dade County",
            "Los Angeles County Metropolitan Transportation Authority",
            "Government of the U.S. Virgin Islands",
        ]:
            with self.subTest(name=name):
                self.assertEqual(
                    classify_client({"name":name,"country":"","client_government_entity":None}),
                    "state-local-governments",
                )

        self.assertEqual(
            classify_client({"name":"Port Authority Police Benevolent Association, Inc.","country":""}),
            "special-interest-groups",
        )

    def test_foreign_government_requires_foreign_country_and_government_identity(self):
        self.assertEqual(
            classify_client({"name":"GOVERNMENT OF QATAR","country":"QA","general_description":"Government"}),
            "foreign-governments",
        )
        self.assertEqual(
            classify_client({"name":"EMBASSY OF JAPAN","country":"JP","general_description":"Diplomatic mission"}),
            "foreign-governments",
        )

        self.assertEqual(
            classify_client({"name":"Government of Ontario - Ministry of Intergovernmental Affairs","country":""}),
            "foreign-governments",
        )
        self.assertEqual(
            classify_client({"name":"Kurdistan Regional Government","country":""}),
            "foreign-governments",
        )

        self.assertEqual(
            classify_client({"name":"National Assembly of State Arts Agencies","country":""}),
            "special-interest-groups",
        )

        self.assertEqual(
            classify_client({"name":"National Assembly of State Arts Agencies","country":""}),
            "special-interest-groups",
        )

        self.assertEqual(
            classify_client(
                {"name":"GOVERNMENT OF QATAR","country":"US"},
                {"GOVERNMENTOFQATAR"},
            ),
            "foreign-governments",
        )

    def test_business_suffixes_route_to_corporations(self):
        for name in ["CHEVRON CORPORATION","WAYMO LLC","ACME INC.","EXAMPLE HOLDINGS LTD"]:
            with self.subTest(name=name):
                self.assertEqual(classify_client({"name":name,"country":"US"}),"corporations")

    def test_associations_and_other_non_government_non_business_clients_route_to_special_interest(self):
        for name in [
            "NATIONAL ASSOCIATION OF SOCIAL WORKERS",
            "Business Roundtable",
            "The Nature Conservancy",
            "Arizona State University",
            "Sixteen Thirty Fund",
            "Crypto Council for Innovation",
            "AARP",
            "PhRMA",
            "Pharmaceutical Research and Manufacturers of America",
            "Biotechnology Innovation Organization",
            "Victims of Terrorism - East Africa",
            "ClearPath Action for Conservative Clean Energy, Inc.",
            "Action Now Initiative, LLC",
            "National Shooting Sports Foundation Inc.",
            "Environmental Defense Fund, Incorporated",
        ]:
            with self.subTest(name=name):
                self.assertEqual(
                    classify_client({"name":name,"country":"US"}),
                    "special-interest-groups",
                )

    def test_bare_company_names_route_to_corporations(self):
        for name in [
            "General Dynamics",
            "General Atomics",
            "AMGEN",
            "Delta Airlines",
            "Novartis",
            "AECOM",
            "Bristol Myers Squibb",
            "GE Aerospace",
            "Leidos",
            "SpaceX",
            "T-Mobile",
            "United Parcel Service",
        ]:
            with self.subTest(name=name):
                self.assertEqual(
                    classify_client({"name":name,"country":"US"}),
                    "corporations",
                )

        self.assertEqual(
            classify_client({"name":"DISH Network LLC","country":"US"}),
            "corporations",
        )
        self.assertEqual(
            classify_client({"name":"SAS Institute Inc.","country":"US"}),
            "corporations",
        )
        self.assertEqual(
            classify_client({"name":"BlackRock Fund Services Group, LLC","country":"US"}),
            "corporations",
        )
        self.assertEqual(
            classify_client({"name":"Western Alliance Bank","country":"US"}),
            "corporations",
        )

    def test_on_behalf_client_names_classify_the_actual_client(self):
        self.assertEqual(
            classify_client({"name":"ACG Advocacy on behalf of Nike, Inc.","country":""}),
            "corporations",
        )
        self.assertEqual(
            classify_client({"name":"Capitol Counsel LLC on behalf of National Council of Nonprofits","country":""}),
            "special-interest-groups",
        )
        self.assertEqual(
            classify_client({"name":"Manatt, Phelps & Phillips LLP (OBO City & County of San Francisco)","country":""}),
            "state-local-governments",
        )




    def test_parse_house_xml_extracts_core_client_and_activity_fields(self):
        xml=b"""<?xml version="1.0"?>
<filing>
  <organizationName>CONTINENTAL STRATEGY, LLC</organizationName>
  <clientName>GEO Group</clientName>
  <senateID>401106285-63121</senateID>
  <houseID>453570018</houseID>
  <reportYear>2026</reportYear>
  <reportType>Q1</reportType>
  <clientState>FL</clientState>
  <clientCountry>US</clientCountry>
  <clientGeneralDescription>Corrections and rehabilitation company</clientGeneralDescription>
  <alis><ali_info>
    <generalIssueCode>HOM</generalIssueCode>
    <specificIssue>Rehabilitation programs</specificIssue>
    <governmentEntities><governmentEntity>Homeland Security - Dept of (DHS)</governmentEntity></governmentEntities>
    <lobbyists><lobbyist><lobbyistFirstName>Alejandro</lobbyistFirstName><lobbyistLastName>Garcia</lobbyistLastName></lobbyist></lobbyists>
  </ali_info></alis>
</filing>"""
        row=parse_house_xml(xml,"301855528.xml","Q1")
        self.assertEqual(row["client"]["name"],"GEO Group")
        self.assertEqual(row["registrant"]["name"],"CONTINENTAL STRATEGY, LLC")
        self.assertEqual(row["client"]["state"],"FL")
        self.assertEqual(row["client"]["country"],"US")
        self.assertEqual(row["filing_year"],2026)
        self.assertEqual(row["filing_type"],"Q1")
        self.assertEqual(row["lobbying_activities"][0]["general_issue_code"],"HOM")
        self.assertIn("Homeland Security - Dept of (DHS)",row["lobbying_activities"][0]["government_entities"])


    def test_context_batch_bootstrap_decodes_full_zip_records(self):
        xml=b"""<?xml version="1.0"?><filing><organizationName>TEST FIRM LLC</organizationName><clientName>TEST CLIENT INC</clientName><reportYear>2026</reportYear><reportType>Q1</reportType></filing>"""
        zip_buffer=io.BytesIO()
        with zipfile.ZipFile(zip_buffer,"w",zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("123.xml",xml)
        record={
            "itemId":"q1",
            "status":"ok",
            "url":"https://disclosurespreview.house.gov/data/LD/2026_1stQuarter_XML.zip",
            "result":{"bytes":{"requested":True,"success":True,"data":{"contentType":"application/x-zip-compressed","base64":base64.b64encode(zip_buffer.getvalue()).decode()}}}
        }
        packed=gzip.compress((json.dumps(record)+"\n").encode())
        rows=list(iter_context_batch_bytes(packed))
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0]["client"]["name"],"TEST CLIENT INC")
        self.assertEqual(rows[0]["registrant"]["name"],"TEST FIRM LLC")
        self.assertEqual(rows[0]["filing_year"],2026)


    def test_reclassify_index_reuses_existing_clients_without_refetching(self):
        data={
            "year":2026,
            "totalFilings":5,
            "totalClients":3,
            "categories":{
                "foreign-governments":{"clientCount":0,"filingCount":0,"clients":[]},
                "corporations":{"clientCount":1,"filingCount":1,"clients":[
                    {"name":"Port Authority Police Benevolent Association, Inc.","description":"","country":"","governmentEntity":None,"filingCount":1,"category":"corporations"}
                ]},
                "state-local-governments":{"clientCount":0,"filingCount":0,"clients":[]},
                "special-interest-groups":{"clientCount":2,"filingCount":4,"clients":[
                    {"name":"City of Dallas","description":"","country":"","governmentEntity":None,"filingCount":3,"category":"special-interest-groups"},
                    {"name":"Government of Ontario - Ministry of Intergovernmental Affairs","description":"","country":"","governmentEntity":None,"filingCount":1,"category":"special-interest-groups"}
                ]}
            }
        }
        updated=reclassify_index(data,set())
        self.assertEqual(updated["categories"]["state-local-governments"]["clientCount"],1)
        self.assertEqual(updated["categories"]["foreign-governments"]["clientCount"],1)
        self.assertEqual(updated["categories"]["special-interest-groups"]["clientCount"],1)
        self.assertEqual(updated["categories"]["corporations"]["clientCount"],0)
        self.assertEqual(sum(x["clientCount"] for x in updated["categories"].values()),3)
        self.assertEqual(sum(x["filingCount"] for x in updated["categories"].values()),5)


if __name__ == "__main__":
    unittest.main()
