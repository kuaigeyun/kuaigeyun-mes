import { describe, expect, it } from 'vitest';
import type { DocumentTraceResponse } from '../../services/documentRelations';
import { traceResponseToFlowGraphData } from './traceToGraph';

describe('traceResponseToFlowGraphData', () => {
  it('keeps sales_order as upstream of sales_delivery', () => {
    const trace: DocumentTraceResponse = {
      document_type: 'sales_delivery',
      document_id: 2,
      document_code: 'XSFH1',
      upstream_chain: [
        {
          document_type: 'sales_order',
          document_id: 1,
          document_code: 'XS1',
          level: 1,
          children: [],
        },
      ],
      downstream_chain: [],
    };
    const { nodes, edges } = traceResponseToFlowGraphData(trace, (m) => m.document_code || '');
    expect(nodes.map((n) => n.id).sort()).toEqual(['sales_delivery-2', 'sales_order-1']);
    expect(edges).toEqual([{ source: 'sales_order-1', target: 'sales_delivery-2' }]);
  });
});
