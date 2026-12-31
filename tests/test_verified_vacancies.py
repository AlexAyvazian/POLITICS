"""Official-source vacancy checks should never infer a vacancy from absent roster data."""
import unittest
from datetime import date, timedelta
from scripts import update_verified_vacancies as m

CLERK = """<h1>Vacancies of the 119th Congress</h1><h2>Session 2</h2><ul>
<li><p>Georgia – 13th District</p><p>Passed Away</p><h3>Rep. David Scott</h3>
<p>Succeeded August 25, 2026</p><h3>Rep. Everton Blair Jr.</h3></li>
<li><p>Florida – 20th District</p><h3>Rep. Sheila Cherfilus-McCormick</h3>
<p>Special Election</p><h3>Date TBD</h3></li>
<li><p>Texas – 23rd District</p><h3>Rep. Tony Gonzales</h3><p>Special Election</p><h3>Date TBD</h3></li>
<li><p>California – 14th District</p><h3>Rep. Eric Swalwell</h3><p>Succeeded August 18, 2026</p></li>
</ul><h2>Session 1</h2><li>Texas – 18th District</li><p>Succeeded February 2, 2026</p>"""
CA_VACANT = '<h2>Member Vacant</h2><p>District: 03</p><p>Party: Vacant</p>'
CA_FILLED = '<h2>Member Elected</h2><p>District: 03</p><p>Party: Republican</p>'

class VacancySourceTests(unittest.TestCase):
 def test_current_house_vacancies_only_not_successor_sworn(self):
  seats=m.parse_current_house(CLERK)
  self.assertEqual({(s['state'],s['district']) for s in seats},{('FL','20'),('TX','23')})
  self.assertTrue(all(s['sourceUrl']==m.CLERK for s in seats))
 def test_ca_assembly_status_exact_not_based_on_missing_member(self):
  seat=m.parse_ca_assembly(CA_VACANT)
  self.assertEqual((seat['state'],seat['district'],seat['status']),('CA','003','vacant'))
  self.assertIsNone(m.parse_ca_assembly(CA_FILLED))
  with self.assertRaises(ValueError):
   m.parse_ca_assembly('Some arbitrary page')
 def test_house_parser_rejects_unrelated_page(self):
  with self.assertRaises(ValueError):
   m.parse_current_house('<html><body>No official current vacancies list</body></html>')

 def test_late_term_resignations_need_no_special_election_notice(self):
  updated=CLERK.replace('<ul>',"""<ul><li>Colorado &ndash; 4th District
   Resigned December 21, 2026 <h3>Rep. Example One</h3></li>
   <li>California &ndash; 34th District Resigned December 03, 2026
   <h3>Rep. Example Two</h3></li>""")
  rows=m.parse_current_house(updated,119,date(2026,12,30))
  self.assertEqual([(s['state'],s['district']) for s in rows],[('CO','04'),('CA','34'),('FL','20'),('TX','23')])
  self.assertIn('Example One.',rows[0]['detail'])
  self.assertNotIn('CO',[s['state'] for s in m.parse_current_house(updated,119,date(2026,12,20))])
  filled=updated.replace('Example Two</h3>','Example Two</h3> Oath of Office on December 22, 2026')
  self.assertNotIn('CA',[s['state'] for s in m.parse_current_house(filled,119,date(2026,12,30))])

 def test_new_house_starts_with_zero_or_one_not_three_vacancies(self):
  first='<h1>Vacancies of the 120th Congress</h1><h2>Session 1</h2>'
  self.assertEqual(m.house_snapshot(first+'No current vacancies.',m.HANDOFF),([],120,'verified'))
  one=first+'Texas – 2nd District Resigned January 04, 2027 <h3>Rep. Example</h3>'
  rows,term,status=m.house_snapshot(one,m.HANDOFF+timedelta(days=2))
  self.assertEqual((rows[0]['district'],term,status),('02',120,'verified'))
  filled=one+' Rep. Replacement Oath of Office on January 10, 2027'
  self.assertEqual(m.house_snapshot(filled,m.HANDOFF+timedelta(days=20))[0],[])

 def test_old_list_never_reasserts_a_vacancy_in_the_next_house(self):
  self.assertEqual(len(m.house_snapshot(CLERK,m.HANDOFF-timedelta(seconds=1))[0]),2)
  self.assertEqual(m.house_snapshot(CLERK,m.HANDOFF),([],120,'pending'))
  with self.assertRaises(m.PublicationPending):m.house_snapshot(CLERK,m.HANDOFF+timedelta(days=7))

 def test_invalid_pages_still_raise_errors_during_transition(self):
  for html in ('Bad gateway','Vacancies of the 120th Congress Session 1 unexpected content',
               'Vacancies of the 120th Congress Session 1 '+CLERK):
   with self.assertRaises(ValueError):m.house_snapshot(html,m.HANDOFF)
  with self.assertRaises(ValueError):m.parse_current_house('Vacancies of the 119th Congress Session 2')

 def test_branch_push_cannot_publish_rosters_to_main(self):
  workflow=(m.BASE/'.github/workflows/refresh-legislator-rosters.yml').read_text()
  self.assertIn("push:\n    branches: [main]",workflow)
  self.assertIn("if: github.ref == 'refs/heads/main'",workflow)

if __name__=='__main__':unittest.main()
