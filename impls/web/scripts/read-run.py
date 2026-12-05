# 플레이 기록(runs/*.json) 요약 읽기. 사용: python impls/web/scripts/read-run.py impls/web/runs/<파일>.json
# P25(v25) 기록 기준. 다른 판은 summary 키가 다를 수 있다.
import json,sys
from collections import Counter
d=json.load(open(sys.argv[1],encoding='utf-8')); s=d['summary']
print('date',d['date'],'answers',json.dumps(d['answers'],ensure_ascii=False))
R=s['rise']
for a in R['attempts']: print('att',json.dumps(a,ensure_ascii=False)[:300])
print('owned',R['owned']); print('buys',[(b['at'],b['id'],b['lv']) for b in R['buys']])
for k in ['result','time','day','pop','maxPop','beds','immigrants','died','jobs','wood','stone','gathered','queued','built','rebuildQ','rebuilt','cancels','queueLeft','fenceSegs','fenceBuilt','fenceBroken','towers','stage','clears','terr','cells','quota','menus','buildMenus','army','wild25']:
    print(k, json.dumps(s.get(k),ensure_ascii=False))
print('days'); [print(' ',json.dumps(x,ensure_ascii=False)) for x in s['days']]
E=d['log']['events']; print('events',len(E), Counter(e['type'] for e in E).most_common())
for e in E:
    if e['type'] in ('boss','bossDown','repairQ','repaired','ruined','attempt','fall','stageClear','dawn','flag','menu','editOpen','edit') or (e['type']=='news' and any(w in e.get('text','') for w in ['수리','무너','클리어','바닥','모자'])):
        print(json.dumps(e,ensure_ascii=False)[:180])
