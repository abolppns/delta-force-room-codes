import json, pathlib, unittest
R=pathlib.Path(__file__).resolve().parents[1]
class Snapshot(unittest.TestCase):
    def test_data(self):
        d=json.loads((R/'data/missions.json').read_text())
        self.assertEqual(d['status'],'partial'); self.assertEqual(d['snapshot_date'],'2026-12-21')
        self.assertEqual(len(d['missions']),12)
        fate=[m for m in d['missions'] if m['category']=='fate-contract']; self.assertEqual(len(fate),7)
        for k in ['modes','az3_event','season','events','fate','store','departments','blacksite','collection','achievements','lore','desmoulins']:
            self.assertTrue(d['sections'][k],k)
        blob=json.dumps(d)
        for bad in ['Visitor0001 is typing','246 ms','2,748K']:
            self.assertNotIn(bad,blob)
    def test_pages_and_i18n(self):
        for fn in ['operations.html','ops-az3.html','market.html','blacksite.html','collectibles.html','operators.html','missions.html']:
            s=(R/'web'/fn).read_text(); self.assertIn('snapshot.js',s,fn); self.assertNotIn(' style=',s,fn)
        en=json.loads((R/'web/i18n/en.json').read_text()); fa=json.loads((R/'web/i18n/fa.json').read_text())
        self.assertEqual(set(en['snapshot']),set(fa['snapshot']))
        js=(R/'web/assets/js/snapshot.js').read_text(); self.assertNotIn('innerHTML',js)
if __name__=='__main__': unittest.main()
