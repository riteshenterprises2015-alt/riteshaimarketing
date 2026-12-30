'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { apiUpload } from '@/lib/api';
import { getToken } from '@/lib/auth';

interface StockField {
  key: string;
  label: string;
}

interface PreviewResponse {
  columns: string[];
  mapping: Record<string, string | null>;
  fields: StockField[];
  sampleRows: Array<Record<string, any>>;
  totalRows: number;
  errors: string[];
}

interface ImportResult {
  message: string;
  updated: number;
  created: number;
  skipped: number;
  failed: number;
  totalRows: number;
  errors: string[];
}

const SAMPLE_COLUMNS: Array<{ key: string; label: string }> = [
  { key: 'itemCode', label: 'Item Code' },
  { key: 'name', label: 'Item' },
  { key: 'company', label: 'Company' },
  { key: 'batchNo', label: 'Batch' },
  { key: 'stock', label: 'Computer Stock' },
];

export default function StockImportModal({
  open,
  sessionId,
  onClose,
  onImported,
}: {
  open: boolean;
  sessionId: string;
  onClose: () => void;
  onImported: (message: string) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<'preview' | 'import' | 'template' | null>(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setPreview(null);
    setMapping({});
    setBusy(null);
    setError('');
    setResult(null);
  }, [open]);

  const downloadTemplate = async () => {
    setBusy('template');
    setError('');
    try {
      const token = getToken();
      const res = await fetch('/api/stock-counts/import/template', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Could not download the template.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'computer-stock-sample.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      setError(e?.message || 'Could not download the template.');
    } finally {
      setBusy(null);
    }
  };

  const runPreview = async () => {
    if (!file) {
      setError('Choose an Excel or CSV file first.');
      return;
    }
    setBusy('preview');
    setError('');
    setPreview(null);
    setResult(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiUpload<PreviewResponse>('/api/stock-counts/import/preview', fd);
      setPreview(res);
      const next: Record<string, string> = {};
      for (const f of res.fields || []) next[f.key] = res.mapping?.[f.key] || '';
      setMapping(next);
    } catch (e: any) {
      setError(e?.message || 'Could not read this file.');
    } finally {
      setBusy(null);
    }
  };

  const runImport = async () => {
    if (!file || !preview) return;
    if (!mapping.stock) {
      setError('Map the Computer Stock column before importing.');
      return;
    }
    setBusy('import');
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('mapping', JSON.stringify(mapping));
      const res = await apiUpload<ImportResult>(`/api/stock-counts/${sessionId}/items/import`, fd);
      setResult(res);
      onImported(res.message || 'Computer stock imported.');
    } catch (e: any) {
      setError(e?.message || 'Could not import computer stock.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (busy === 'import') return;
        onClose();
      }}
      title="Import Computer Stock (Excel)"
      subtitle="Upload the computer / system stock sheet. Items already in this stock count are matched by Item Code, Barcode or Name + Company and their computer stock is updated; new rows are added when Import New Items is enabled."
      icon={<FileSpreadsheet className="h-4 w-4" />}
      size="2xl"
      testId="stock-import-modal"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button type="button" className="btn-secondary h-10" onClick={onClose} disabled={busy === 'import'}>
            Close
          </button>
          {!preview ? (
            <button
              type="button"
              className="btn-primary h-10"
              onClick={() => void runPreview()}
              disabled={!file || busy !== null}
              data-stock-import-preview
            >
              {busy === 'preview' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              Preview Computer Stock
            </button>
          ) : (
            <button
              type="button"
              className="btn-primary h-10"
              onClick={() => void runImport()}
              disabled={busy !== null || preview.totalRows === 0 || !!result}
              data-stock-import-submit
            >
              {busy === 'import' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Import {preview.totalRows} Row{preview.totalRows === 1 ? '' : 's'}
            </button>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        {error ? (
          <div className="alert-error" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{error}</span>
          </div>
        ) : null}
        {result ? (
          <div className="alert-success" role="status">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              {result.message} (updated {result.updated}, new {result.created}, skipped {result.skipped}, failed{' '}
              {result.failed})
            </span>
          </div>
        ) : null}

        <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="min-w-[220px] flex-1">
            <label className="label" htmlFor="stock-import-file">
              Excel / CSV file
            </label>
            <input
              id="stock-import-file"
              type="file"
              accept=".xlsx,.xls,.csv"
              className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white"
              onChange={(e) => {
                setFile(e.target.files?.[0] || null);
                setPreview(null);
                setResult(null);
                setError('');
              }}
            />
          </div>
          <button type="button" className="btn-secondary h-10" onClick={() => void downloadTemplate()} disabled={busy !== null}>
            {busy === 'template' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Download Template
          </button>
        </div>

        {preview ? (
          <>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className="badge border-slate-200 bg-white text-slate-700">{preview.columns.length} columns</span>
              <span className="badge border-emerald-200 bg-emerald-50 text-emerald-700">
                {preview.totalRows} valid stock rows
              </span>
              {preview.errors?.length ? (
                <span className="badge border-amber-200 bg-amber-50 text-amber-800">
                  {preview.errors.length} rows skipped
                </span>
              ) : null}
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Column mapping</p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {(preview.fields || []).map((f) => (
                  <div key={f.key}>
                    <label className="label" htmlFor={`stock-map-${f.key}`}>
                      {f.label}
                      {f.key === 'stock' ? <span className="text-red-500"> *</span> : null}
                    </label>
                    <select
                      id={`stock-map-${f.key}`}
                      className="input !py-2 text-sm"
                      value={mapping[f.key] || ''}
                      onChange={(e) => setMapping((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    >
                      <option value="">Not mapped</option>
                      {preview.columns.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>

            {preview.errors?.length ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <p className="font-semibold">Rows that will be skipped</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {preview.errors.slice(0, 6).map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {preview.sampleRows?.length ? (
              <div className="table-shell overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50">
                    <tr>
                      {SAMPLE_COLUMNS.map((c) => (
                        <th key={c.key} className="th">
                          {c.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {preview.sampleRows.slice(0, 8).map((r, i) => (
                      <tr key={i}>
                        {SAMPLE_COLUMNS.map((c) => (
                          <td key={c.key} className="td">
                            {r[c.key] === null || r[c.key] === undefined || r[c.key] === ''
                              ? '—'
                              : c.key === 'stock'
                                ? r[c.key]
                                : String(r[c.key]).slice(0, 40)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </>
        ) : (
          <p className="text-xs leading-relaxed text-slate-500">
            Columns supported: Item Code, Barcode, Item Name, Company, Group, Category, Rack No, Unit 1, Unit 2, MRP,
            Rate, GST %, HSN, Batch No, Expiry Date and Computer Stock. Column mapping is detected automatically from
            the header row and can be changed before importing.
          </p>
        )}
      </div>
    </Modal>
  );
}
