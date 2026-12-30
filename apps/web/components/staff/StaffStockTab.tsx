'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  History,
  Loader2,
  Plus,
  RefreshCw,
  ScanLine,
  X,
} from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { staffApi } from '@/lib/staff-api';
import { formatDate, formatINR } from '@/lib/deals';
import type { StaffMe } from './StaffDealsTab';

interface StaffStockSummary {
  totalItems: number;
  counted: number;
  approved: number;
  pending: number;
  matched?: number;
  excess?: number;
  shortage?: number;
  netDifference?: number;
  totalValueImpact?: number;
  approvedValueImpact?: number;
}

interface StaffStockSession {
  id: string;
  countDate: string | null;
  title: string;
  notes: string;
  status: string;
  options: any;
  createdByStaff: { id: string; name: string } | null;
  createdAt: string | null;
  summary?: StaffStockSummary;
}

interface StaffStockItem {
  id: string;
  name: string;
  itemCode: string;
  barcode: string;
  company: string;
  category: string;
  groupName: string;
  rackNo: string;
  unit1: string;
  unit2: string;
  mrp: number | null;
  rate: number | null;
  gstRate: number | null;
  hsn: string;
  batchNo: string;
  expiryDate: string | null;
  computerStock: number;
  physicalStock: number | null;
  difference: number | null;
  approvalStatus: string;
  approvedByStaff: { id: string; name: string } | null;
  updatedByStaff: { id: string; name: string } | null;
  remark: string;
  valueImpact?: number | null;
}

interface StaffStockDetail {
  session: StaffStockSession;
  items: StaffStockItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: StaffStockSummary;
}

interface StaffHistoryRow extends StaffStockItem {
  session: { id: string; countDate: string | null; title: string; status: string } | null;
}

