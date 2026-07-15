import { NextRequest, NextResponse } from 'next/server';
import { readAllTraces, verifyChain, appendAuditTrace } from '@/lib/audit/auditWriter';
import { tracesToCsv, tracesToPdf } from '@/lib/audit/exporter';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const format = (searchParams.get('format') ?? 'csv').toLowerCase();

  const traces = await readAllTraces();
  const integrity = await verifyChain();

  // The export action itself is logged, so the audit trail is
  // self-referential — an auditor can see every time the trail was pulled.
  await appendAuditTrace({
    txId: 'SYSTEM',
    txHash: '0x' + '0'.repeat(64),
    event: 'AUDIT_EXPORTED',
    previousStatus: null,
    newStatus: null,
    amlSnapshot: { score: null, result: null, rulesTriggered: [] },
    actor: 'system:export-service',
  });

  const generatedAt = new Date().toISOString();

  if (format === 'pdf') {
    const buffer = await tracesToPdf(traces, { generatedAt, chainStatus: integrity.status });
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="audit-trail-${Date.now()}.pdf"`,
      },
    });
  }

  const csv = tracesToCsv(traces);
  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="audit-trail-${Date.now()}.csv"`,
    },
  });
}
