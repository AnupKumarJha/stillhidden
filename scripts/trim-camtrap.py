"""Produce the redistribution subset. The source package stays outside git."""
import json, csv, sys, pathlib
src = pathlib.Path(sys.argv[1])
out = pathlib.Path('data/camtrap')
package = json.loads((src/'datapackage.json').read_text())
# Whitelist rather than trying to guess where contributor details occur.
desc = {k: package[k] for k in ('name','version','created','coordinatePrecision')}
desc['resources'] = [dict(name=r['name'], path=r['path']) for r in package['resources'] if r.get('path')]
(out/'datapackage.json').write_text(json.dumps(desc,indent=2)+'\n')
def read(name):
    return list(csv.DictReader((src/(name+'.csv')).open()))
def write(name, rows):
    with (out/(name+'.csv')).open('w') as f:
        w = csv.DictWriter(f, fieldnames=rows[0],lineterminator='\n')
        w.writeheader()
        for r in rows:
            for k in r:
                if k in ('setupBy','classifiedBy'): r[k]='observer 1'
                if 'comment' in k.lower(): r[k]=''
                if k=='filePath': r[k]=pathlib.Path(r[k]).name
            w.writerow(r)
    print(name,len(rows))
obs = [r for r in read('observations') if r['scientificName']!='Homo sapiens' and r['observationType'] not in ('human','vehicle')]
ids = {r['mediaID'] for r in obs}
write('observations',obs)
write('deployments',read('deployments'))
write('media',[r for r in read('media') if r['mediaID'] in ids])
polecats=[r for r in obs if r['scientificName']=='Mustela putorius']
print('polecats',len(polecats),'deployments',len({r['deploymentID'] for r in polecats}))
