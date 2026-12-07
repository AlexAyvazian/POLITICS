"""Source-identity regressions for the free Issue Stances portrait importer."""
import unittest
from unittest.mock import patch
from scripts import update_issue_stances_portraits as photos


class PortraitIdentityTests(unittest.TestCase):
    def test_explicit_geography_not_guessed(self):
        self.assertEqual(photos.state_from({"jurisdictionId": "us.ca", "name": "Alex Example"}), "CA")
        self.assertEqual(photos.state_from({"electionId": "ny.2026.general"}), "NY")
        self.assertEqual(photos.state_from({"name": "Alex Example"}), "")

    def test_party_normalization(self):
        self.assertEqual(photos.party_kind("Democratic"), "dem")
        self.assertEqual(photos.party_kind("DEM/PROG"), "dem")
        self.assertEqual(photos.party_kind("REP"), "rep")
        self.assertEqual(photos.party_kind("Republican"), "rep")
        self.assertEqual(photos.party_kind("Independent"), "other")

    def test_exact_name_and_state_required_for_wikipedia_photo(self):
        p = {"name": "Jane Candidate", "state": "CA", "nameKey": "jane-candidate"}
        base = {
            "title": "Jane Candidate (politician)",
            "thumbnail": {"source": "https://upload.wikimedia.org/wikipedia/commons/thumb/J/Jane.jpg/480px-Jane.jpg"},
            "terms": {"description": ["American politician"]},
            "extract": "Jane Candidate served as a legislator in California and later became a governor."
        }
        self.assertTrue(photos.match_wikipedia_page(p, base))
        self.assertFalse(photos.match_wikipedia_page({**p, "state": "NY"}, base))
        self.assertFalse(photos.match_wikipedia_page({**p, "nameKey": "john-candidate"}, base))
        self.assertFalse(photos.match_wikipedia_page(p, {**base, "extract": "Jane Candidate was a software engineer."}))
        self.assertFalse(photos.match_wikipedia_page(p, {**base, "pageprops": {"disambiguation": ""}}))
        self.assertFalse(photos.match_wikipedia_page(p, {**base, "thumbnail": {"source": "https://example.com/placeholder.jpg"}}))

    def test_official_state_images_require_exact_candidate_and_party(self):
        csv_data = (
            "id,name,current_party,current_district,current_chamber,image\n"
            "ocd-person/a,Jane Candidate,Democratic,5,lower,https://legislature.ca.gov/jane.jpg\n"
            "ocd-person/b,Jane Candidate,Republican,1,upper,https://legislature.ca.gov/another.jpg\n"
            "ocd-person/c,John Sample,Independent,2,upper,javascript:alert(1)\n"
        )
        with patch.object(photos, "fetch", return_value=csv_data):
            _, result = photos.openstates_photos("CA")
        self.assertEqual(len(result["jane-candidate"]), 2)
        self.assertNotIn("john-sample", result)
        candidates = [
            {"slug": "jane", "state": "CA", "nameKey": "jane-candidate", "party": "dem"},
            {"slug": "john", "state": "CA", "nameKey": "john-sample", "party": "other"}
        ]
        with patch.object(photos, "openstates_photos", return_value=("CA", result)):
            output = photos.official_photos(candidates, ["CA"])
        self.assertIn("jane", output)
        self.assertNotIn("john", output)
        self.assertEqual(output["jane"]["url"], "https://legislature.ca.gov/jane.jpg")

    def test_congressional_bioguide_photos_require_exact_name_state_and_party(self):
        import json
        roster = {
            "states": {
                "CA": {"house": [
                    {"name": "Jane Candidate", "party": "Democrat", "bioguide": "C001234"}
                ], "senators": []},
                "NY": {"house": [
                    {"name": "Jane Candidate", "party": "Republican", "bioguide": "C005678"}
                ], "senators": []}
            }
        }
        people = [
            {"slug": "jane-dem-ca", "nameKey": "jane-candidate", "state": "CA", "party": "dem"},
            {"slug": "jane-dem-ny", "nameKey": "jane-candidate", "state": "NY", "party": "dem"},
            {"slug": "jane-rep-ny", "nameKey": "jane-candidate", "state": "NY", "party": "rep"}
        ]
        with patch.object(photos, "fetch", return_value=json.dumps(roster)):
            matched = photos.federal_member_photos(people)
        self.assertEqual(matched["jane-dem-ca"]["url"].split("/")[-1], "C001234.jpg")
        self.assertNotIn("jane-dem-ny", matched)
        self.assertEqual(matched["jane-rep-ny"]["url"].split("/")[-1], "C005678.jpg")

    def test_archived_images_require_unique_exact_state_name_and_party(self):
        import io
        import zipfile

        rows = [
            ("people-main/data/ca/retired/jane.yml",
             "id: ocd-person/jane\nname: Jane Candidate\nimage: https://ca.gov/jane.jpg\nparty:\n- name: Democratic\n"),
            ("people-main/data/ca/executive/john.yml",
             "id: ocd-person/john\nname: John Candidate\nimage: https://ca.gov/john.jpg\nparty:\n- name: Republican\n"),
            ("people-main/data/ny/retired/duplicate.yml",
             "id: ocd-person/other\nname: Jane Candidate\nimage: https://ny.gov/other.jpg\nparty:\n- name: Democratic\n"),
            ("people-main/data/ca/retired/mixed.yml",
             "id: ocd-person/mixed\nname: May Candidate\nimage: https://ca.gov/may.jpg\nparty:\n- name: Republican\n")
        ]
        output = io.BytesIO()
        with zipfile.ZipFile(output, "w") as archive:
            for filename, body in rows:
                archive.writestr(filename, body)
        people = [
            {"slug": "jane-ca", "nameKey": "jane-candidate", "state": "CA", "party": "dem"},
            {"slug": "jane-ny", "nameKey": "jane-candidate", "state": "NY", "party": "dem"},
            {"slug": "john-ca", "nameKey": "john-candidate", "state": "CA", "party": "rep"},
            {"slug": "may-ca", "nameKey": "may-candidate", "state": "CA", "party": "dem"}
        ]
        with patch.object(photos, "urlopen", return_value=io.BytesIO(output.getvalue())):
            found = photos.archived_official_photos(people)
        self.assertEqual(found["jane-ca"]["url"], "https://ca.gov/jane.jpg")
        self.assertEqual(found["jane-ny"]["url"], "https://ny.gov/other.jpg")
        self.assertIn("john-ca", found)
        self.assertNotIn("may-ca", found)



    def test_diffbot_backfill_accepts_only_gateway_verified_portraits(self):
        import json
        people = [{"slug": "jane-candidate", "name": "Jane Candidate", "state": "CA",
                   "nameKey": "jane-candidate", "party": "dem", "office": "Candidate for Governor"}]
        good = {"found": True, "verified": True, "provider": "diffbot", "score": 0.93,
                "imageUrl": "https://kg.diffbot.com/image/api/get?fetch=yes&url=portrait",
                "creditUrl": "https://janeforca.example", "matchedName": "Jane Candidate",
                "diffbotId": "EPERSON123", "matchVersion": 12}
        with patch.object(photos, "fetch", return_value=json.dumps(good)) as fetcher:
            found = photos.diffbot_photos(people)
        self.assertIn("jane-candidate", found)
        self.assertEqual(found["jane-candidate"]["source"], "Automated candidate portrait")
        self.assertEqual(found["jane-candidate"]["provider"], "diffbot")
        self.assertEqual(found["jane-candidate"]["matchVersion"], 12)
        self.assertEqual(found["jane-candidate"]["diffbotId"], "EPERSON123")
        self.assertEqual(fetcher.call_count, 1)
        self.assertIn("slug=jane-candidate", fetcher.call_args.args[0])

        bad = {**good, "verified": False}
        with patch.object(photos, "fetch", return_value=json.dumps(bad)):
            self.assertEqual(photos.diffbot_photos(people), {})


    def test_diffbot_only_mode_skips_slow_sources_and_persists_backfill(self):
        import json
        import tempfile
        from pathlib import Path

        people = [
            {"slug": "existing-person", "name": "Existing Person", "state": "CA",
             "nameKey": "existing-person", "party": "dem", "office": "Governor"},
            {"slug": "missing-person", "name": "Missing Person", "state": "NY",
             "nameKey": "missing-person", "party": "rep", "office": "U.S. Senate"},
        ]
        existing = {
            "candidateCount": 2, "photoCount": 1,
            "candidates": {"existing-person": {
                "url": "https://example.test/existing.jpg",
                "source": "Existing verified source",
                "creditUrl": "https://example.test/existing"
            }}
        }
        recovered = {"missing-person": {
            "url": "https://kg.diffbot.com/image/api/get?fetch=yes&url=missing",
            "source": "Diffbot Knowledge Graph verified portrait",
            "creditUrl": "https://example.test/missing",
            "matchScore": 0.91,
        }}

        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / "portraits.json"
            output.write_text(json.dumps(existing), encoding="utf-8")
            slow = AssertionError("slow source must not run in Diffbot-only backfill")
            with patch.object(photos, "OUTPUT", output), \
                 patch.object(photos, "get_directory", return_value=people), \
                 patch.object(photos, "keyed_photos", side_effect=slow), \
                 patch.object(photos, "wikipedia_photos", side_effect=slow), \
                 patch.object(photos, "official_photos", side_effect=slow), \
                 patch.object(photos, "federal_member_photos", side_effect=slow), \
                 patch.object(photos, "archived_official_photos", side_effect=slow), \
                 patch.object(photos, "diffbot_photos", return_value=recovered) as diffbot, \
                 patch.object(photos, "cache_photos", return_value=2):
                photos.main(diffbot_only=True)

            data = json.loads(output.read_text("utf-8"))
            self.assertEqual(data["candidateCount"], 2)
            self.assertEqual(data["photoCount"], 2)
            self.assertIn("missing-person", data["candidates"])
            requested = diffbot.call_args.args[0]
            self.assertEqual([p["slug"] for p in requested], ["missing-person"])


    def test_diffbot_only_mode_revalidates_previous_diffbot_matches(self):
        import json
        import tempfile
        from pathlib import Path

        people = [
            {"slug": "trusted-person", "name": "Trusted Person", "state": "CA",
             "nameKey": "trusted-person", "party": "dem", "office": "Governor"},
            {"slug": "stale-diffbot-person", "name": "Stale Diffbot Person", "state": "CA",
             "nameKey": "stale-diffbot-person", "party": "rep", "office": "State Assembly"},
        ]
        existing = {
            "candidateCount": 2, "photoCount": 2,
            "candidates": {
                "trusted-person": {
                    "url": "https://example.test/trusted.jpg",
                    "source": "Existing verified source",
                    "creditUrl": "https://example.test/trusted"
                },
                "stale-diffbot-person": {
                    "url": "https://kg.diffbot.com/image/api/get?fetch=yes&url=wrong",
                    "source": "Diffbot Knowledge Graph verified portrait",
                    "creditUrl": "https://example.test/wrong",
                    "localUrl": "assets/img/issue-portraits/stale-diffbot-person.webp"
                }
            }
        }

        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / "portraits.json"
            photo_dir = Path(tmp) / "photos"
            photo_dir.mkdir()
            stale_file = photo_dir / "stale-diffbot-person.webp"
            stale_file.write_bytes(b"not-the-right-person" * 100)
            output.write_text(json.dumps(existing), encoding="utf-8")

            with patch.object(photos, "OUTPUT", output), \
                 patch.object(photos, "PHOTO_DIR", photo_dir), \
                 patch.object(photos, "get_directory", return_value=people), \
                 patch.object(photos, "diffbot_photos", return_value={}) as diffbot, \
                 patch.object(photos, "cache_photos", return_value=1):
                photos.main(diffbot_only=True)

            data = json.loads(output.read_text("utf-8"))
            self.assertEqual(data["photoCount"], 1)
            self.assertIn("trusted-person", data["candidates"])
            self.assertNotIn("stale-diffbot-person", data["candidates"])
            self.assertFalse(stale_file.exists())
            requested = diffbot.call_args.args[0]
            self.assertEqual([p["slug"] for p in requested], ["stale-diffbot-person"])


    def test_recent_persistent_miss_skips_broker_when_kv_writes_are_unavailable(self):
        import json
        import tempfile
        from pathlib import Path

        people = [{"slug": "missing-person", "name": "Missing Person", "state": "CA",
                   "nameKey": "missing-person", "party": "dem", "office": "Governor"}]
        existing = {
            "candidateCount": 1, "photoCount": 0, "candidates": {},
            "misses": {
                "missing-person": {
                    "checkedAt": "2026-12-07T00:00:00Z",
                    "retryAfter": "2099-01-01T00:00:00Z",
                    "attempts": 1
                }
            }
        }
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / "portraits.json"
            output.write_text(json.dumps(existing), encoding="utf-8")
            with patch.object(photos, "OUTPUT", output), \
                 patch.object(photos, "get_directory", return_value=people), \
                 patch.object(photos, "diffbot_photos", return_value={}) as broker, \
                 patch.object(photos, "cache_photos", return_value=0):
                photos.main(diffbot_only=True)
            broker.assert_called_once_with([])
            data = json.loads(output.read_text("utf-8"))
            self.assertIn("missing-person", data["misses"])


    def test_normal_refresh_revalidates_stale_automatic_match_version(self):
        import json
        import tempfile
        from pathlib import Path

        people = [
            {"slug": "stale-person", "name": "Stale Person", "state": "CA",
             "nameKey": "stale-person", "party": "dem", "office": "Governor"}
        ]
        existing = {
            "candidateCount": 1, "photoCount": 1,
            "candidates": {"stale-person": {
                "url": "https://example.test/wrong.jpg",
                "source": "Automated candidate portrait",
                "provider": "keenable",
                "matchVersion": 10,
                "creditUrl": "https://example.test/profile",
                "localUrl": "assets/img/issue-portraits/stale-person.webp"
            }}
        }
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / "portraits.json"
            photo_dir = Path(tmp) / "photos"
            photo_dir.mkdir()
            stale_file = photo_dir / "stale-person.webp"
            stale_file.write_bytes(b"old-machine-match" * 100)
            output.write_text(json.dumps(existing), encoding="utf-8")
            with patch.object(photos, "OUTPUT", output), \
                 patch.object(photos, "PHOTO_DIR", photo_dir), \
                 patch.object(photos, "get_directory", return_value=people), \
                 patch.object(photos, "keyed_photos", return_value={}), \
                 patch.object(photos, "wikipedia_photos", return_value={}), \
                 patch.object(photos, "official_photos", return_value={}), \
                 patch.object(photos, "federal_member_photos", return_value={}), \
                 patch.object(photos, "archived_official_photos", return_value={}), \
                 patch.object(photos, "diffbot_photos", return_value={}) as broker, \
                 patch.object(photos, "cache_photos", return_value=0):
                photos.main()

            data = json.loads(output.read_text("utf-8"))
            self.assertNotIn("stale-person", data["candidates"])
            self.assertFalse(stale_file.exists())
            self.assertEqual([p["slug"] for p in broker.call_args.args[0]], ["stale-person"])


if __name__ == "__main__":
    unittest.main()
