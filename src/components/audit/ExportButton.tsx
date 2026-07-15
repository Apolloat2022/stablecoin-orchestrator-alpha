'use client';

import { useState } from 'react';

export function ExportButton() {
  const [open, setOpen] = useState(false);

  function download(format: 'csv' | 'pdf') {
    const link = document.createElement('a');
    link.href = `/api/audit/export?format=${format}`;
    link.click();
    setOpen(false);
  }

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="rounded-md bg-sky-500/90 px-4 py-2 text-sm font-medium text-slate-950 transition-colors hover:bg-sky-400"
      >
        Export to Auditor
      </button>
      {open && (
        <div className="absolute right-0 z-10 mt-1 w-40 overflow-hidden rounded-md border border-white/10 bg-[#0f1a2e] shadow-xl">
          <button
            onClick={() => download('csv')}
            className="block w-full px-4 py-2 text-left text-sm text-slate-300 hover:bg-white/5"
          >
            Export as CSV
          </button>
          <button
            onClick={() => download('pdf')}
            className="block w-full px-4 py-2 text-left text-sm text-slate-300 hover:bg-white/5"
          >
            Export as PDF
          </button>
        </div>
      )}
    </div>
  );
}
