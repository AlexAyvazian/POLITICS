import unittest
from unittest.mock import patch

from scripts.update_lobbying_influence import classify_client, iter_filings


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
        self.assertEqual(
            classify_client({"name":"NATIONAL ASSOCIATION OF SOCIAL WORKERS","country":"US"}),
            "special-interest-groups",
        )


    def test_iter_filings_pages_through_authenticated_politics_gateway(self):
        first={"data":{"results":[{"id":1},{"id":2}],"next":"https://lda.gov/api/v1/filings/?page=2"}}
        second={"data":{"results":[{"id":3}],"next":None}}
        with patch("scripts.update_lobbying_influence._request_json",side_effect=[first,second]) as request_json, \
             patch("scripts.update_lobbying_influence.time.sleep"):
            rows=list(iter_filings(2026))
        self.assertEqual([row["id"] for row in rows],[1,2,3])
        self.assertIn("crimson-mud-d254.alxayvazian.workers.dev/api/lda",request_json.call_args_list[0].args[0])
        self.assertIn("mode=all",request_json.call_args_list[0].args[0])
        self.assertIn("page=2",request_json.call_args_list[1].args[0])


if __name__ == "__main__":
    unittest.main()
