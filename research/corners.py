from geographiclib.geodesic import Geodesic
g=Geodesic.WGS84
print('level,lat,corner_lat,corner_lon,metres')
for level,places in ((1,0),(.1,1),(.01,2),(.001,3)):
    for k in range(25):
        lat=round(round(k*3.74*(1 if k%2 else -1)/level)*level,places)
        for s in (-1,1):
            c=max(-90,min(90,lat+s*level/2))
            print(f"{level},{lat:.{places}f},{c:.4f},{level/2:g},{g.Inverse(lat,0,c,level/2)['s12']:.4f}")
