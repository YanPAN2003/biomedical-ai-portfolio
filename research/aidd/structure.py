import json, pathlib, math, hashlib
import numpy as np
BASE=pathlib.Path(__file__).resolve().parent
P=BASE/'data'/'3hs4.pdb'
def run():
    raw=P.read_text().splitlines()
    def read(l): return {'serial':int(l[6:11]),'name':l[12:16].strip(),'res':l[17:20].strip()+l[22:26].strip(),'e':l[76:78].strip(),'x':float(l[30:38]),'y':float(l[38:46]),'z':float(l[46:54])}
    def point(a): return np.array([a['x'],a['y'],a['z']])
    prot=[read(l) for l in raw if l.startswith('ATOM  ') and l[21]=='A' and l[16] in ' A' and l[76:78].strip() not in ('H','D')]
    zinc=[read(l) for l in raw if l.startswith('HETATM') and l[17:20].strip()=='ZN' and l[21]=='A']
    out={'id':'3HS4','ca':[a for a in prot if a['name']=='CA'],'zinc':zinc,'sites':[],'sha256':hashlib.sha256(P.read_bytes()).hexdigest()}
    for num in ['701','702','703']:
        lig=[read(l) for l in raw if l.startswith('HETATM') and l[17:20]=='AZM' and l[21]=='A' and l[22:26].strip()==num and l[16] in ' A' and l[76:78].strip() not in ('H','D')]
        L=np.array([point(a) for a in lig]); ids={a['serial']:i for i,a in enumerate(lig)}
        bonds=set()
        for l in raw:
            if l.startswith('CONECT'):
                v=[int(l[i:i+5]) for i in range(6,len(l),5) if l[i:i+5].strip().isdigit()]
                if v and v[0] in ids:
                    for j in v[1:]:
                        if j in ids:bonds.add(tuple(sorted((ids[v[0]],ids[j]))))
        pocket=[]; contacts=[]
        for a in prot:
            d=np.linalg.norm(L-point(a),axis=1); j=int(d.argmin())
            if d[j]<=6:pocket.append(a)
            if d[j]<=4:contacts.append({'a':a,'lig':j,'distance':round(float(d[j]),3)})
        zdist=min(float(np.linalg.norm(L-point(a),axis=1).min()) for a in zinc)
        out['sites'].append({'id':num,'atoms':lig,'bonds':sorted(bonds),'pocket':pocket,'contacts':sorted(contacts,key=lambda a:a['distance']),'zinc_distance':round(zdist,3),'center':L.mean(0).tolist()})
    out['sites'].sort(key=lambda a:a['zinc_distance'])
    for site in out['sites']: print(site['id'],len(site['atoms']),len(site['bonds']),len(site['pocket']),len(site['contacts']),site['zinc_distance'])
    (BASE/'output'/'scene.json').write_text(json.dumps(out,separators=(',',':')),encoding='utf-8')
if __name__=='__main__':run()
