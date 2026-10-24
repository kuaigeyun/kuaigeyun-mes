"""检查销售模块测试数据残留（合同/评审/预测/订单/需求）。"""
import json, urllib.request

token = json.loads(urllib.request.urlopen(urllib.request.Request(
    'http://127.0.0.1:8200/api/v1/auth/login',
    data=json.dumps({'username': 'xiaofeng', 'password': '12345678', 'tenant_id': 3}).encode(),
    headers={'Content-Type': 'application/json'},
)).read())['access_token']

h = {'Authorization': f'Bearer {token}', 'X-Tenant-ID': '3', 'X-Client-Channel': 'pc',
     'Content-Type': 'application/json; charset=utf-8'}

def req(path):
    r = urllib.request.Request('http://127.0.0.1:8200/api/v1/apps/kuaizhizao' + path, headers=h, method='GET')
    try:
        return json.loads(urllib.request.urlopen(r, timeout=30).read().decode() or '{}')
    except urllib.error.HTTPError as e:
        return json.loads(e.read().decode() or '{}')

for label, path in [
    ('合同', '/sales-contracts?limit=10'),
    ('评审', '/sales-reviews?limit=10'),
    ('预测', '/sales-forecasts?limit=10'),
    ('订单', '/sales-orders?limit=10'),
]:
    b = req(path)
    for o in b.get('data') or []:
        blob = json.dumps(o, ensure_ascii=False)
        if 'TEST-SALE' in blob or o.get('customer_name') in ('TEST', 'X') or o.get('customer_id') == 999999:
            print('%s 残留: id=%s code=%s status=%s created=%s' % (
                label, o.get('id'), o.get('contract_code') or o.get('review_code') or o.get('forecast_code') or o.get('order_code'),
                o.get('status'), o.get('created_at')))
print('done')
