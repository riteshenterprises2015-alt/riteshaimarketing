'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, Loader2, Upload } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { apiUpload } from '@/lib/api';
import { getToken } from '@/lib/auth';

interface ImportField {
  key: string;
  label: string;
  required?: boolean;
}

interface PreviewResponse {
  columns: string[];
  mapping: Record<string, string | null>;
  fields: ImportField[];
  sampleRows: Array<Record<string, any>>;
  totalRows: number;
  errors: string[];
}

const inputCls = 'input !py-2';
const selectCls = 'input !py-2 text-sm';

/** Excel import modal for Outstanding bills (standard template + legacy party-grouped sheet). */
export default function OutstandingImportModal({
  open,
  onClose,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  onImported: (message: string) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<'preview' | 'import' | 'template' | null>(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState<any | null>(null);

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
      const res = await fetch('/api/deals/outstanding/import/template', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Could not download the template.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'outstanding-import-sample.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err?.message || 'Could not download the template.');
    } finally {
      setBusy(null);
    }
  };

  const runPreview = async () => {
    if (!file) {
      setError('Choose an .xlsx or .csv file first.');
      return;
    }
    setBusy('preview');
    setError('');
    setPreview(null);
    setResult(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiUpload<PreviewResponse>('/api/deals/outstanding/import/preview', fd);
      setPreview(res);
      const next: Record<string, string> = {};
      for (const f of res.fields || []) next[f.key] = res.mapping?.[f.key] || '';
      setMapping(next);
    } catch (err: any) {
      setError(err?.message || 'Could not read this file.');
    } finally {
      setBusy(null);
    }
  };

  const runImport = async () => {
    if (!file || !preview) return;
    setBusy('import');
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('mapping', JSON.stringify(mapping));
      const res = await apiUpload<any>('/api/deals/outstanding/import', fd);
      setResult(res);
      onImported(res?.message || 'Outstanding import complete.');
    } catch (err: any) {
      setError(err?.message || 'Could not import this file.');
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
      title="Import Outstanding from Excel"
      subtitle="Upload .xlsx / .csv in the Bill No, Bill Date, Remark, Bill Value, Recd, Due format. Old party-grouped statements are also supported."
      icon={<Upload className="h-4 w-4" />}
      size="xl"
      testId="outstanding-import-modal"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button type="button" className="btn-secondary h-10" onClick={onClose} disabled={busy === 'import'}>
            Close
          </button>
          {!preview ? (
            <button type="button" className="btn-primary h-10" onClick={() => void runPreview()} disabled={!file || busy !== null} data-outstanding-preview>
              {busy === 'preview' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              Preview Import
            </button>
          ) : (
            <button
              type="button"
              className="btn-primary h-10"
              onClick={() => void runImport()}
              disabled={busy !== null || preview.totalRows === 0 || !!result}
              data-outstanding-import-submit
            >
              {busy === 'import' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Import {preview.totalRows} Bill{preview.totalRows === 1 ? '' : 's'}
            </button>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        {error ? (
          <div className="alert-error" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}
        {result ? (
          <div className="alert-success" role="status">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{result.message}</span>
          </div>
        ) : null}

        <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="min-w-[220px] flex-1">
            <label className="label" htmlFor="outstanding-import-file">
              Excel / CSV file
            </label>
            <input
              id="outstanding-import-file"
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
              <span className="badge border-emerald-200 bg-emerald-50 text-emerald-700">{preview.totalRows} valid bill rows</span>
              {preview.errors?.length ? (
                <span className="badge border-amber-200 bg-amber-50 text-amber-800">{preview.errors.length} warnings</span>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {(preview.fields || []).map((f) => (
                <div key={f.key}>
                  <label className="label" htmlFor={`outstanding-map-${f.key}`}>
                    {f.label}
                    {f.required ? <span className="text-red-500"> *</span> : null}
                  </label>
                  <select
                    id={`outstanding-map-${f.key}`}
                    className={selectCls}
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

            {preview.errors?.length ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <p className="font-semibold">Rows that will be skipped</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {preview.errors.slice(0, 8).map((e, i) => (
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
                      <th className="th">Outlet</th>
                      <th className="th">Bill No</th>
                      <th className="th">Bill Date</th>
                      <th className="th">Remark</th>
                      <th className="th text-right">Bill Value</th>
                      <th className="th text-right">Recd</th>
                      <th className="th text-right">Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {preview.sampleRows.slice(0, 8).map((r) => (
                      <tr key={r.rowNumber}>
                        <td className="td">{r.outletName}</td>
                        <td className="td font-semibold">{r.billNo}</td>
                        <td className="td">{r.billDate || '—'}</td>
                        <td className="td">{r.remark || '—'}</td>
                        <td className="td text-right">{r.billValue}</td>
                        <td className="td text-right">{r.recd}</td>
                        <td className="td text-right font-semibold">{r.due}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </>
        ) : (
          <p className="text-xs leading-relaxed text-slate-500">
            The import creates missing outlets automatically and skips a bill when the same Bill No already exists for that outlet.
            Bill Value = total bill amount, Recd = amount received, Due = balance. Use Download Template for the exact column format.
          </p>
        )}
      </div>
    </Modal>
  );
}
