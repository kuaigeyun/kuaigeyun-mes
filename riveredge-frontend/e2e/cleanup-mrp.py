"""一次性清理：删除测试遗留的 MRP 需求并解除订单删除阻塞。"""
import json, urllib.request

token = json.load(urllib.request.urlopen(
    urllib.request.Request(
        'http://127.0.0.1:8200/api/v1/auth/login',
        data=json.dumps({'username': 'xiaofeng', 'password': '12345678', 'tenant_id': 3}).encode(),
        headers={'Content-Type': 'application/json'},
    )
))['access_token']

h = {'Authorization': f'Bearer {token}', 'X-Tenant-ID': '3', 'X-Client-Channel': 'pc'}

def req(method, path, body=None):
    r = urllib.request.Request(
        'http://127.0.0.1:8200/api/v1/apps/kuaizhizao' + path,
        data=json.dumps(body).encode() if body is not None else None,
        headers=h, method=method)
    try:
        with urllib.request.urlopen(r, timeout=120) as resp:
            return resp.status, json.loads(resp.read().decode() or '{}')
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode() or '{}')

def find_demands():
    found = []
    for page in range(1, 4):
        s, b = req('GET', f'/demands?limit=100&skip={(page - 1) * 100}')
        if s >= 400:
            print('demand list failed:', s, str(b)[:150])
            break
        items = b.get('data') or b.get('items') or []
        if not items:
            break
        for it in items:
            if 'MRP20261023' in str(it.get('demand_code', '')):
                found.append(it)
    return found

demands = find_demands()
print('MRP demands found:', len(demands))
for it in demands:
    s2, b2 = req('DELETE', f"/demands/{it['id']}")
    print('delete demand', it['id'], it.get('demand_code'), '->', s2, str(b2)[:150])

for oid in [4233, 4234, 4235, 4236, 4237]:
    s3, b3 = req('DELETE', f'/sales-orders/{oid}')
    print('delete order', oid, '->', s3, str(b3)[:150])
