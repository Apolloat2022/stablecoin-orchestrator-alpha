import PDFDocument from 'pdfkit';
import type { AuditTrace } from '../types/audit';

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) {
    return '"' + value.replace(/"/g, '""') + '"';
  }
  return value;
}

const CSV_HEADERS = [
  'sequence',
  'timestamp',
  'txId',
  'txHash',
  'event',
  'previousStatus',
  'newStatus',
  'amlScore',
  'amlResult',
  'rulesTriggered',
  'actor',
  'traceHash',
];

export function tracesToCsv(traces: AuditTrace[]): string {
  const rows = [CSV_HEADERS.join(',')];
  for (const t of traces) {
    rows.push(
      [
        String(t.sequence),
        t.timestamp,
        t.txId,
        t.txHash,
        t.event,
        t.previousStatus ?? '',
        t.newStatus ?? '',
        t.amlSnapshot.score === null ? '' : String(t.amlSnapshot.score),
        t.amlSnapshot.result ?? '',
        t.amlSnapshot.rulesTriggered.join('; '),
        t.actor,
        t.traceHash,
      ]
        .map(csvEscape)
        .join(',')
    );
  }
  return rows.join('\r\n') + '\r\n';
}

interface ExportMeta {
  generatedAt: string;
  chainStatus: string;
}

const COLS = { seq: 40, time: 75, event: 175, status: 290, score: 385, actor: 435, hash: 570 };
const PAGE_BOTTOM = 555;

function drawHeaderRow(doc: PDFKit.PDFDocument): void {
  const y = doc.y;
  doc.fontSize(8).fillColor('#000').font('Helvetica-Bold');
  doc.text('Seq', COLS.seq, y, { width: 30 });
  doc.text('Timestamp (UTC)', COLS.time, y, { width: 95 });
  doc.text('Event', COLS.event, y, { width: 110 });
  doc.text('Status Transition', COLS.status, y, { width: 90 });
  doc.text('AML', COLS.score, y, { width: 45 });
  doc.text('Actor', COLS.actor, y, { width: 130 });
  doc.text('Trace Hash', COLS.hash, y, { width: 100 });
  doc.font('Helvetica');
  doc.moveDown(0.5);
  doc.moveTo(40, doc.y).lineTo(800, doc.y).strokeColor('#cccccc').stroke();
  doc.moveDown(0.3);
}

export function tracesToPdf(traces: AuditTrace[], meta: ExportMeta): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4', layout: 'landscape' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(16).fillColor('#0f172a').text('Stablecoin Treasury — Audit Trail Export');
    doc.moveDown(0.3);
    doc
      .fontSize(9)
      .fillColor('#555555')
      .text(
        `Generated: ${meta.generatedAt}    Chain integrity: ${meta.chainStatus}    Records: ${traces.length}`
      );
    doc.moveDown(1);

    drawHeaderRow(doc);

    for (const t of traces) {
      if (doc.y > PAGE_BOTTOM) {
        doc.addPage();
        drawHeaderRow(doc);
      }
      const y = doc.y;
      doc.fontSize(7.5).fillColor('#111111');
      doc.text(String(t.sequence), COLS.seq, y, { width: 30 });
      doc.text(t.timestamp.replace('T', ' ').replace('Z', ''), COLS.time, y, { width: 95 });
      doc.text(t.event, COLS.event, y, { width: 110 });
      doc.text(`${t.previousStatus ?? '—'} → ${t.newStatus ?? '—'}`, COLS.status, y, { width: 90 });
      doc.text(t.amlSnapshot.score === null ? '—' : String(t.amlSnapshot.score), COLS.score, y, {
        width: 45,
      });
      doc.text(t.actor, COLS.actor, y, { width: 130 });
      doc.text(t.traceHash.slice(0, 16) + '…', COLS.hash, y, { width: 100 });
      doc.moveDown(0.55);
    }

    doc.moveDown(1);
    doc
      .fontSize(8)
      .fillColor('#888888')
      .text(
        'This export is a point-in-time snapshot of an append-only, hash-chained audit log. ' +
          'Chain integrity was verified at export time; any subsequent tampering with the source log ' +
          'would be detected by re-running the verification endpoint.',
        40,
        doc.y,
        { width: 760 }
      );

    doc.end();
  });
}
