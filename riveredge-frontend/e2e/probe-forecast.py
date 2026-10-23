"""探测销售预测 create 是否挂起：30s 超时观察。"""
import json, time, urllib.request

token = json.loads(urllib.request.urlopen(urllib.request.Request(
    'http://127.0.0.1:8200/api/v1/auth/login',
    data=json.dumps({'username': 'xiaofeng', 'password': '12345678', 'tenant_id': 3}).encode(),
    headers={'Content-Type': 'application/json'},
)).read())['access_token']

h = {'Authorization': f'Bearer {token}', 'X-Tenant-ID': '3', 'X-Client-Channel': 'pc',
     'Content-Type': 'application/json; charset=utf-8'}

# 1. 普通 GET 是否卡
t0 = time.time()
try:
    r = urllib.request.urlopen(urllib.request.Request(
        'http://127.0.0.1:8200/api/v1/apps/kuaizhizao/dashboard/statistics', headers=h), timeout=15)
    print('GET dashboard: %d in %.1fs' % (r.status, time.time() - t0))
except Exception as e:
    print('GET dashboard FAILED in %.1fs: %s' % (time.time() - t0, str(e)[:120]))

# 2. 预测 create（无明细，最短路径）
body = json.dumps({
    'forecast_code': 'TEST-SALE-SF-P1', 'forecast_name': 'TEST-SALE预测-P1',
    'forecast_type': 'MTS', 'forecast_period': '月',
    'start_date': '2026-11-01', 'end_date': '2026-12-31',
}).encode()
t0 = time.time()
try:
    r = urllib.request.urlopen(urllib.request.Request(
        'http://127.0.0.1:8200/api/v1/apps/kuaizhizao/sales-forecasts', data=body,
        headers=h, method='POST'), timeout=45)
    data = json.loads(r.read().decode())
    print('POST forecast: %d in %.1fs id=%s status=%s' % (r.status, time.time() - t0, data.get('id'), data.get('status')))
    if data.get('id'):
        # 立即撤审删除
        for ep in [f"/sales-forecasts/{data['id']}/withdraw-approval", f"/sales-forecasts/{data['id']}"]:
            mm = 'POST' if 'withdraw' in ep else 'DELETE'
            rr = urllib.request.Request('http://127.0.0.1:8200/api/v1/apps/kuaizhizao' + ep,
                                        data=b'{}' if mm == 'POST' else None, headers=h, method=mm)
            try:
                resp = urllib.request.urlopen(rr, timeout=30)
                print('cleanup %s: %d' % (ep, resp.status))
            except urllib.error.HTTPError as e:
                print('cleanup %s: %d' % (ep, e.code))
except Exception as e:
    print('POST forecast FAILED in %.1fs: %s' % (time.time() - t0, str(e)[:160]))
