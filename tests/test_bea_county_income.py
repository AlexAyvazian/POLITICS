import io
import sys
import unittest
import zipfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1] / 'scripts'))
from update_bea_county_income import build_snapshot

HEADER='GeoFIPS,GeoName,Region,TableName,LineCode,IndustryClassification,Description,Unit,2024,2025\n'
def archive(*rows):
    z=io.BytesIO()
    with zipfile.ZipFile(z,'w') as out:
        out.writestr('CAINC1__ALL_AREAS_1969_2025.csv',HEADER+'\n'.join(rows))
    return z.getvalue()

class BEACountyTests(unittest.TestCase):
    def test_latest_year_and_correct_line_state_and_county_without_guessing(self):
        data=archive(' "06000",California,8,CAINC1,3,...,Per capita personal income,Dollars,80000,90000',
                     ' "06019","Fresno, CA",8,CAINC1,3,...,Per capita personal income,Dollars,58000,59623',
                     ' "06019","Fresno, CA",8,CAINC1,1,...,Personal income,Thousands of dollars,999999,888888',
                     ' "51600","Fairfax city, VA",5,CAINC1,3,...,Per capita personal income,Dollars,45000,(NA)',
                     ' "91000",New England,1,CAINC1,3,...,Per capita personal income,Dollars,80000,90000')
        result=build_snapshot(data,'2026-12-30T00:00:00Z',min_counties=1,min_states=1)
        self.assertEqual(result['year'],2025)
        self.assertEqual(result['counties']['06019']['perCapitaPersonalIncome'],59623)
        self.assertEqual(result['states']['06']['perCapitaPersonalIncome'],90000)
        self.assertNotIn('51600',result['counties'])
        self.assertNotIn('91',result['states'])
    def test_rejects_incomplete_or_duplicate_rows(self):
        data=archive(' "06019","Fresno, CA",8,CAINC1,3,...,Per capita personal income,Dollars,58000,59623')
        with self.assertRaises(ValueError): build_snapshot(data,'2026-12-30T00:00:00Z')
        with self.assertRaises(ValueError): build_snapshot(archive(*([' "06019","Fresno, CA",8,CAINC1,3,...,Per capita personal income,Dollars,58000,59623']*2)),'2026-12-30T00:00:00Z',min_counties=1,min_states=0)
