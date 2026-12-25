"""Tests frozen public evidence and coordinates without model or sequence downloads."""
import json,math,unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]/'docs/works/antibody-computational'
class AntibodyEvidence(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.r=json.loads((ROOT/'results.json').read_text());cls.v=json.loads((ROOT/'viewer-data.json').read_text())
    def test_raw_and_independent_repertoire(self):
        self.assertEqual(self.r['raw_qc']['paired_reads'],2176721)
        self.assertEqual(self.r['raw_qc']['id_mismatch'],0)
        self.assertEqual(self.r['airr']['rows'],16874)
        self.assertEqual(self.r['airr']['pairs']['one_H_one_L'],8437)
        self.assertEqual(self.r['reference_sensitivity']['n'],1000)
        self.assertEqual(self.r['reference_sensitivity']['changed']['v_call'],13)
        self.assertEqual(self.r['anarcii']['success']+self.r['anarcii']['no_call'],1000)
        self.assertEqual(self.r['anarcii']['cdr3_exact'],999)
    def test_model_checks(self):
        self.assertEqual(len(self.r['proteinmpnn']),64)
        self.assertEqual(len(self.r['antifold']),4)
        self.assertEqual(set(self.v),{'3K1K','3G9A','7E53','9WPI'})
        for p,s in self.v.items():
            r=next(x for x in self.r['structure'] if x['pdb']==p)
            self.assertEqual(len(s['pairs']),r['matched'])
            self.assertEqual(len(s['experimental']),r['experimental'])
            self.assertEqual(len(s['predicted']),r['prediction'])
            self.assertTrue(s['cdr3_indices'])
            for points in (s['experimental'],s['predicted'],s['antigen']):
                self.assertTrue(all(len(x)==3 and all(math.isfinite(z) for z in x) for x in points))
            errors=[]
            for a,b,e in s['pairs']:
                err=math.dist(s['predicted'][a],s['experimental'][b]);self.assertAlmostEqual(err,e,delta=.003);errors.append(err)
            self.assertAlmostEqual(math.sqrt(sum(e*e for e in errors)/len(errors)),r['rmsd'],delta=.002)
    def test_no_private_sequence_exports(self):
        self.assertNotIn('sequence_id',json.dumps(self.r))
        for name in ('index.html','workbench.js','workbench.css','cover.png','evidence.png'):
            self.assertTrue((ROOT/name).is_file())
if __name__=='__main__':unittest.main()
