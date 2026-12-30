'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FileUp,
  Info,
  Loader2,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { apiRequest, apiUpload } from '@/lib/api';
import type {
  OutletImportPreview,
  OutletImportResult,
} from '@/lib/deals';

type Step = 'upload' | 'map' | 'result';

const STEPS: Array<{ id: Step; label: string }> = [
  { id: 'upload', label: 'Upload File' },
  { id: 'map', label: 'Map Fields' },
  { id: 'result', label: 'Import Result' },
];

/**
 * Outlet Master Excel/CSV import flow:
 *   1. Upload an .xlsx/.csv/.tsv file (sample format template downloadable)
 *   2. Preview columns and choose which sheet column feeds each outlet field
 *   3. Import and review created / skipped counts with row-level errors
 */
export default function OutletImportModal({
  open,
  onClose,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  onImported: (result: OutletImportResult) => void;
}) {
  const [step, setStep] = useState<Step>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<OutletImportPreview | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [result, setResult] = useState<OutletImportResult | null>(null);
  const [busy, setBusy] = useState<'preview' | 'import' | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');
  const [templateError, setTemplateError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep('upload');
    setFile(null);
    setPreview(null);
    setMapping({});
    setResult(null);
    setBusy(null);
    setError('');
    setTemplateError('');
    setDownloading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, [open]);

  const fields = preview?.fields || [];
  const columns = preview?.columns || [];

  const requiredFields = useMemo(() => fields.filter((f) => f.required), [fields]);
  const missingRequired = useMemo(
    () => requiredFields.filter((f) => !mapping[f.key]),
    [requiredFields, mapping]
  );
  const mappedCount = useMemo(
    () => fields.filter((f) => !!mapping[f.key]).length,
    [fields, mapping]
  );
  const duplicateTargets = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of fields) {
      const col = mapping[f.key];
      if (col) counts.set(col, (counts.get(col) || 0) + 1);
    }
    return new Set(Array.from(counts.entries()).filter(([, n]) => n > 1).map(([col]) => col));
  }, [fields, mapping]);

  const downloadTemplate = async () => {
    setTemplateError('');
    setDownloading(true);
    try {
      const res = await apiRequest('/api/outlets/import/template');
      if (!res.ok) throw new Error('The sample file could not be downloaded. Please try again.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'outlet-master-sample.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (err: any) {
      setTemplateError(err?.message || 'The sample file could not be downloaded. Please try again.');
    } finally {
      setDownloading(false);
    }
  };

  const runPreview = async (selected: File) => {
    setBusy('preview');
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', selected, selected.name);
      const res = await apiUpload<OutletImportPreview>('/api/outlets/import/preview', fd);
      setPreview(res);
      const nextMapping: Record<string, string> = {};
      for (const f of res.fields || []) {
        const suggested = res.mapping?.[f.key];
        nextMapping[f.key] = suggested && res.columns.includes(suggested) ? suggested : '';
      }
      setMapping(nextMapping);
      setStep('map');
    } catch (err: any) {
      setPreview(null);
      setError(err?.message || 'Could not read this file. Check the format and try again.');
    } finally {
      setBusy(null);
    }
  };

  const onPickFile = (selected: File | null) => {
    if (!selected) return;
    setFile(selected);
    setResult(null);
    setPreview(null);
    setError('');
    void runPreview(selected);
  };

  const runImport = async () => {
    if (!file || !preview) return;
    setError('');
    if (missingRequired.length > 0) {
      setError(
        `Map the required field${missingRequired.length > 1 ? 's' : ''}: ${missingRequired
          .map((f) => f.label)
          .join(', ')}.`
      );
      return;
    }
    const chosen: Record<string, string> = {};
    for (const f of fields) {
      if (mapping[f.key]) chosen[f.key] = mapping[f.key];
    }
    setBusy('import');
    try {
      const fd = new FormData();
      fd.append('file', file, file.name);
      fd.append('mapping', JSON.stringify(chosen));
      const res = await apiUpload<OutletImportResult>('/api/outlets/import', fd);
      setResult(res);
      setStep('result');
      onImported(res);
    } catch (err: any) {
      setError(err?.message || 'The import could not be completed. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  if (!open) return null;

  const stepIndex = STEPS.findIndex((s) => s.id === step);
  const importDisabled = busy !== null || !file || !preview || missingRequired.length > 0;

  return (
    <Modal
      open={open}
      onClose={() => {
        if (busy) return;
        onClose();
      }}
      title="Import Outlets from Excel"
      subtitle="Upload your outlet list, check how columns map to outlet fields, then import."
      icon={<FileSpreadsheet className="h-4 w-4" />}
      size="2xl"
      testId="outlet-import-modal"
      footer={
        step === 'upload' ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button type="button" onClick={onClose} className="btn-secondary h-10" disabled={busy !== null}>
              Cancel
            </button>
            <button
              type="button"
              onClick={() => file && runPreview(file)}
              className="btn-primary h-10"
              disabled={!file || busy !== null}
              data-outlet-import-preview
            >
              {busy === 'preview' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowRight className="h-4 w-4" />
              )}
              {busy === 'preview' ? 'Reading file...' : 'Continue to Field Mapping'}
            </button>
          </div>
        ) : step === 'map' ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setStep('upload');
                setError('');
              }}
              className="btn-secondary h-10"
              disabled={busy !== null}
              data-outlet-import-back
            >
              <ArrowLeft className="h-4 w-4" /> Choose Another File
            </button>
            <button
              type="button"
              onClick={runImport}
              className="btn-primary h-10"
              disabled={importDisabled}
              data-outlet-import-commit
            >
              {busy === 'import' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileCheck2 className="h-4 w-4" />
              )}
              {busy === 'import'
                ? `Importing ${preview?.totalRows ?? 0} rows...`
                : `Import ${preview?.totalRows ?? 0} Outlet${(preview?.totalRows ?? 0) === 1 ? '' : 's'}`}
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {result && result.skipped > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setStep('upload');
                  setError('');
                }}
                className="btn-secondary h-10"
              >
                <RefreshCw className="h-4 w-4" /> Import Another File
              </button>
            ) : null}
            <button type="button" onClick={onClose} className="btn-primary h-10" data-outlet-import-done>
              Done
            </button>
          </div>
        )
      }
    >
      {/* Step indicator */}
      <ol className="mb-4 flex flex-wrap items-center gap-2 text-xs" aria-label="Import steps">
        {STEPS.map((s, i) => {
          const state = i < stepIndex ? 'done' : i === stepIndex ? 'current' : 'todo';
          return (
            <li key={s.id} className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-semibold ${
                  state === 'current'
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : state === 'done'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 bg-white text-slate-500'
                }`}
              >
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold ${
                    state === 'current'
                      ? 'bg-white/20 text-white'
                      : state === 'done'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {state === 'done' ? '✓' : i + 1}
                </span>
                {s.label}
              </span>
              {i < STEPS.length - 1 ? <span className="h-px w-5 bg-slate-200" aria-hidden="true" /> : null}
            </li>
          );
        })}
      </ol>

      {error ? (
        <div className="alert-error mb-4" role="alert" data-outlet-import-error>
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* STEP 1: Upload */}
      {step === 'upload' ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center">
            <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl border border-brand-100 bg-white text-brand-600 shadow-sm">
              {busy === 'preview' ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <FileUp className="h-5 w-5" />
              )}
            </div>
            <p className="text-sm font-semibold text-slate-800">
              {busy === 'preview' ? 'Reading your file...' : 'Choose your outlet Excel or CSV file'}
            </p>
            <p className="mx-auto mt-1 max-w-lg text-xs leading-relaxed text-slate-500">
              Supported formats: .xlsx, .csv and .tsv (up to 5,000 data rows, max 8 MB). Legacy .xls files are not
              supported — save the file as .xlsx or .csv first.
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <label className="btn-primary h-10 cursor-pointer">
                <FileSpreadsheet className="h-4 w-4" />
                {file ? 'Choose a Different File' : 'Choose File'}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.csv,.tsv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,text/tab-separated-values"
                  className="sr-only"
                  onChange={(e) => onPickFile(e.target.files?.[0] || null)}
                  disabled={busy !== null}
                  data-outlet-import-file
                />
              </label>
            </div>
            {file ? (
              <p className="mt-3 inline-flex max-w-full items-center gap-1.5 truncate rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700">
                <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span className="truncate">{file.name}</span>
                <span className="text-slate-400">({Math.max(1, Math.round(file.size / 1024))} KB)</span>
              </p>
            ) : null}
          </div>

          <div className="card p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <Download className="h-4 w-4 text-brand-600" /> Sample Excel Format
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Start from the sample file with the expected outlet columns:{' '}
                  <span className="font-medium text-slate-700">
                    Outlet Name, Outlet Code, Contact Person, Phone, Email, Address, Area, Route, Salesman, City,
                    State, Pincode, Category, GSTIN, Latitude, Longitude, Credit Limit, Notes
                  </span>
                  . You can also upload your own sheet — on the next step you will map your columns to these fields.
                </p>
              </div>
              <button
                type="button"
                onClick={downloadTemplate}
                disabled={downloading}
                className="btn-secondary h-9 shrink-0 text-xs"
                data-outlet-template
              >
                {downloading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                {downloading ? 'Preparing...' : 'Download Sample Excel'}
              </button>
            </div>
            {templateError ? (
              <p className="mt-2 text-xs font-medium text-red-700" role="alert">
                {templateError}
              </p>
            ) : null}
          </div>

          <div className="alert-info">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="text-xs leading-relaxed">
              <p className="font-semibold">How the import handles your data</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                <li>The first non-empty row of the sheet is treated as column headings.</li>
                <li>
                  <span className="font-semibold">Outlet Name</span> is required. Leave Outlet Code blank to
                  auto-generate one.
                </li>
                <li>
                  Existing outlet codes in your Outlet Master are detected as errors so nothing is duplicated.
                </li>
                <li>
                  The Salesman column is matched to names or employee codes in your Staff Master; unmatched names
                  are reported as warnings only.
                </li>
              </ul>
            </div>
          </div>
        </div>
      ) : null}

      {/* STEP 2: Field mapping */}
      {step === 'map' && preview ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-600" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-800">{preview.fileName}</p>
                <p className="text-[11px] text-slate-500">
                  {preview.format === 'xlsx' ? 'Excel workbook' : 'CSV / text file'} · {preview.totalRows} data row
                  {preview.totalRows === 1 ? '' : 's'} · {preview.columns.length} column
                  {preview.columns.length === 1 ? '' : 's'}
                </p>
              </div>
            </div>
            <span className="badge border-slate-200 bg-white text-slate-600" data-outlet-mapping-count>
              {mappedCount} of {fields.length} fields mapped
            </span>
          </div>

          {missingRequired.length > 0 ? (
            <div className="alert-warning" role="status">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="text-xs">
                Required field{missingRequired.length > 1 ? 's are' : ' is'} not mapped yet:{' '}
                <span className="font-semibold">{missingRequired.map((f) => f.label).join(', ')}</span>. Choose the
                sheet column for {missingRequired.length > 1 ? 'them' : 'it'} below.
              </span>
            </div>
          ) : (
            <div className="alert-success" role="status">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="text-xs">
                Required fields are mapped. Review the other fields, then click Import.
              </span>
            </div>
          )}

          <div>
            <h3 className="text-sm font-bold text-slate-900">Map sheet columns to outlet fields</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Pick which column from your sheet should fill each outlet field. Suggested matches were filled
              automatically — change any of them. Leave a field as “Not mapped” to skip it.
            </p>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {fields.map((f) => {
                const selected = mapping[f.key] || '';
                const dup = selected && duplicateTargets.has(selected);
                return (
                  <div
                    key={f.key}
                    className={`rounded-xl border p-2.5 ${
                      f.required && !selected
                        ? 'border-amber-300 bg-amber-50/50'
                        : 'border-slate-200 bg-white'
                    }`}
                    data-outlet-map-field={f.key}
                  >
                    <label
                      className="mb-1 flex items-center justify-between gap-2 text-xs font-semibold text-slate-700"
                      htmlFor={`outlet-map-${f.key}`}
                    >
                      <span>
                        {f.label}{' '}
                        {f.required ? (
                          <span className="text-red-500" title="Required">
                            *
                          </span>
                        ) : (
                          <span className="font-normal text-slate-400">(optional)</span>
                        )}
                      </span>
                      {selected ? (
                        <span className="text-[10px] font-medium text-emerald-700">Mapped</span>
                      ) : (
                        <span className="text-[10px] font-medium text-slate-400">Not mapped</span>
                      )}
                    </label>
                    <select
                      id={`outlet-map-${f.key}`}
                      className={`input !py-1.5 text-xs ${dup ? '!border-amber-400' : ''}`}
                      value={selected}
                      onChange={(e) => setMapping((prev) => ({ ...prev, [f.key]: e.target.value }))}
                      data-outlet-map-select={f.key}
                    >
                      <option value="">Not mapped</option>
                      {columns.map((col) => (
                        <option key={col} value={col}>
                          {col}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-[10px] leading-snug text-slate-500">
                      {f.hint}
                      {dup
                        ? ' This column is also mapped to another field — allowed, but check it is intended.'
                        : ''}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <h3 className="text-sm font-bold text-slate-900">File preview</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Showing the first {preview.previewRows.length} of {preview.totalRows} data rows as read from your file.
            </p>
            <div className="mt-2 max-h-64 overflow-auto rounded-xl border border-slate-200">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="sticky top-0 bg-slate-50">
                  <tr>
                    <th className="whitespace-nowrap px-2.5 py-2 font-semibold text-slate-500">Row</th>
                    {preview.columns.map((col) => (
                      <th key={col} className="whitespace-nowrap px-2.5 py-2 font-semibold text-slate-600">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {preview.previewRows.map((row) => (
                    <tr key={row.rowNumber}>
                      <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-[11px] text-slate-400">
                        {row.rowNumber}
                      </td>
                      {preview.columns.map((col) => (
                        <td
                          key={col}
                          className="max-w-[220px] truncate whitespace-nowrap px-2.5 py-1.5 text-slate-700"
                          title={row.values[col] || ''}
                        >
                          {row.values[col] ? row.values[col] : <span className="text-slate-300">—</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {/* STEP 3: Result */}
      {step === 'result' && result ? (
        <div className="space-y-4" data-outlet-import-result>
          <div
            className={`rounded-2xl border px-4 py-4 ${
              result.created > 0
                ? 'border-emerald-200 bg-emerald-50/70'
                : 'border-amber-200 bg-amber-50/70'
            }`}
          >
            <div className="flex items-start gap-3">
              {result.created > 0 ? (
                <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="mt-0.5 h-6 w-6 shrink-0 text-amber-600" />
              )}
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900">
                  {result.created > 0
                    ? `Imported ${result.created} of ${result.totalRows} outlet${result.totalRows === 1 ? '' : 's'}`
                    : 'No outlets were imported'}
                </h3>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  {result.created > 0
                    ? 'The imported outlets are now available in Outlet Master with areas, routes and salesmen from your mapping.'
                    : 'Check the row errors below, fix the sheet, and import again.'}
                </p>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-emerald-200/70 bg-white px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Created</p>
                <p className="text-xl font-extrabold text-emerald-700" data-outlet-import-created>
                  {result.created}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Skipped</p>
                <p className="text-xl font-extrabold text-amber-700" data-outlet-import-skipped>
                  {result.skipped}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Total Rows</p>
                <p className="text-xl font-extrabold text-slate-900">{result.totalRows}</p>
              </div>
            </div>
          </div>

          {result.errors.length > 0 ? (
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <XCircle className="h-4 w-4 text-red-600" /> Rows that could not be imported ({result.errors.length}
                {result.skipped > result.errors.length ? ` of ${result.skipped} skipped` : ''})
              </h3>
              <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto rounded-xl border border-red-100 bg-red-50/50 p-2 text-xs">
                {result.errors.map((e, idx) => (
                  <li key={`${e.row}-${idx}`} className="flex gap-2 rounded-lg bg-white/70 px-2.5 py-1.5 text-red-800">
                    <span className="shrink-0 font-mono font-semibold">Row {e.row}</span>
                    <span className="min-w-0 break-words">{e.reason}</span>
                  </li>
                ))}
              </ul>
              {result.skipped > result.errors.length ? (
                <p className="mt-1 text-[11px] text-slate-500">
                  Showing the first {result.errors.length} errors. Fix these rows and re-import them in a smaller
                  file if needed.
                </p>
              ) : null}
            </div>
          ) : null}

          {result.warnings.length > 0 ? (
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <Info className="h-4 w-4 text-amber-600" /> Warnings ({result.warnings.length})
              </h3>
              <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto rounded-xl border border-amber-100 bg-amber-50/50 p-2 text-xs">
                {result.warnings.map((w, idx) => (
                  <li key={`${w.row}-${idx}`} className="flex gap-2 rounded-lg bg-white/70 px-2.5 py-1.5 text-amber-900">
                    <span className="shrink-0 font-mono font-semibold">Row {w.row}</span>
                    <span className="min-w-0 break-words">{w.reason}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-[11px] text-slate-500">
                Rows with warnings were still imported. Review them in Outlet Master and assign details manually if
                needed.
              </p>
            </div>
          ) : null}

          {result.created === result.totalRows && result.warnings.length === 0 ? (
            <div className="alert-success">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="text-xs">Every row was imported cleanly with no errors or warnings.</span>
            </div>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