function todayInput(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

function toDateInput(value?: string | null): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function esc(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function diffBadge(diff: number | null) {
  if (diff === null) return <span className="badge border-slate-200 bg-slate-50 text-slate-500">Not counted</span>;
  if (diff === 0) return <span className="badge border-emerald-200 bg-emerald-50 text-emerald-700">Matched</span>;
  if (diff > 0) return <span className="badge border-sky-200 bg-sky-50 text-sky-700">Excess +{diff}</span>;
  return <span className="badge border-red-200 bg-red-50 text-red-700">Shortage {diff}</span>;
}

export default function StaffStockTab({ me }: { me: StaffMe }) {
  const canUpdate = me.can.create.includes('stockCount');
  const canCreate = canUpdate;

  const [tab, setTab] = useState<'sessions' | 'history'>('sessions');
  const [sessions, setSessions] = useState<StaffStockSession[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [notice, setNotice] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [createDate, setCreateDate] = useState(todayInput());
  const [createTitle, setCreateTitle] = useState('');
  const [createIncludeProducts, setCreateIncludeProducts] = useState(true);
  const [createImportNew, setCreateImportNew] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  const [activeId, setActiveId] = useState<string | null>(null);
  const [detail, setDetail] = useState<StaffStockDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [search, setSearch] = useState('');
  const [drafts, setDrafts] = useState<Record<string, { physicalStock: string; batchNo: string; expiryDate: string }>>({});
  const [rowBusy, setRowBusy] = useState<string | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);

  const [scanCode, setScanCode] = useState('');
  const [scanBusy, setScanBusy] = useState(false);
  const [scanMessage, setScanMessage] = useState('');
  const [scanError, setScanError] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);

  const [comparisonOpen, setComparisonOpen] = useState(false);
  const [comparison, setComparison] = useState<{ session: StaffStockSession; summary: StaffStockSummary; items: StaffStockItem[]; total: number } | null>(null);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [comparisonError, setComparisonError] = useState('');
  const [onlyDiff, setOnlyDiff] = useState(true);

  const [historyRows, setHistoryRows] = useState<StaffHistoryRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [hFrom, setHFrom] = useState('');
  const [hTo, setHTo] = useState('');
  const [hQ, setHQ] = useState('');

  const loadSessions = useCallback(async () => {
    setListLoading(true);
    setListError('');
    try {
      const res = await staffApi.get<{ stockCounts: StaffStockSession[] }>('/api/staff-portal/stock-counts');
      setSessions(Array.isArray(res.stockCounts) ? res.stockCounts : []);
    } catch (e: any) {
      setListError(e?.message || 'Could not load stock counts.');
    } finally {
      setListLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const toDraft = (it: StaffStockItem) => ({
    physicalStock: typeof it.physicalStock === 'number' ? String(it.physicalStock) : '',
    batchNo: it.batchNo || '',
    expiryDate: toDateInput(it.expiryDate),
  });

  const loadDetail = useCallback(async (id: string, opts?: { q?: string; keepDrafts?: boolean }) => {
    setDetailLoading(true);
    setDetailError('');
    try {
      const params = new URLSearchParams({ limit: '200' });
      if (opts?.q && opts.q.trim()) params.set('q', opts.q.trim());
      const res = await staffApi.get<StaffStockDetail>(`/api/staff-portal/stock-counts/${id}?${params.toString()}`);
      setDetail(res);
      setDrafts((prev) => {
        const next: Record<string, { physicalStock: string; batchNo: string; expiryDate: string }> = {};
        for (const it of res.items || []) next[it.id] = opts?.keepDrafts && prev[it.id] ? prev[it.id] : toDraft(it);
        return next;
      });
    } catch (e: any) {
      setDetailError(e?.message || 'Could not load this stock count.');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!activeId) return;
    const t = window.setTimeout(() => void loadDetail(activeId, { q: search, keepDrafts: true }), 350);
    return () => window.clearTimeout(t);
  }, [search, activeId, loadDetail]);

  const openSession = (id: string) => {
    setActiveId(id);
    setDetail(null);
    setDetailError('');
    setSearch('');
    setScanMessage('');
    setScanCode('');
    setNotice('');
    void loadDetail(id, { q: '' });
  };

  const stopCamera = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.srcObject = null;
      } catch {
        /* ignore */
      }
    }
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const res = await staffApi.get<{ history: StaffHistoryRow[] }>('/api/staff-portal/stock-history');
      let rows = Array.isArray(res.history) ? res.history : [];
      if (hFrom) rows = rows.filter((r) => r.session?.countDate && toDateInput(r.session.countDate) >= hFrom);
      if (hTo) rows = rows.filter((r) => r.session?.countDate && toDateInput(r.session.countDate) <= hTo);
      const q = hQ.trim().toLowerCase();
      if (q) {
        rows = rows.filter((r) =>
          [r.name, r.itemCode, r.barcode, r.company, r.batchNo, r.session?.title].some((v) =>
            String(v || '').toLowerCase().includes(q)
          )
        );
      }
      setHistoryRows(rows);
    } catch (e: any) {
      setHistoryError(e?.message || 'Could not load stock history.');
    } finally {
      setHistoryLoading(false);
    }
  }, [hFrom, hTo, hQ]);

  useEffect(() => {
    if (tab === 'history') void loadHistory();
  }, [tab, loadHistory]);

  const submitCreate = async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(createDate)) {
      setCreateError('Select a valid count date.');
      return;
    }
    setCreating(true);
    setCreateError('');
    try {
      const payload: Record<string, any> = {
        countDate: createDate,
        options: { includeProductItems: createIncludeProducts, importNewItems: createImportNew },
      };
      if (createTitle.trim()) payload.title = createTitle.trim();
      const res = await staffApi.post<StaffStockDetail & { message: string }>('/api/staff-portal/stock-counts', payload);
      setCreateOpen(false);
      setCreateTitle('');
      setNotice(res.message || 'Stock count created.');
      await loadSessions();
      if (res?.session?.id) {
        setActiveId(res.session.id);
        setDetail(res);
        setSearch('');
        const next: Record<string, { physicalStock: string; batchNo: string; expiryDate: string }> = {};
        for (const it of res.items || []) next[it.id] = toDraft(it);
        setDrafts(next);
      }
    } catch (e: any) {
      setCreateError(e?.message || 'Could not create the stock count.');
    } finally {
      setCreating(false);
    }
  };

  const saveItem = async (it: StaffStockItem, opts?: { silent?: boolean }) => {
    if (!activeId) return;
    const draft = drafts[it.id] || toDraft(it);
    const orig = toDraft(it);
    const patch: Record<string, any> = {};
    if (draft.physicalStock.trim() !== orig.physicalStock) {
      const n = Number(draft.physicalStock);
      patch.physicalStock = draft.physicalStock.trim() === '' ? null : Number.isFinite(n) ? n : draft.physicalStock;
    }
    if (draft.batchNo.trim() !== orig.batchNo) patch.batchNo = draft.batchNo.trim();
    if (draft.expiryDate !== orig.expiryDate) patch.expiryDate = draft.expiryDate || null;
    if (Object.keys(patch).length === 0) {
      if (!opts?.silent) setNotice('No changes to save for this item.');
      return;
    }
    setRowBusy(it.id);
    setDetailError('');
    try {
      const res = await staffApi.patch<{ message: string }>(
        `/api/staff-portal/stock-counts/${activeId}/items/${it.id}`,
        patch
      );
      if (!opts?.silent) setNotice(res.message || 'Stock updated.');
      await loadDetail(activeId, { q: search, keepDrafts: false });
    } catch (e: any) {
      setDetailError(e?.message || 'Could not save this item.');
    } finally {
      setRowBusy(null);
    }
  };

  const runScan = useCallback(
    async (raw: string) => {
      const code = raw.trim();
      if (!code || !activeId) return;
      setScanBusy(true);
      setScanError(false);
      setScanMessage('');
      try {
        const res = await staffApi.post<{ message: string; matches: StaffStockItem[]; added: boolean }>(
          `/api/staff-portal/stock-counts/${activeId}/scan`,
          { code, addIfMissing: true }
        );
        const first = res.matches?.[0];
        setScanMessage(res.message || (first ? `Matched ${first.name}.` : 'Scanned.'));
        setScanCode('');
        if (first) {
          setHighlightId(first.id);
          setSearch('');
          await loadDetail(activeId, { q: '', keepDrafts: false });
          window.setTimeout(() => {
            document
              .querySelector<HTMLElement>(`[data-staff-stock-row="${first.id}"]`)
              ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            const input = document.querySelector<HTMLInputElement>(`[data-staff-physical-input="${first.id}"]`);
            input?.focus();
            input?.select();
          }, 250);
          window.setTimeout(() => setHighlightId((cur) => (cur === first.id ? null : cur)), 4000);
        }
      } catch (e: any) {
        setScanError(true);
        setScanMessage(e?.message || 'No item matched this code.');
      } finally {
        setScanBusy(false);
      }
    },
    [activeId, loadDetail]
  );

  const openCamera = async () => {
    setCameraError('');
    const Detector = (window as any).BarcodeDetector;
    if (!Detector) {
      setCameraError('Camera barcode detection is not supported by this browser. Type the barcode / item code in the scan box and press Scan.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera is not available on this device. Type the barcode / item code in the scan box and press Scan.');
      return;
    }
    setCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      const detector = new Detector({ formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'qr_code', 'upc_a', 'upc_e', 'itf'] });
      scanTimerRef.current = window.setInterval(async () => {
        if (!videoRef.current || !streamRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          const value = codes?.[0]?.rawValue;
          if (value) {
            stopCamera();
            setCameraOpen(false);
            setScanCode(value);
            void runScan(value);
          }
        } catch {
          /* keep polling */
        }
      }, 350);
    } catch (e: any) {
      stopCamera();
      setCameraOpen(false);
      setCameraError(
        e?.name === 'NotAllowedError'
          ? 'Camera permission was denied. Type the barcode / item code in the scan box instead.'
          : 'Could not start the camera. Type the barcode / item code in the scan box instead.'
      );
    }
  };

  const openComparison = async () => {
    if (!activeId) return;
    setComparisonOpen(true);
    setComparison(null);
    setComparisonError('');
    setComparisonLoading(true);
    try {
      const res = await staffApi.get<{ session: StaffStockSession; summary: StaffStockSummary; items: StaffStockItem[]; total: number }>(
        `/api/staff-portal/stock-counts/${activeId}/comparison`
      );
      setComparison(res);
    } catch (e: any) {
      setComparisonError(e?.message || 'Could not load the comparison report.');
    } finally {
      setComparisonLoading(false);
    }
  };

  const printComparison = () => {
    if (!comparison) return;
    const rows = comparison.items
      .filter((it) => !onlyDiff || (it.difference !== null && it.difference !== 0))
      .map(
        (it) => `<tr><td>${esc(it.name)}<div class="muted">${esc([it.itemCode, it.barcode, it.company, it.rackNo].filter(Boolean).join(' · '))}</div></td>
        <td>${esc([it.batchNo, it.expiryDate ? formatDate(it.expiryDate) : ''].filter(Boolean).join(' / ') || '-')}</td>
        <td class="r">${it.computerStock}</td><td class="r">${it.physicalStock ?? '-'}</td><td class="r b">${it.difference ?? '-'}</td>
        <td class="r">${it.valueImpact !== null && it.valueImpact !== undefined ? formatINR(it.valueImpact) : '-'}</td>
        <td>${it.approvalStatus === 'APPROVED' ? 'Approved' : 'Pending'}</td></tr>`
      )
      .join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Stock Comparison</title><style>
      body{font-family:Segoe UI,Arial,sans-serif;margin:24px;color:#0f172a} h1{font-size:18px;margin:0 0 4px}
      .muted{color:#64748b;font-size:11px} .sum{display:flex;gap:14px;flex-wrap:wrap;margin:12px 0;font-size:12px}
      table{width:100%;border-collapse:collapse;font-size:11px} th,td{border:1px solid #cbd5e1;padding:5px 6px;text-align:left;vertical-align:top}
      th{background:#eef2ff} .r{text-align:right} .b{font-weight:700}
    </style></head><body>
      <h1>Physical Stock Comparison — ${esc(comparison.session.title || 'Stock Count')}</h1>
      <div class="muted">Count date: ${esc(formatDate(comparison.session.countDate))} · Status: ${esc(comparison.session.status)}</div>
      <div class="sum"><div>Total items: <b>${comparison.summary.totalItems}</b></div><div>Counted: <b>${comparison.summary.counted}</b></div>
      <div>Matched: <b>${comparison.summary.matched ?? 0}</b></div><div>Excess: <b>${comparison.summary.excess ?? 0}</b></div>
      <div>Shortage: <b>${comparison.summary.shortage ?? 0}</b></div><div>Net difference: <b>${comparison.summary.netDifference ?? 0}</b></div>
      <div>Value impact: <b>${formatINR(comparison.summary.totalValueImpact ?? 0)}</b></div></div>
      <table><thead><tr><th>Item</th><th>Batch / Expiry</th><th class="r">Computer</th><th class="r">Physical</th><th class="r">Difference</th><th class="r">Value Impact</th><th>Approval</th></tr></thead><tbody>${rows || '<tr><td colspan="7">No differences</td></tr>'}</tbody></table>
      <script>window.onload=function(){window.print();}</script></body></html>`;
    const win = window.open('', '_blank', 'width=980,height=720');
    if (!win) {
      window.alert('Please allow pop-ups to print the comparison report.');
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
  };

  const visibleComparison = useMemo(() => {
    const list = comparison?.items || [];
    if (!onlyDiff) return list;
    return list.filter((it) => it.difference !== null && it.difference !== 0);
  }, [comparison, onlyDiff]);

  if (activeId) {
    const session = detail?.session;
    const summary = detail?.summary;
    const items = detail?.items || [];
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <button
              type="button"
              onClick={() => {
                setActiveId(null);
                setDetail(null);
                setNotice('');
                setScanMessage('');
              }}
              className="btn-ghost mb-1.5 h-8 px-2 text-xs"
              data-staff-stock-back
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Stock Counts
            </button>
            <h2 className="flex flex-wrap items-center gap-2 font-display text-xl font-extrabold text-slate-900">
              {session?.title || 'Stock Count'}
              {session ? (
                <span
                  className={`badge ${
                    session.status === 'COMPLETED'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-amber-200 bg-amber-50 text-amber-800'
                  }`}
                >
                  {session.status === 'COMPLETED' ? 'Closed' : 'Open'}
                </span>
              ) : null}
            </h2>
            <p className="text-sm text-slate-500">
              Count date: {formatDate(session?.countDate)}
              {session?.createdByStaff?.name ? ` · Created by ${session.createdByStaff.name}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void loadDetail(activeId, { q: search, keepDrafts: true })} className="btn-secondary h-10" disabled={detailLoading}>
              <RefreshCw className={`h-4 w-4 ${detailLoading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button type="button" onClick={() => void openComparison()} className="btn-secondary h-10" data-staff-stock-comparison>
              <Eye className="h-4 w-4" /> Comparison
            </button>
          </div>
        </div>

        {notice ? (
          <div className="alert-success" role="status">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> <span>{notice}</span>
          </div>
        ) : null}
        {detailError ? (
          <div className="alert-error" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{detailError}</span>
          </div>
        ) : null}
        {session?.status === 'COMPLETED' ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
            This stock count is closed by the owner. You can still view the items and comparison, but updates are locked.
          </div>
        ) : null}

        {!detail && detailLoading ? (
          <div className="card p-10 text-center text-sm text-slate-500">Loading stock count...</div>
        ) : detail && summary ? (
          <>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
              {[
                ['Items', summary.totalItems],
                ['Counted', summary.counted],
                ['Pending', summary.pending],
                ['Approved', summary.approved],
                ['Matched', summary.matched ?? 0],
                ['Excess', summary.excess ?? 0],
                ['Shortage', summary.shortage ?? 0],
                ['Net Diff', summary.netDifference ?? 0],
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 shadow-sm">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
                  <p className="mt-0.5 text-lg font-extrabold text-slate-900">{value}</p>
                </div>
              ))}
            </div>

            {canUpdate ? (
              <div className="card space-y-2 p-4">
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-[220px] flex-1">
                    <label className="label" htmlFor="staff-scan-code">
                      Scan barcode / item code / batch no
                    </label>
                    <input
                      id="staff-scan-code"
                      data-testid="scan-code-input"
                      className="input !py-2"
                      placeholder="Type or scan a barcode / item code / batch number and press Enter"
                      value={scanCode}
                      onChange={(e) => setScanCode(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void runScan(scanCode);
                        }
                      }}
                      disabled={scanBusy || session?.status === 'COMPLETED'}
                    />
                  </div>
                  <button
                    type="button"
                    className="btn-primary h-10"
                    onClick={() => void runScan(scanCode)}
                    disabled={!scanCode.trim() || scanBusy || session?.status === 'COMPLETED'}
                    data-testid="scan-submit"
                  >
                    {scanBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanLine className="h-4 w-4" />} Scan
                  </button>
                  <button
                    type="button"
                    className="btn-secondary h-10"
                    onClick={() => void openCamera()}
                    disabled={scanBusy || session?.status === 'COMPLETED'}
                    data-testid="scan-camera-button"
                  >
                    <Camera className="h-4 w-4" /> Use Camera
                  </button>
                </div>
                {scanMessage ? (
                  <p className={`flex items-start gap-1.5 text-xs ${scanError ? 'text-red-700' : 'text-emerald-700'}`} role="status">
                    {scanError ? <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
                    <span>{scanMessage}</span>
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    Scanning matches barcode, item code or batch in this count. Enter physical stock and press Enter or
                    Save; the owner approves it to update Product Master.
                  </p>
                )}
              </div>
            ) : null}

            <div className="card flex flex-wrap items-end gap-3 p-4">
              <div className="min-w-[220px] flex-1">
                <label className="label" htmlFor="staff-stock-search">
                  Search items (name, group, company, category, item code, barcode, rack, MRP, batch)
                </label>
                <input
                  id="staff-stock-search"
                  className="input h-9 !py-1.5 text-sm"
                  placeholder="e.g. LED / AG-1021 / 8901234567890 / 450"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>

            {items.length === 0 ? (
              <div className="card p-10 text-center text-sm text-slate-500">
                {detail.total === 0
                  ? canUpdate
                    ? 'No items in this stock count yet. Scan a barcode / item code to add items from Product Master.'
                    : 'No items in this stock count yet.'
                  : 'No items match this search.'}
              </div>
            ) : (
              <div className="table-shell overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="th">Item</th>
                      <th className="th text-right">Computer</th>
                      <th className="th">Physical Stock</th>
                      <th className="th">Difference</th>
                      <th className="th">Batch No</th>
                      <th className="th">Expiry</th>
                      <th className="th">Updated By</th>
                      <th className="th">Approval</th>
                      {canUpdate ? <th className="th text-right">Actions</th> : null}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {items.map((it) => {
                      const draft = drafts[it.id] || toDraft(it);
                      const busy = rowBusy === it.id;
                      const locked = busy || session?.status === 'COMPLETED';
                      const livePhysical =
                        draft.physicalStock.trim() === '' || !Number.isFinite(Number(draft.physicalStock))
                          ? null
                          : Number(draft.physicalStock);
                      const liveDiff = livePhysical === null ? null : Math.round((livePhysical - it.computerStock) * 100) / 100;
                      return (
                        <tr
                          key={it.id}
                          data-testid="stock-item-row"
                          data-staff-stock-row={it.id}
                          className={`align-top ${highlightId === it.id ? 'bg-amber-50 ring-2 ring-amber-300' : 'hover:bg-slate-50/60'}`}
                        >
                          <td className="td min-w-[190px]">
                            <p className="font-semibold text-slate-900">{it.name}</p>
                            <p className="text-[11px] text-slate-500">
                              {[it.itemCode, it.barcode, it.company, it.groupName, it.category, it.rackNo]
                                .filter(Boolean)
                                .join(' · ') || '—'}
                            </p>
                          </td>
                          <td className="td text-right text-sm font-semibold text-slate-800">{it.computerStock}</td>
                          <td className="td">
                            <input
                              type="number"
                              min={0}
                              step="any"
                              inputMode="decimal"
                              data-testid="stock-physical-input"
                              data-staff-physical-input={it.id}
                              aria-label={`Physical stock for ${it.name}`}
                              className="input !w-24 !px-2 !py-1.5 text-sm"
                              value={draft.physicalStock}
                              onChange={(e) =>
                                setDrafts((prev) => ({
                                  ...prev,
                                  [it.id]: { ...(prev[it.id] || toDraft(it)), physicalStock: e.target.value },
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && !locked) {
                                  e.preventDefault();
                                  void saveItem(it);
                                }
                              }}
                              disabled={locked}
                            />
                          </td>
                          <td className="td">{diffBadge(liveDiff)}</td>
                          <td className="td">
                            <input
                              className="input !w-28 !px-2 !py-1.5 text-xs"
                              placeholder="Batch no"
                              aria-label={`Batch number for ${it.name}`}
                              value={draft.batchNo}
                              onChange={(e) =>
                                setDrafts((prev) => ({
                                  ...prev,
                                  [it.id]: { ...(prev[it.id] || toDraft(it)), batchNo: e.target.value },
                                }))
                              }
                              disabled={locked}
                            />
                          </td>
                          <td className="td">
                            <input
                              type="date"
                              className="input !w-36 !px-2 !py-1.5 text-xs"
                              aria-label={`Expiry date for ${it.name}`}
                              value={draft.expiryDate}
                              onChange={(e) =>
                                setDrafts((prev) => ({
                                  ...prev,
                                  [it.id]: { ...(prev[it.id] || toDraft(it)), expiryDate: e.target.value },
                                }))
                              }
                              disabled={locked}
                            />
                          </td>
                          <td className="td text-[11px] text-slate-600">
                            {it.updatedByStaff?.name ? (
                              <span className="font-semibold text-slate-800">{it.updatedByStaff.name}</span>
                            ) : it.physicalStock !== null ? (
                              'Owner'
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="td">
                            {it.approvalStatus === 'APPROVED' ? (
                              <span className="badge border-emerald-200 bg-emerald-50 text-emerald-700">Approved</span>
                            ) : (
                              <span className="badge border-amber-200 bg-amber-50 text-amber-800">Pending</span>
                            )}
                          </td>
                          {canUpdate ? (
                            <td className="td text-right">
                              <button
                                type="button"
                                className="btn-primary btn-sm h-8"
                                onClick={() => void saveItem(it)}
                                disabled={locked}
                                data-staff-stock-save={it.id}
                              >
                                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null} Save
                              </button>
                            </td>
                          ) : null}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {detail.totalPages > 1 ? (
              <p className="text-xs text-slate-500">
                Showing {items.length} of {detail.total} items (page {detail.page} of {detail.totalPages}). Use search to
                find an item.
              </p>
            ) : null}
          </>
        ) : null}

        <Modal
          open={comparisonOpen}
          onClose={() => setComparisonOpen(false)}
          title="Stock Comparison Report"
          subtitle={comparison ? `${comparison.session.title || 'Stock Count'} · ${formatDate(comparison.session.countDate)}` : 'Computer stock vs physical stock'}
          icon={<Eye className="h-4 w-4" />}
          size="2xl"
          testId="staff-stock-comparison-modal"
          footer={
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button type="button" className="btn-secondary h-10" onClick={() => setComparisonOpen(false)}>
                Close
              </button>
              <button type="button" className="btn-primary h-10" onClick={printComparison} disabled={!comparison}>
                Print Report
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            {comparisonError ? (
              <div className="alert-error" role="alert">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{comparisonError}</span>
              </div>
            ) : null}
            {comparisonLoading ? (
              <div className="py-10 text-center text-sm text-slate-500">
                <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" /> Loading comparison...
              </div>
            ) : comparison ? (
              <>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-5">
                  {[
                    ['Total Items', comparison.summary.totalItems],
                    ['Counted', comparison.summary.counted],
                    ['Matched', comparison.summary.matched ?? 0],
                    ['Excess', comparison.summary.excess ?? 0],
                    ['Shortage', comparison.summary.shortage ?? 0],
                    ['Net Difference', comparison.summary.netDifference ?? 0],
                    ['Approved', comparison.summary.approved],
                    ['Pending', comparison.summary.pending],
                    ['Total Value Impact', formatINR(comparison.summary.totalValueImpact ?? 0)],
                    ['Approved Value Impact', formatINR(comparison.summary.approvedValueImpact ?? 0)],
                  ].map(([label, value]) => (
                    <div key={String(label)} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
                      <p className="mt-0.5 text-sm font-extrabold text-slate-900">{value}</p>
                    </div>
                  ))}
                </div>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                  <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} />
                  Show only items with a difference ({visibleComparison.length} of {comparison.items.length})
                </label>
                <div className="max-h-[420px] overflow-auto rounded-xl border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-xs">
                    <thead className="sticky top-0 bg-slate-50">
                      <tr>
                        <th className="th">Item</th>
                        <th className="th">Batch / Expiry</th>
                        <th className="th text-right">Computer</th>
                        <th className="th text-right">Physical</th>
                        <th className="th text-right">Difference</th>
                        <th className="th text-right">Value Impact</th>
                        <th className="th">Approval</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {visibleComparison.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="td py-6 text-center text-slate-500">
                            {onlyDiff ? 'No differences found.' : 'No items in this stock count.'}
                          </td>
                        </tr>
                      ) : (
                        visibleComparison.map((it) => (
                          <tr key={it.id} className="align-top">
                            <td className="td">
                              <p className="font-semibold text-slate-900">{it.name}</p>
                              <p className="text-[11px] text-slate-500">{[it.itemCode, it.barcode, it.company, it.rackNo].filter(Boolean).join(' · ')}</p>
                            </td>
                            <td className="td">{it.batchNo || '—'}{it.expiryDate ? ` / ${formatDate(it.expiryDate)}` : ''}</td>
                            <td className="td text-right">{it.computerStock}</td>
                            <td className="td text-right">{it.physicalStock ?? '—'}</td>
                            <td className="td text-right font-bold">{it.difference === null ? '—' : it.difference > 0 ? `+${it.difference}` : it.difference}</td>
                            <td className="td text-right">{it.valueImpact !== null && it.valueImpact !== undefined ? formatINR(it.valueImpact) : '—'}</td>
                            <td className="td">
                              {it.approvalStatus === 'APPROVED' ? (
                                <span className="badge border-emerald-200 bg-emerald-50 text-emerald-700">Approved</span>
                              ) : (
                                <span className="badge border-amber-200 bg-amber-50 text-amber-800">Pending</span>
                              )}
                              <p className="mt-0.5 text-[11px] text-slate-500">Updated: {it.updatedByStaff?.name || (it.physicalStock !== null ? 'Owner' : '—')}</p>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            ) : null}
          </div>
        </Modal>

        {cameraOpen ? (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/80 p-3" role="dialog" aria-modal="true" aria-label="Scan barcode with camera">
            <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                <p className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
                  <Camera className="h-4 w-4 text-indigo-600" /> Scan Item Barcode
                </p>
                <button
                  type="button"
                  onClick={() => {
                    stopCamera();
                    setCameraOpen(false);
                  }}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label="Close camera"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="space-y-3 p-4">
                <div className="relative overflow-hidden rounded-xl bg-slate-900">
                  <video ref={videoRef} className="h-64 w-full object-cover" muted playsInline />
                  <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-amber-400/90 shadow" />
                </div>
                {cameraError ? (
                  <p className="text-xs text-red-700" role="alert">{cameraError}</p>
                ) : (
                  <p className="text-xs text-slate-500">
                    Hold the item barcode steady inside the frame. The first barcode detected is matched to this stock
                    count and opens the row for physical stock entry.
                  </p>
                )}
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      stopCamera();
                      setCameraOpen(false);
                    }}
                    className="btn-secondary h-9"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="eyebrow">Stock</span>
          <h2 className="font-display text-xl font-extrabold text-slate-900">Physical Stock Count</h2>
          <p className="text-sm text-slate-500">
            Count physical stock for the owner&apos;s stock count sessions, scan items with a barcode or camera, and see
            the updates you made. The owner approves items to update Product Master.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('sessions')}
            className={tab === 'sessions' ? 'btn-primary h-10' : 'btn-secondary h-10'}
          >
            <ClipboardCheck className="h-4 w-4" /> Stock Counts
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={tab === 'history' ? 'btn-primary h-10' : 'btn-secondary h-10'}
            data-staff-stock-history-tab
          >
            <History className="h-4 w-4" /> My Updates
          </button>
          {tab === 'sessions' && canCreate ? (
            <button
              type="button"
              className="btn-primary h-10"
              onClick={() => {
                setCreateDate(todayInput());
                setCreateTitle('');
                setCreateIncludeProducts(true);
                setCreateImportNew(true);
                setCreateError('');
                setCreateOpen(true);
              }}
              data-staff-stock-new
            >
              <Plus className="h-4 w-4" /> New Stock Count
            </button>
          ) : null}
        </div>
      </div>

      {notice ? (
        <div className="alert-success" role="status">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> <span>{notice}</span>
        </div>
      ) : null}

      {tab === 'sessions' ? (
        <>
          {listError ? (
            <div className="alert-error" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{listError}</span>
            </div>
          ) : null}
          {listLoading && sessions.length === 0 ? (
            <div className="card p-10 text-center text-sm text-slate-500">Loading stock counts...</div>
          ) : sessions.length === 0 ? (
            <div className="card p-10 text-center text-sm text-slate-500">
              No stock count sessions yet.
              {canCreate ? ' Click New Stock Count to start one for today or any date.' : ' Ask your owner to create one.'}
            </div>
          ) : (
            <div className="table-shell overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="th">Count Date</th>
                    <th className="th">Title</th>
                    <th className="th">Status</th>
                    <th className="th text-right">Items</th>
                    <th className="th text-right">Counted</th>
                    <th className="th text-right">Approved</th>
                    <th className="th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {sessions.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/60" data-staff-stock-session={s.id}>
                      <td className="td font-semibold text-slate-900">{formatDate(s.countDate)}</td>
                      <td className="td">
                        <p className="font-medium text-slate-800">{s.title || 'Stock Count'}</p>
                        <p className="text-[11px] text-slate-500">
                          {s.createdByStaff?.name ? `By ${s.createdByStaff.name}` : 'By Owner'}
                        </p>
                      </td>
                      <td className="td">
                        <span
                          className={`badge ${
                            s.status === 'COMPLETED'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : 'border-amber-200 bg-amber-50 text-amber-800'
                          }`}
                        >
                          {s.status === 'COMPLETED' ? 'Closed' : 'Open'}
                        </span>
                      </td>
                      <td className="td text-right">{s.summary?.totalItems ?? 0}</td>
                      <td className="td text-right">{s.summary?.counted ?? 0}</td>
                      <td className="td text-right">{s.summary?.approved ?? 0}</td>
                      <td className="td text-right">
                        <button type="button" className="btn-primary btn-sm h-8" onClick={() => openSession(s.id)} data-staff-stock-open={s.id}>
                          <Eye className="h-3.5 w-3.5" /> Open
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="card flex flex-wrap items-end gap-3 p-4">
            <div>
              <label className="label" htmlFor="staff-hist-from">From date</label>
              <input id="staff-hist-from" type="date" className="input h-9 !py-1.5 text-sm" value={hFrom} onChange={(e) => setHFrom(e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="staff-hist-to">To date</label>
              <input id="staff-hist-to" type="date" className="input h-9 !py-1.5 text-sm" value={hTo} onChange={(e) => setHTo(e.target.value)} />
            </div>
            <div className="min-w-[200px] flex-1">
              <label className="label" htmlFor="staff-hist-q">Search item, item code, barcode or batch</label>
              <input id="staff-hist-q" className="input h-9 !py-1.5 text-sm" value={hQ} onChange={(e) => setHQ(e.target.value)} />
            </div>
            <button type="button" className="btn-secondary h-9" onClick={() => void loadHistory()} disabled={historyLoading}>
              <RefreshCw className={`h-4 w-4 ${historyLoading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
          {historyError ? (
            <div className="alert-error" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{historyError}</span>
            </div>
          ) : null}
          {historyLoading ? (
            <div className="card p-10 text-center text-sm text-slate-500">Loading your stock updates...</div>
          ) : historyRows.length === 0 ? (
            <div className="card p-10 text-center text-sm text-slate-500">No stock updates by you yet.</div>
          ) : (
            <div className="table-shell overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="th">Count Date</th>
                    <th className="th">Item</th>
                    <th className="th">Batch / Expiry</th>
                    <th className="th text-right">Computer</th>
                    <th className="th text-right">Physical</th>
                    <th className="th text-right">Difference</th>
                    <th className="th">Result</th>
                    <th className="th">Approval</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {historyRows.map((h) => (
                    <tr key={h.id} className="align-top hover:bg-slate-50/60">
                      <td className="td font-semibold text-slate-900">
                        {formatDate(h.session?.countDate)}
                        <p className="text-[11px] font-normal text-slate-500">{h.session?.title || 'Stock Count'}</p>
                      </td>
                      <td className="td">
                        <p className="font-semibold text-slate-900">{h.name}</p>
                        <p className="text-[11px] text-slate-500">{[h.itemCode, h.barcode, h.company].filter(Boolean).join(' · ')}</p>
                      </td>
                      <td className="td">{h.batchNo || '—'}{h.expiryDate ? ` / ${formatDate(h.expiryDate)}` : ''}</td>
                      <td className="td text-right">{h.computerStock}</td>
                      <td className="td text-right font-semibold">{h.physicalStock ?? '—'}</td>
                      <td className="td text-right font-bold">{h.difference === null ? '—' : h.difference > 0 ? `+${h.difference}` : h.difference}</td>
                      <td className="td">{diffBadge(h.difference)}</td>
                      <td className="td">
                        {h.approvalStatus === 'APPROVED' ? (
                          <span className="badge border-emerald-200 bg-emerald-50 text-emerald-700">Approved</span>
                        ) : (
                          <span className="badge border-amber-200 bg-amber-50 text-amber-800">Pending</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <Modal
        open={createOpen}
        onClose={() => {
          if (!creating) setCreateOpen(false);
        }}
        title="New Physical Stock Count"
        subtitle="Choose the count date. You can add items by scanning or importing computer stock afterwards."
        icon={<ClipboardCheck className="h-4 w-4" />}
        size="lg"
        testId="staff-stock-create-modal"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button type="button" className="btn-secondary h-10" onClick={() => setCreateOpen(false)} disabled={creating}>
              Cancel
            </button>
            <button type="button" className="btn-primary h-10" onClick={() => void submitCreate()} disabled={creating} data-staff-stock-create-submit>
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Create Stock Count
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          {createError ? (
            <div className="alert-error" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{createError}</span>
            </div>
          ) : null}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="staff-stock-date">Count Date <span className="text-red-500">*</span></label>
              <input id="staff-stock-date" type="date" className="input !py-2" value={createDate} onChange={(e) => setCreateDate(e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="staff-stock-title">Title (optional)</label>
              <input id="staff-stock-title" className="input !py-2" value={createTitle} onChange={(e) => setCreateTitle(e.target.value)} placeholder="e.g. Market stock check" maxLength={160} />
            </div>
          </div>
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" className="mt-0.5" checked={createIncludeProducts} onChange={(e) => setCreateIncludeProducts(e.target.checked)} />
            <span>
              <span className="font-semibold">Match items from Product Master</span>
              <span className="block text-xs text-slate-500">Loads Product Master items and their computer stock into this count.</span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" className="mt-0.5" checked={createImportNew} onChange={(e) => setCreateImportNew(e.target.checked)} />
            <span>
              <span className="font-semibold">Allow new items</span>
              <span className="block text-xs text-slate-500">Items scanned or imported that are not in Product Master yet can be added.</span>
            </span>
          </label>
        </div>
      </Modal>
    </div>
  );
}
