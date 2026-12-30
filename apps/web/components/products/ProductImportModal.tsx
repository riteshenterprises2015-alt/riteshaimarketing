'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Loader2, Upload } from 'lucide-react';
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
  sampleRows: Array<Record<string, string>>;
  totalRows: number;
  headerRow?: number;
}

interface ImportResult {
  message: string;
  created: number;
  updated: number;
  skipped: number;
  errors: string[];
  total: number;
}

export default function ProductImportModal({
  open,
  onClose,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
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
      const res = await fetch('/api/settings/business-profile/products/import/template', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Could not download the template.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'product-master-bulk-items.xlsx';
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
      const res = await apiUpload<PreviewResponse>('/api/settings/business-profile/products/import/preview', fd);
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
    if (!mapping.name) {
      setError('Map the "Item Name" column before importing.');
      return;
    }
    setBusy('import');
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('mapping', JSON.stringify(mapping));
      const res = await apiUpload<ImportResult>('/api/settings/business-profile/products/import', fd);
      setResult(res);
      onImported();
    } catch (e: any) {
      setError(e?.message || 'Could not import this file.');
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
      title="Bulk Import Items"
      subtitle="Import products from Excel / CSV. Existing items are matched by Item Code, Barcode or Name + Company and updated; new rows are added."
      icon={<FileSpreadsheet className="h-4 w-4" />}
      size="2xl"
      testId="product-import-modal"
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
              data-product-import-preview
            >
              {busy === 'preview' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              Preview Import
            </button>
          ) : (
            <button
              type="button"
              className="btn-primary h-10"
              onClick={() => void runImport()}
              disabled={busy !== null || preview.totalRows === 0 || !!result}
              data-product-import-submit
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
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}
        {result ? (
          <div className="alert-success" role="status">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              {result.message} Total items in Product Master: {result.total}.
            </span>
          </div>
        ) : null}

        <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="min-w-[220px] flex-1">
            <label className="label" htmlFor="product-import-file">
              Excel / CSV file
            </label>
            <input
              id="product-import-file"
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
          <button
            type="button"
            className="btn-secondary h-10"
            onClick={() => void downloadTemplate()}
            disabled={busy !== null}
          >
            {busy === 'template' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Download Template
          </button>
        </div>

        {preview ? (
          <>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className="badge border-slate-200 bg-white text-slate-700">{preview.columns.length} columns</span>
              <span className="badge border-emerald-200 bg-emerald-50 text-emerald-700">
                {preview.totalRows} data rows
              </span>
              {preview.headerRow ? <span className="text-slate-400">Header row: {preview.headerRow}</span> : null}
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Column mapping</p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {(preview.fields || []).map((f) => (
                  <div key={f.key}>
                    <label className="label" htmlFor={`product-map-${f.key}`}>
                      {f.label}
                      {f.key === 'name' ? <span className="text-red-500"> *</span> : null}
                    </label>
                    <select
                      id={`product-map-${f.key}`}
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

            {preview.sampleRows?.length ? (
              <div className="table-shell overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50">
                    <tr>
                      {preview.columns.slice(0, 9).map((c) => (
                        <th key={c} className="th">
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {preview.sampleRows.slice(0, 6).map((r, i) => (
                      <tr key={i}>
                        {preview.columns.slice(0, 9).map((c) => (
                          <td key={c} className="td max-w-[160px] truncate">
                            {r[c] ?? ''}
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
            Supported fields: item name, company, item code, barcode, part no, group, rack no, category, MRP, rate,
            wholesale rate, purchase rate, HSN, GST %, unit 1, unit 2, stock and remark. The header row is detected
            automatically, and you can adjust the mapping before importing.
          </p>
        )}
      </div>
    </Modal>
  );
}
