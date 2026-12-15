import { describe, expect, it, vi } from 'vitest';
import { buildDataPolicySavePayload, defaultCustomPayloadForResource } from './dataPolicySave';
import type { DataPermissionPolicy } from '../../../../services/role';

vi.mock('../../../../utils/appContributions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../utils/appContributions')>();
  return {
    ...actual,
    contributedDataPolicyCustomPayload: vi.fn((resource: string) =>
      resource === 'app:registered' ? { resolver: 'sample' } : undefined,
    ),
  };
});

const granted = new Set(['app:a', 'app:b', 'app:c']);

function policy(
  resource: string,
  scope: DataPermissionPolicy['scope_type'],
  scope_payload?: Record<string, unknown>,
): DataPermissionPolicy {
  return {
    uuid: `u-${resource}`,
    role_uuid: 'role-1',
    resource,
    scope_type: scope,
    scope_payload,
  };
}

describe('buildDataPolicySavePayload', () => {
  it('keeps applied policies and does not invent scopes for resources without one', () => {
    const payload = buildDataPolicySavePayload({
      dataPolicies: [policy('app:a', 'scope_self'), policy('app:b', 'scope_all')],
      grantedKeys: granted,
    });
    expect(payload).toEqual([
      { resource: 'app:a', scope_type: 'scope_self', scope_payload: undefined },
      { resource: 'app:b', scope_type: 'scope_all', scope_payload: undefined },
    ]);
  });

  it('drops policies outside the granted function resources', () => {
    const payload = buildDataPolicySavePayload({
      dataPolicies: [policy('app:a', 'scope_department'), policy('app:z', 'scope_self')],
      grantedKeys: granted,
    });
    expect(payload).toEqual([
      { resource: 'app:a', scope_type: 'scope_department', scope_payload: undefined },
    ]);
  });

  it('keeps custom payload only for custom scope', () => {
    const custom = { resolver: 'partner', dimension: 'manufacturer', code_field: 'manufacturer_code' };
    const payload = buildDataPolicySavePayload({
      dataPolicies: [
        policy('app:a', 'scope_custom', custom),
        policy('app:b', 'scope_self', custom),
      ],
      grantedKeys: granted,
    });
    expect(payload).toEqual([
      { resource: 'app:a', scope_type: 'scope_custom', scope_payload: custom },
      { resource: 'app:b', scope_type: 'scope_self', scope_payload: undefined },
    ]);
  });

  it('takes the custom-scope default payload from what an app registered for the resource', () => {
    expect(defaultCustomPayloadForResource('app:registered')).toEqual({ resolver: 'sample' });
    expect(defaultCustomPayloadForResource('app:a')).toBeUndefined();
  });
});
