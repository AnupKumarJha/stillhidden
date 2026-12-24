"""Reference implementation of the hold-out test, run on the frozen file only."""
import csv,math,collections,sys,json,os
p=sys.argv[1];R=[]
for r in csv.DictReader(open(p)): R.append((int(r['square']),int(r['observer']),int(r['day']),float(r['minute']),float(r['x_m']),float(r['y_m']),int(r['species'])))
S=collections.defaultdict(list)
for i,r in enumerate(R):S[r[0]].append(i)
def med(v):
    v=sorted(v);n=len(v);return v[n//2] if n%2 else (v[n//2-1]+v[n//2])/2
def q(v,p):v=sorted(v);return v[min(len(v)-1,int(p*len(v)))]
def d(i,g):return math.hypot(R[i][4]-g[0],R[i][5]-g[1])
def mid(js):return med([R[j][4] for j in js]),med([R[j][5] for j in js])
M=lambda x:x//30
rules={
 'nearest in time, same person, same day':lambda i,j:R[i][1]==R[j][1] and R[i][2]==R[j][2],
 'same person, same day':lambda i,j:R[i][1]==R[j][1] and R[i][2]==R[j][2],
 'same day, person withheld':lambda i,j:R[i][2]==R[j][2],
 'same person, same 30 days':lambda i,j:R[i][1]==R[j][1] and M(R[i][2])==M(R[j][2]),
 'same 30 days, person withheld':lambda i,j:M(R[i][2])==M(R[j][2]),
 'no link, middle of the open records in the square':lambda i,j:True}
res={'centre of the square':[d(i,(10000,10000)) for i in range(len(R))]}
for k,(name,f) in enumerate(rules.items()):
    e=[]
    for i in range(len(R)):
        js=[j for j in S[R[i][0]] if j!=i and R[j][6]!=R[i][6] and f(i,j)]
        if not js: continue
        if k==0:
            b=min(js,key=lambda j:(abs(R[j][3]-R[i][3]),j));e.append(d(i,R[b][4:6]))
        else:e.append(d(i,mid(js)))
    res[name]=e
o={}
for k,v in res.items():
    o[k]=dict(tested=len(v),median=round(med(v),1),p90=round(q(v,.9),1),within100=round(sum(x<100 for x in v)/len(v),4),within1000=round(sum(x<1000 for x in v)/len(v),4));print(k.ljust(52),o[k])
json.dump(o,open(os.path.splitext(p)[0]+'.expected.json','w'),indent=1)
