import json
import tempfile
import unittest
from pathlib import Path
from datetime import datetime,timezone
from unittest.mock import patch
from urllib.error import HTTPError
from io import BytesIO

from scripts import update_lobbying_influence as lda

def filing(uid="one",year=2027):
    return dict(filing_uuid=uid,filing_year=year,filing_type="Q4",
                dt_posted="2027-01-01T15:00:00-05:00",
                client=dict(name="Example Inc.",country="US",address_1="private"),
                registrant=dict(name="Representative",contact_name="private"),
                lobbying_activities=[dict(description="H.R. 1",general_issue_code="EDU")])

def page(rows,count=None,n=1,more=None,year=2027):
    return dict(year=year,page=n,count=len(rows) if count is None else count,
                nextPage=more,results=rows)

class Rollover(unittest.TestCase):
    def setUp(self):
        folder=tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root=Path(folder.name)
        self.target=self.root/"2027.json"
        opts=patch.multiple(lda,YEAR=2027,ROOT=self.root,OUTPUT=self.root,BOOTSTRAP_MANIFEST=self.root/'missing')
        opts.start()
        self.addCleanup(opts.stop)
        clock=patch.object(lda,"datetime")
        clock.start().now.return_value=datetime(2027,1,2,tzinfo=timezone.utc)
        self.addCleanup(clock.stop)

    def build(self,*pages):
        with patch.object(lda,"_request_json",side_effect=pages):
            lda.main()
        return json.loads(self.target.read_text())

    def test_zero_and_sparse_reports_then_protect_nonempty_data(self):
        self.assertEqual(self.build(page([]))["totalFilings"],0)
        self.assertEqual(self.build(page([filing()]))["totalClients"],1)
        saved=self.target.read_bytes()
        with self.assertRaises(RuntimeError):
            self.build(page([]))
        self.assertEqual(self.target.read_bytes(),saved)

    def test_no_false_zeros_or_partial_snapshots(self):
        self.build(page([filing()]))
        saved=self.target.read_bytes()
        for pages in [[{}],[page([],year=2026)],[page([filing(year=2026)])],
                      [page([filing()],2)],[page([filing()],2,more=1)],
                      [page([filing()],2,more=2),page([filing()],2,n=2)],
                      [page([filing()],2,more=2),OSError("unavailable")],
                      [page([dict(filing(),client=None)])]]:
            with self.subTest(pages=pages),self.assertRaises((ValueError,RuntimeError,OSError)):
                self.build(*pages)
            self.assertEqual(self.target.read_bytes(),saved)

    def test_posting_date_does_not_move_q4_to_new_reporting_year(self):
        with patch.object(lda,"_request_json",return_value=page([filing(year=2026)],year=2026)):
            data=lda.build_index(lda.iter_gateway_filings(2026),2026)
        self.assertEqual(data["year"],2026)
        self.assertEqual(data["totalFilings"],1)
        self.assertEqual(data["categories"]["corporations"]["clients"][0]["latestFiled"][:4],"2027")
        with patch.object(lda,'YEAR',2026),self.assertRaises(RuntimeError):
            self.build(page([filing(year=2026)],year=2026))

    def test_append_during_paging_reconciles_final_count_and_latest_date(self):
        data=self.build(page([filing()],2,more=2),page([filing('two')],3,n=2,more=3),
                        page([dict(filing('three'),dt_posted='2027-01-02T03:00:00Z')],3,n=3))
        self.assertEqual(data['totalFilings'],3)
        self.assertEqual(data['categories']['corporations']['clients'][0]['latestFiled'][:10],'2027-01-02')

    def test_public_year_when_worker_still_refuses_it(self):
        old_worker=HTTPError('gateway',400,'year',{},BytesIO(b'{"error":"Invalid LDA filing year"}'))
        public=dict(count=1,next=None,results=[filing()])
        data=self.build(old_worker,public)
        self.assertEqual(data['totalFilings'],1)
        self.assertEqual(data['detailParts'],1)
        part=(self.root/'2027'/'0.json').read_text()
        self.assertNotIn('private',part)
        self.assertIn('H.R. 1',part)
        self.assertNotIn('authenticated',data['source'])
