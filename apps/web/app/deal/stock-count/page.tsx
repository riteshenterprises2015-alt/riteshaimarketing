'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  FileSpreadsheet,
  History,
  Loader2,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  ScanLine,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import Modal from '@/components/ui/Modal';
import StockImportModal from '@/components/stock/StockImportModal';
import { formatDate, formatINR } from '@/lib/deals';

type StockFieldKey = 'company' | 'unit1' | 'unit2' | 'rackNo' | 'rate' | 'mrp';

const FIELD_OPTIONS: Array<{ key: StockFieldKey; label: string }> = [
  { key: 'company', label: 'Company' },
  { key: 'unit1', label: 'Unit 1' },
  { key: 'unit2', label: 'Unit 2' },
  { key: 'rackNo', label: 'Rack No' },
  { key: 'rate', label: 'Rate' },
  { key: 'mrp', label: 'MRP' },
];

interface StockSummary {
  totalItems: number;
  counted: number;
  pending: number;
  approved: number;
  matched: number;
  excess: number;
  shortage: number;
  netDifference: number;
  totalValueImpact?: number;
  approvedValueImpact?: number;
}

interface StockSession {
  id: string;
  countDate: string | null;
  title: string;
  notes: string;
  status: string;
  options: {
    includeProductItems: boolean;
    importNewItems: boolean;
    fields: string[];
    company: string;
    group: string;
    category: string;
    rackNo: string;
  };
  createdByStaff: { id: string; name: string } | null;
  approvedAt?: string | null;
  createdAt: string | null;
  summary?: StockSummary;
}

interface StockItemRow {
  id: string;
  stockCountId: string;
  itemCode: string;
  barcode: string;
  name: string;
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
  approvedAt: string | null;
  approvedByStaff: { id: string; name: string } | null;
  updatedByStaff: { id: string; name: string } | null;
  updatedByUserId: string | null;
  remark: string;
  source: string;
  valueImpact?: number | null;
}

interface StockDetail {
  session: StockSession;
  items: StockItemRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: StockSummary;
}

interface RowDraft {
  physicalStock: string;
  batchNo: string;
  expiryDate: string;
}

interface HistoryRow extends StockItemRow {
  session: { id: string; countDate: string | null; title: string; status: string; createdByStaff: { id: string; name: string } | null } | null;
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

function draftFromItem(it: StockItemRow): RowDraft {
  return {
    physicalStock: typeof it.physicalStock === 'number' ? String(it.physicalStock) : '',
    batchNo: it.batchNo || '',
    expiryDate: toDateInput(it.expiryDate),
  };
}

function diffBadge(diff: number | null) {
  if (diff === null) return <span className="badge border-slate-200 bg-slate-50 text-slate-500">Not counted</span>;
  if (diff === 0) return <span className="badge border-emerald-200 bg-emerald-50 text-emerald-700">Matched</span>;
  if (diff > 0) return <span className="badge border-sky-200 bg-sky-50 text-sky-700">Excess +{diff}</span>;
  return <span className="badge border-red-200 bg-red-50 text-red-700">Shortage {diff}</span>;
}

function emptyCreateForm() {
  return {
    countDate: todayInput(),
    title: '',
    notes: '',
    includeProductItems: true,
    importNewItems: true,
    fields: FIELD_OPTIONS.map((f) => f.key) as string[],
    company: '',
    group: '',
    category: '',
    rackNo: '',
  };
}

export default function StockCountPage() {
  const [tab, setTab] = useState<'sessions' | 'history'>('sessions');
  const [sessions, setSessions] = useState<StockSession[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [notice, setNotice] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  // Create session
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState(emptyCreateForm());
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  // Active session detail
  const [activeId, setActiveId] = useState<string | null>(null);
  const [detail, setDetail] = useState<StockDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [dq, setDq] = useState('');
  const [dStatus, setDStatus] = useState('ALL');
  const [dSort, setDSort] = useState('name');
  const [dPage, setDPage] = useState(1);
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [rowBusy, setRowBusy] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [approveFields, setApproveFields] = useState<string[]>([]);
  const [bulkApproveOpen, setBulkApproveOpen] = useState<'selected' | 'all' | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [sessionBusy, setSessionBusy] = useState(false);

  // Comparison
  const [comparisonOpen, setComparisonOpen] = useState(false);
  const [comparison, setComparison] = useState<{ session: StockSession; summary: StockSummary; items: StockItemRow[]; total: number } | null>(null);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [comparisonError, setComparisonError] = useState('');
  const [onlyDiff, setOnlyDiff] = useState(true);

  // Scan
  const [scanCode, setScanCode] = useState('');
  const [scanBusy, setScanBusy] = useState(false);
  const [scanMessage, setScanMessage] = useState('');
  const [scanError, setScanError] = useState(false);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);

  // History
  const [historyRows, setHistoryRows] = useState<HistoryRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [hFrom, setHFrom] = useState('');
  const [hTo, setHTo] = useState('');
  const [hQ, setHQ] = useState('');
  const [hPage, setHPage] = useState(1);
  const [hTotalPages, setHTotalPages] = useState(1);
  const [hTotal, setHTotal] = useState(0);

  const loadSessions = useCallback(async () => {
    setListLoading(true);
    setListError('');
    try {
      const params = new URLSearchParams();
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      const res = await api.get<{ stockCounts: StockSession[]; total: number }>(`/api/stock-counts?${params.toString()}`);
      setSessions(Array.isArray(res.stockCounts) ? res.stockCounts : []);
    } catch (e: any) {
      setListError(e?.message || 'Could not load stock count sessions.');
    } finally {
      setListLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const loadDetail = useCallback(
    async (id: string, opts?: { q?: string; status?: string; sort?: string; page?: number; keepDrafts?: boolean }) => {
      setDetailLoading(true);
      setDetailError('');
      try {
        const params = new URLSearchParams();
        const qv = opts?.q ?? dq;
        const sv = opts?.status ?? dStatus;
        const so = opts?.sort ?? dSort;
        const pg = opts?.page ?? dPage;
        if (qv.trim()) params.set('q', qv.trim());
        if (sv && sv !== 'ALL') params.set('status', sv);
        if (so) params.set('sort', so);
        params.set('page', String(pg));
        params.set('limit', '100');
        const res = await api.get<StockDetail>(`/api/stock-counts/${id}?${params.toString()}`);
        setDetail(res);
        setDrafts((prev) => {
          const next: Record<string, RowDraft> = {};
          for (const it of res.items) {
            next[it.id] = opts?.keepDrafts && prev[it.id] ? prev[it.id] : draftFromItem(it);
          }
          return next;
        });
      } catch (e: any) {
        setDetailError(e?.message || 'Could not load this stock count session.');
      } finally {
        setDetailLoading(false);
      }
    },
    [dq, dStatus, dSort, dPage]
  );

  const openSession = (id: string) => {
    setActiveId(id);
    setDetail(null);
    setDetailError('');
    setDq('');
    setDStatus('ALL');
    setDSort('name');
    setDPage(1);
    setSelectedIds(new Set());
    setScanMessage('');
    setScanCode('');
    setNotice('');
    void loadDetail(id, { q: '', status: 'ALL', sort: 'name', page: 1 });
  };

  // Debounced search in detail
  useEffect(() => {
    if (!activeId) return;
    const t = window.setTimeout(() => {
      void loadDetail(activeId, { keepDrafts: true });
    }, 350);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dq, dStatus, dSort, dPage]);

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

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const params = new URLSearchParams();
      if (hFrom) params.set('from', hFrom);
      if (hTo) params.set('to', hTo);
      if (hQ.trim()) params.set('q', hQ.trim());
      params.set('page', String(hPage));
      params.set('limit', '50');
      const res = await api.get<{ history: HistoryRow[]; total: number; totalPages: number }>(
        `/api/stock-counts/history?${params.toString()}`
      );
      setHistoryRows(Array.isArray(res.history) ? res.history : []);
      setHTotal(Number(res.total) || 0);
      setHTotalPages(Math.max(1, Number(res.totalPages) || 1));
    } catch (e: any) {
      setHistoryError(e?.message || 'Could not load stock history.');
    } finally {
      setHistoryLoading(false);
    }
  }, [hFrom, hTo, hQ, hPage]);

  useEffect(() => {
    if (tab !== 'history') return;
    const t = window.setTimeout(() => void loadHistory(), 250);
    return () => window.clearTimeout(t);
  }, [tab, loadHistory]);

  const submitCreate = async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(createForm.countDate)) {
      setCreateError('Select a valid count date.');
      return;
    }
    setCreating(true);
    setCreateError('');
    try {
      const payload = {
        countDate: createForm.countDate,
        title: createForm.title.trim() || undefined,
        notes: createForm.notes.trim() || undefined,
        options: {
          includeProductItems: createForm.includeProductItems,
          importNewItems: createForm.importNewItems,
          fields: createForm.fields,
          company: createForm.company.trim(),
          group: createForm.group.trim(),
          category: createForm.category.trim(),
          rackNo: createForm.rackNo.trim(),
        },
      };
      const res = await api.post<StockDetail & { message: string }>('/api/stock-counts', payload);
      setCreateOpen(false);
      setCreateForm(emptyCreateForm());
      setNotice(res.message || 'Stock count session created.');
      await loadSessions();
      if (res?.session?.id) {
        setActiveId(res.session.id);
        setDetail(res);
        setDq('');
        setDStatus('ALL');
        setDSort('name');
        setDPage(1);
        setSelectedIds(new Set());
        const next: Record<string, RowDraft> = {};
        for (const it of res.items || []) next[it.id] = draftFromItem(it);
        setDrafts(next);
      }
    } catch (e: any) {
      setCreateError(e?.message || 'Could not create the stock count session.');
    } finally {
      setCreating(false);
    }
  };

  const patchSession = async (id: string, status: 'OPEN' | 'COMPLETED') => {
    setSessionBusy(true);
    setDetailError('');
    try {
      const res = await api.patch<{ message: string }>(`/api/stock-counts/${id}`, { status });
      setNotice(res.message || (status === 'COMPLETED' ? 'Stock count closed.' : 'Stock count reopened.'));
      await loadSessions();
      if (activeId === id) await loadDetail(id, { keepDrafts: true });
    } catch (e: any) {
      setDetailError(e?.message || 'Could not update the stock count status.');
    } finally {
      setSessionBusy(false);
    }
  };

  const deleteSession = async (s: StockSession) => {
    if (!window.confirm(`Delete stock count "${s.title || formatDate(s.countDate)}"? This removes all its counted items.`)) return;
    setListError('');
    try {
      const res = await api.delete<{ message: string }>(`/api/stock-counts/${s.id}`);
      setNotice(res.message || 'Stock count session deleted.');
      if (activeId === s.id) {
        setActiveId(null);
        setDetail(null);
      }
      await loadSessions();
    } catch (e: any) {
      setListError(e?.message || 'Could not delete the session.');
    }
  };

  const changedFieldsFor = (it: StockItemRow, draft: RowDraft): Record<string, any> => {
    const patch: Record<string, any> = {};
    const orig = draftFromItem(it);
    if (draft.physicalStock.trim() !== orig.physicalStock) {
      const n = Number(draft.physicalStock);
      patch.physicalStock = draft.physicalStock.trim() === '' ? null : Number.isFinite(n) ? n : draft.physicalStock;
    }
    if (draft.batchNo.trim() !== orig.batchNo) patch.batchNo = draft.batchNo.trim();
    if (draft.expiryDate !== orig.expiryDate) patch.expiryDate = draft.expiryDate || null;
    return patch;
  };

  const updateDraft = (id: string, patch: Partial<RowDraft>) => {
    setDrafts((prev) => ({ ...prev, [id]: { ...(prev[id] || { physicalStock: '', batchNo: '', expiryDate: '' }), ...patch } }));
  };

  const saveItem = async (it: StockItemRow, opts?: { silent?: boolean }): Promise<boolean> => {
    if (!activeId) return false;
    const draft = drafts[it.id] || draftFromItem(it);
    const patch = changedFieldsFor(it, draft);
    if (Object.keys(patch).length === 0) {
      if (!opts?.silent) setNotice('No changes to save for this item.');
      return true;
    }
    setRowBusy(it.id);
    setDetailError('');
    try {
      const res = await api.patch<{ message: string; item: StockItemRow }>(`/api/stock-counts/${activeId}/items/${it.id}`, patch);
      if (!opts?.silent) setNotice(res.message || 'Stock updated.');
      return true;
    } catch (e: any) {
      setDetailError(e?.message || 'Could not save this item.');
      return false;
    } finally {
      setRowBusy(null);
    }
  };

  const saveAndReload = async (it: StockItemRow) => {
    const ok = await saveItem(it);
    if (ok) await loadDetail(activeId as string, { keepDrafts: false });
  };

  const approveItem = async (it: StockItemRow) => {
    if (!activeId) return;
    const draft = drafts[it.id] || draftFromItem(it);
    const patch = changedFieldsFor(it, draft);
    const draftPhysical = draft.physicalStock.trim();
    if (draftPhysical === '' && patch.physicalStock === undefined) {
      setDetailError('Enter physical stock before approving this item.');
      return;
    }
    setRowBusy(it.id);
    setDetailError('');
    try {
      const sessionFields = detail?.session.options.fields || [];
      const res = await api.post<{ message: string; productStock: number }>(`/api/stock-counts/${activeId}/items/${it.id}/approve`, {
        ...patch,
        fields: sessionFields,
      });
      setNotice(res.message || 'Item approved.');
      await loadDetail(activeId, { keepDrafts: false });
      await loadSessions();
    } catch (e: any) {
      setDetailError(e?.message || 'Could not approve this item.');
    } finally {
      setRowBusy(null);
    }
  };

  const openBulkApprove = (mode: 'selected' | 'all') => {
    if (mode === 'selected' && selectedIds.size === 0) return;
    setApproveFields(detail?.session.options.fields?.length ? [...detail.session.options.fields] : []);
    setBulkError('');
    setBulkApproveOpen(mode);
  };

  const runBulkApprove = async () => {
    if (!activeId || !bulkApproveOpen) return;
    setBulkBusy(true);
    setBulkError('');
    try {
      const payload: Record<string, any> = { fields: approveFields };
      if (bulkApproveOpen === 'selected') payload.itemIds = Array.from(selectedIds);
      else payload.all = true;
      const res = await api.post<{ message: string; approved: number; skipped: number; errors?: string[] }>(
        `/api/stock-counts/${activeId}/approve`,
        payload
      );
      setNotice(res.message + (res.errors?.length ? ' ' + res.errors.slice(0, 2).join(' | ') : ''));
      setBulkApproveOpen(null);
      setSelectedIds(new Set());
      await loadDetail(activeId, { keepDrafts: false });
      await loadSessions();
    } catch (e: any) {
      setBulkError(e?.message || 'Could not approve the selected items.');
    } finally {
      setBulkBusy(false);
    }
  };

  const openComparison = async () => {
    if (!activeId) return;
    setComparisonOpen(true);
    setComparison(null);
    setComparisonError('');
    setComparisonLoading(true);
    try {
      const res = await api.get<{ session: StockSession; summary: StockSummary; items: StockItemRow[]; total: number }>(
        `/api/stock-counts/${activeId}/comparison`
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
        <td>${it.approvalStatus === 'APPROVED' ? 'Approved' : 'Pending'}${it.updatedByStaff?.name ? ' · ' + esc(it.updatedByStaff.name) : ''}</td></tr>`
      )
      .join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Stock Comparison</title><style>
      body{font-family:Segoe UI,Arial,sans-serif;margin:24px;color:#0f172a} h1{font-size:18px;margin:0 0 4px}
      .muted{color:#64748b;font-size:11px} .sum{display:flex;gap:14px;flex-wrap:wrap;margin:12px 0;font-size:12px}
      .sum div{border:1px solid #cbd5e1;padding:6px 10px;border-radius:6px}
      table{width:100%;border-collapse:collapse;font-size:11px} th,td{border:1px solid #cbd5e1;padding:5px 6px;text-align:left;vertical-align:top}
      th{background:#eef2ff} .r{text-align:right} .b{font-weight:700}
    </style></head><body>
      <h1>Physical Stock Comparison — ${esc(comparison.session.title || 'Stock Count')}</h1>
      <div class="muted">Count date: ${esc(formatDate(comparison.session.countDate))} · Status: ${esc(comparison.session.status)}</div>
      <div class="sum"><div>Total items: <b>${comparison.summary.totalItems}</b></div><div>Counted: <b>${comparison.summary.counted}</b></div>
      <div>Matched: <b>${comparison.summary.matched}</b></div><div>Excess: <b>${comparison.summary.excess}</b></div>
      <div>Shortage: <b>${comparison.summary.shortage}</b></div><div>Net difference: <b>${comparison.summary.netDifference}</b></div>
      <div>Value impact: <b>${formatINR(comparison.summary.totalValueImpact ?? 0)}</b></div><div>Approved value impact: <b>${formatINR(comparison.summary.approvedValueImpact ?? 0)}</b></div></div>
      <table><thead><tr><th>Item</th><th>Batch / Expiry</th><th class="r">Computer</th><th class="r">Physical</th><th class="r">Difference</th><th class="r">Value Impact</th><th>Approval / Staff</th></tr></thead><tbody>${rows || '<tr><td colspan="7">No differences</td></tr>'}</tbody></table>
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

  const runScan = useCallback(
    async (rawCode: string) => {
      const code = rawCode.trim();
      if (!code || !activeId) return;
      setScanBusy(true);
      setScanError(false);
      setScanMessage('');
      setDetailError('');
      try {
        const res = await api.post<{ message: string; matches: StockItemRow[]; added: boolean }>(
          `/api/stock-counts/${activeId}/scan`,
          { code, addIfMissing: true }
        );
        const first = res.matches?.[0];
        setScanMessage(res.message || (first ? `Matched ${first.name}.` : 'Scanned.'));
        setScanCode('');
        if (first) {
          setHighlightId(first.id);
          setDq('');
          setDStatus('ALL');
          setDPage(1);
          await loadDetail(activeId, { q: '', status: 'ALL', sort: dSort, page: 1, keepDrafts: false });
          window.setTimeout(() => {
            const row = document.querySelector<HTMLElement>(`[data-stock-item-row="${first.id}"]`);
            row?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            const input = document.querySelector<HTMLInputElement>(`[data-stock-physical-input="${first.id}"]`);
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
    [activeId, dSort, loadDetail]
  );

  const stopCameraAndClose = () => {
    stopCamera();
    setCameraOpen(false);
  };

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
            stopCameraAndClose();
            setScanCode(value);
            void runScan(value);
          }
        } catch {
          /* keep polling until a code is detected or the modal is closed */
        }
      }, 350);
    } catch (e: any) {
      stopCamera();
      setCameraOpen(false);
      setCameraError(
        e?.name === 'NotAllowedError'
          ? 'Camera permission was denied. Type the barcode / item code in the scan box and press Scan.'
          : 'Could not start the camera. Type the barcode / item code in the scan box and press Scan.'
      );
    }
  };

  const summary = detail?.summary;
  const session = detail?.session;
  const isClosed = session?.status === 'COMPLETED';
  const items = detail?.items || [];

  const visibleComparisonItems = useMemo(() => {
    const list = comparison?.items || [];
    if (!onlyDiff) return list;
    return list.filter((it) => it.difference !== null && it.difference !== 0);
  }, [comparison, onlyDiff]);

  const counts = sessions;

  return (
    <div className="app-page">
      <div className="container-app">
        {!activeId ? (
          <>
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <span className="eyebrow">Deal · Stock</span>
                <h1 className="page-title mt-1 flex items-center gap-2">
                  <ClipboardCheck className="h-7 w-7 text-indigo-600" /> Physical Stock Count
                </h1>
                <p className="page-subtitle max-w-3xl">
                  Create a dated physical stock count, match items from Bulk Items / Product Master, import computer
                  stock from Excel, scan items with a barcode or mobile camera, update physical stock, batch and expiry,
                  approve the fields to write them to Product Master and compare the difference with staff attribution.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTab('sessions')}
                  className={tab === 'sessions' ? 'btn-primary h-10' : 'btn-secondary h-10'}
                  data-stock-tab-sessions
                >
                  <ClipboardCheck className="h-4 w-4" /> Stock Counts
                </button>
                <button
                  type="button"
                  onClick={() => setTab('history')}
                  className={tab === 'history' ? 'btn-primary h-10' : 'btn-secondary h-10'}
                  data-stock-tab-history
                >
                  <History className="h-4 w-4" /> Stock History
                </button>
                {tab === 'sessions' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setCreateForm(emptyCreateForm());
                      setCreateError('');
                      setCreateOpen(true);
                    }}
                    className="btn-primary h-10"
                    data-stock-count-new
                  >
                    <Plus className="h-4 w-4" /> New Stock Count
                  </button>
                ) : null}
              </div>
            </div>

            {notice ? (
              <div className="alert-success mb-4" role="status">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> <span>{notice}</span>
              </div>
            ) : null}

            {tab === 'sessions' ? (
              <>
                <div className="card mb-5 flex flex-wrap items-end gap-3 p-4">
                  <div>
                    <label className="label" htmlFor="stock-from">
                      From date
                    </label>
                    <input id="stock-from" type="date" className="input h-9 !py-1.5 text-sm" value={from} onChange={(e) => setFrom(e.target.value)} />
                  </div>
                  <div>
                    <label className="label" htmlFor="stock-to">
                      To date
                    </label>
                    <input id="stock-to" type="date" className="input h-9 !py-1.5 text-sm" value={to} onChange={(e) => setTo(e.target.value)} />
                  </div>
                  <button type="button" onClick={() => void loadSessions()} disabled={listLoading} className="btn-secondary h-9">
                    <RefreshCw className={`h-4 w-4 ${listLoading ? 'animate-spin' : ''}`} /> Refresh
                  </button>
                  {from || to ? (
                    <button
                      type="button"
                      className="btn-ghost h-9 text-xs"
                      onClick={() => {
                        setFrom('');
                        setTo('');
                      }}
                    >
                      Clear dates
                    </button>
                  ) : null}
                </div>

                {listError ? (
                  <div className="alert-error mb-4" role="alert">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{listError}</span>
                  </div>
                ) : null}

                {listLoading && counts.length === 0 ? (
                  <div className="card p-10 text-center text-sm text-slate-500">Loading stock counts...</div>
                ) : counts.length === 0 ? (
                  <div className="card flex flex-col items-center justify-center p-10 text-center">
                    <ClipboardCheck className="mb-3 h-10 w-10 text-indigo-300" />
                    <h2 className="font-display text-lg font-bold text-slate-900">No stock counts yet</h2>
                    <p className="mt-1 max-w-lg text-sm text-slate-500">
                      Start a new stock count for today (or any date). You can choose to match items from Bulk Items /
                      Product Master, choose which fields to verify, import computer stock and start counting.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setCreateForm(emptyCreateForm());
                        setCreateError('');
                        setCreateOpen(true);
                      }}
                      className="btn-primary mt-4 h-10"
                    >
                      <Plus className="h-4 w-4" /> New Stock Count
                    </button>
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
                          <th className="th text-right">Difference</th>
                          <th className="th text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {counts.map((s) => {
                          const sum = s.summary;
                          return (
                            <tr key={s.id} className="hover:bg-slate-50/60" data-stock-session-row={s.id}>
                              <td className="td font-semibold text-slate-900">{formatDate(s.countDate)}</td>
                              <td className="td">
                                <p className="font-medium text-slate-800">{s.title || 'Stock Count'}</p>
                                <p className="text-[11px] text-slate-500">
                                  {s.createdByStaff?.name ? `By ${s.createdByStaff.name}` : 'By Owner'}
                                  {s.options?.fields?.length ? ` · Fields: ${s.options.fields.join(', ')}` : ''}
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
                              <td className="td text-right">{sum?.totalItems ?? 0}</td>
                              <td className="td text-right">{sum?.counted ?? 0}</td>
                              <td className="td text-right">{sum?.approved ?? 0}</td>
                              <td className="td text-right font-semibold">
                                {sum ? (
                                  <span className={sum.netDifference > 0 ? 'text-sky-700' : sum.netDifference < 0 ? 'text-red-700' : 'text-emerald-700'}>
                                    {sum.netDifference > 0 ? `+${sum.netDifference}` : sum.netDifference}
                                  </span>
                                ) : (
                                  '—'
                                )}
                              </td>
                              <td className="td">
                                <div className="flex flex-wrap items-center justify-end gap-1.5">
                                  <button type="button" onClick={() => openSession(s.id)} className="btn-primary btn-sm h-8" data-stock-open={s.id}>
                                    <Eye className="h-3.5 w-3.5" /> Open
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      openSession(s.id);
                                      window.setTimeout(() => void openComparisonFor(s.id), 0);
                                    }}
                                    className="btn-secondary btn-sm h-8"
                                  >
                                    Comparison
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void patchSession(s.id, s.status === 'COMPLETED' ? 'OPEN' : 'COMPLETED')}
                                    disabled={sessionBusy}
                                    className="btn-secondary btn-sm h-8"
                                  >
                                    {s.status === 'COMPLETED' ? 'Reopen' : 'Close'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void deleteSession(s)}
                                    className="btn-ghost btn-sm h-8 px-2 text-slate-400 hover:text-red-600"
                                    aria-label="Delete stock count session"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                <Modal
                  open={createOpen}
                  onClose={() => {
                    if (!creating) setCreateOpen(false);
                  }}
                  title="New Physical Stock Count"
                  subtitle="Choose the count date and what to match and verify. Approval updates the Product Master stock (and the selected fields)."
                  icon={<ClipboardCheck className="h-4 w-4" />}
                  size="xl"
                  testId="stock-create-modal"
                  footer={
                    <div className="flex items-center justify-end gap-2">
                      <button type="button" className="btn-secondary h-10" onClick={() => setCreateOpen(false)} disabled={creating}>
                        Cancel
                      </button>
                      <button type="button" className="btn-primary h-10" onClick={() => void submitCreate()} disabled={creating} data-stock-create-submit>
                        {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                        Create Stock Count
                      </button>
                    </div>
                  }
                >
                  <div className="space-y-4">
                    {createError ? (
                      <div className="alert-error" role="alert">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{createError}</span>
                      </div>
                    ) : null}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label className="label" htmlFor="stock-count-date">
                          Count Date <span className="text-red-500">*</span>
                        </label>
                        <input
                          id="stock-count-date"
                          type="date"
                          className="input !py-2"
                          value={createForm.countDate}
                          onChange={(e) => setCreateForm((f) => ({ ...f, countDate: e.target.value }))}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="label" htmlFor="stock-count-title">
                          Title (optional)
                        </label>
                        <input
                          id="stock-count-title"
                          className="input !py-2"
                          placeholder="e.g. Monthly stock check — Warehouse"
                          value={createForm.title}
                          onChange={(e) => setCreateForm((f) => ({ ...f, title: e.target.value }))}
                          maxLength={160}
                        />
                      </div>
                    </div>
                    <div>
                      <label className="label" htmlFor="stock-count-notes">
                        Notes (optional)
                      </label>
                      <input
                        id="stock-count-notes"
                        className="input !py-2"
                        value={createForm.notes}
                        onChange={(e) => setCreateForm((f) => ({ ...f, notes: e.target.value }))}
                        maxLength={500}
                      />
                    </div>

                    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-600">Step 1 — What to match</p>
                      <label className="flex items-start gap-2 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          checked={createForm.includeProductItems}
                          onChange={(e) => setCreateForm((f) => ({ ...f, includeProductItems: e.target.checked }))}
                          data-stock-opt-match
                        />
                        <span>
                          <span className="font-semibold">Match items from Bulk Items / Product Master</span>
                          <span className="block text-xs text-slate-500">
                            Loads existing Product Master items (with their computer stock) into the count. You can still
                            import computer stock or scan items.
                          </span>
                        </span>
                      </label>
                      <label className="flex items-start gap-2 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          checked={createForm.importNewItems}
                          onChange={(e) => setCreateForm((f) => ({ ...f, importNewItems: e.target.checked }))}
                          data-stock-opt-new
                        />
                        <span>
                          <span className="font-semibold">Allow new items</span>
                          <span className="block text-xs text-slate-500">
                            New rows from the computer stock Excel / scan can be added to the count and, on approval,
                            added to Product Master as new items.
                          </span>
                        </span>
                      </label>
                    </div>

                    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
                        Step 2 — Fields to verify and apply on approval
                      </p>
                      <p className="text-xs text-slate-500">
                        Stock quantity is always updated on approval. Tick the other fields you want to check and write to
                        Product Master when an item is approved.
                      </p>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {FIELD_OPTIONS.map((f) => (
                          <label key={f.key} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700">
                            <input
                              type="checkbox"
                              checked={createForm.fields.includes(f.key)}
                              onChange={(e) =>
                                setCreateForm((prev) => ({
                                  ...prev,
                                  fields: e.target.checked ? [...prev.fields, f.key] : prev.fields.filter((x) => x !== f.key),
                                }))
                              }
                              data-stock-opt-field={f.key}
                            />
                            {f.label}
                          </label>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
                        Optional filters — load only matching items
                      </p>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {(
                          [
                            ['company', 'Company'],
                            ['group', 'Group'],
                            ['category', 'Category'],
                            ['rackNo', 'Rack No'],
                          ] as Array<[keyof typeof createForm, string]>
                        ).map(([key, label]) => (
                          <div key={key}>
                            <label className="label" htmlFor={`stock-opt-${key}`}>
                              {label}
                            </label>
                            <input
                              id={`stock-opt-${key}`}
                              className="input !py-1.5 text-sm"
                              value={String(createForm[key])}
                              onChange={(e) => setCreateForm((f) => ({ ...f, [key]: e.target.value }))}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </Modal>
              </>
            ) : (
              <>
                <div className="card mb-5 flex flex-wrap items-end gap-3 p-4">
                  <div>
                    <label className="label" htmlFor="hist-from">
                      From date
                    </label>
                    <input
                      id="hist-from"
                      type="date"
                      className="input h-9 !py-1.5 text-sm"
                      value={hFrom}
                      onChange={(e) => {
                        setHFrom(e.target.value);
                        setHPage(1);
                      }}
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="hist-to">
                      To date
                    </label>
                    <input
                      id="hist-to"
                      type="date"
                      className="input h-9 !py-1.5 text-sm"
                      value={hTo}
                      onChange={(e) => {
                        setHTo(e.target.value);
                        setHPage(1);
                      }}
                    />
                  </div>
                  <div className="min-w-[200px] flex-1">
                    <label className="label" htmlFor="hist-q">
                      Search item, item code, barcode, company or batch
                    </label>
                    <input
                      id="hist-q"
                      className="input h-9 !py-1.5 text-sm"
                      placeholder="e.g. LED PANEL / AG-1021 / 890123... / BATCH-01"
                      value={hQ}
                      onChange={(e) => {
                        setHQ(e.target.value);
                        setHPage(1);
                      }}
                    />
                  </div>
                  <button type="button" onClick={() => void loadHistory()} className="btn-secondary h-9" disabled={historyLoading}>
                    <RefreshCw className={`h-4 w-4 ${historyLoading ? 'animate-spin' : ''}`} /> Refresh
                  </button>
                </div>

                {historyError ? (
                  <div className="alert-error mb-4" role="alert">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{historyError}</span>
                  </div>
                ) : null}

                <p className="mb-3 text-xs text-slate-500">
                  {hTotal} record(s) across all stock count dates. Shows what was found, what was missing (shortage),
                  who updated each item and who approved it.
                </p>

                {historyLoading && historyRows.length === 0 ? (
                  <div className="card p-10 text-center text-sm text-slate-500">Loading stock history...</div>
                ) : historyRows.length === 0 ? (
                  <div className="card p-10 text-center text-sm text-slate-500">
                    No stock count updates found for this date range and search.
                  </div>
                ) : (
                  <div className="table-shell overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-xs">
                      <thead className="bg-slate-50">
                        <tr>
                          <th className="th">Count Date</th>
                          <th className="th">Session</th>
                          <th className="th">Item</th>
                          <th className="th">Batch / Expiry</th>
                          <th className="th text-right">Computer</th>
                          <th className="th text-right">Physical</th>
                          <th className="th text-right">Difference</th>
                          <th className="th">Result</th>
                          <th className="th">Updated By</th>
                          <th className="th">Approval</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {historyRows.map((h) => (
                          <tr key={h.id} className="align-top hover:bg-slate-50/60" data-stock-history-row={h.id}>
                            <td className="td font-semibold text-slate-900">{formatDate(h.session?.countDate)}</td>
                            <td className="td">
                              <p className="font-medium text-slate-800">{h.session?.title || 'Stock Count'}</p>
                              <p className="text-[11px] text-slate-500">{h.session?.status === 'COMPLETED' ? 'Closed' : 'Open'}</p>
                            </td>
                            <td className="td">
                              <p className="font-semibold text-slate-900">{h.name}</p>
                              <p className="text-[11px] text-slate-500">
                                {[h.itemCode, h.barcode, h.company, h.rackNo].filter(Boolean).join(' · ')}
                              </p>
                            </td>
                            <td className="td">{h.batchNo || '—'}{h.expiryDate ? ` / ${formatDate(h.expiryDate)}` : ''}</td>
                            <td className="td text-right">{h.computerStock}</td>
                            <td className="td text-right font-semibold">{h.physicalStock ?? '—'}</td>
                            <td className="td text-right font-bold">
                              {h.difference === null ? '—' : h.difference > 0 ? `+${h.difference}` : h.difference}
                            </td>
                            <td className="td">{diffBadge(h.difference)}</td>
                            <td className="td">{h.updatedByStaff?.name || (h.physicalStock !== null ? 'Owner' : '—')}</td>
                            <td className="td">
                              {h.approvalStatus === 'APPROVED' ? (
                                <span className="badge border-emerald-200 bg-emerald-50 text-emerald-700">
                                  Approved{h.approvedByStaff?.name ? ` by ${h.approvedByStaff.name}` : ''}
                                </span>
                              ) : (
                                <span className="badge border-amber-200 bg-amber-50 text-amber-800">Pending</span>
                              )}
                              {h.approvedAt ? <p className="mt-0.5 text-[10px] text-slate-400">{formatDate(h.approvedAt)}</p> : null}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {hTotalPages > 1 ? (
                  <div className="mt-3 flex items-center justify-end gap-2 text-xs">
                    <button type="button" className="btn-secondary btn-sm h-8" disabled={hPage <= 1} onClick={() => setHPage((p) => p - 1)}>
                      Previous
                    </button>
                    <span className="text-slate-500">
                      Page {hPage} of {hTotalPages}
                    </span>
                    <button type="button" className="btn-secondary btn-sm h-8" disabled={hPage >= hTotalPages} onClick={() => setHPage((p) => p + 1)}>
                      Next
                    </button>
                  </div>
                ) : null}
              </>
            )}
          </>
        ) : (
          <>
            {/* Detail view */}
            <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveId(null);
                    setDetail(null);
                    setSelectedIds(new Set());
                    setNotice('');
                    setScanMessage('');
                  }}
                  className="btn-ghost mb-2 h-8 px-2 text-xs"
                  data-stock-back
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Back to Stock Counts
                </button>
                <span className="eyebrow">Deal · Stock Count</span>
                <h1 className="page-title mt-1 flex flex-wrap items-center gap-2">
                  {session?.title || 'Stock Count'}
                  {session ? (
                    <span
                      className={`badge ${
                        isClosed ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-800'
                      }`}
                    >
                      {isClosed ? 'Closed' : 'Open'}
                    </span>
                  ) : null}
                </h1>
                <p className="page-subtitle">
                  Count date: {formatDate(session?.countDate)}
                  {session?.createdByStaff?.name ? ` · Created by ${session.createdByStaff.name}` : ''}
                  {session?.options?.fields?.length
                    ? ` · On approval applies: Stock + ${session.options.fields.join(', ')}`
                    : ' · On approval applies: Stock only'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!isClosed ? (
                  <button type="button" onClick={() => setImportOpen(true)} className="btn-secondary h-10" data-stock-import-open>
                    <FileSpreadsheet className="h-4 w-4" /> Import Computer Stock
                  </button>
                ) : null}
                <button type="button" onClick={() => void openComparison()} className="btn-secondary h-10" data-stock-comparison-open>
                  <Eye className="h-4 w-4" /> Comparison Report
                </button>
                {!isClosed ? (
                  <button
                    type="button"
                    onClick={() => openBulkApprove('all')}
                    className="btn-primary h-10"
                    disabled={!detail || summary?.counted === 0}
                    data-stock-approve-all
                  >
                    <CheckCircle2 className="h-4 w-4" /> Approve Counted
                  </button>
                ) : null}
                {session ? (
                  <button
                    type="button"
                    onClick={() => void patchSession(session.id, isClosed ? 'OPEN' : 'COMPLETED')}
                    disabled={sessionBusy}
                    className="btn-secondary h-10"
                    data-stock-toggle-status
                  >
                    {isClosed ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                    {isClosed ? 'Reopen' : 'Close Count'}
                  </button>
                ) : null}
              </div>
            </div>

            {notice ? (
              <div className="alert-success mb-4" role="status">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> <span>{notice}</span>
              </div>
            ) : null}
            {detailError ? (
              <div className="alert-error mb-4" role="alert">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{detailError}</span>
              </div>
            ) : null}
            {isClosed ? (
              <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                This stock count is closed. Reopen it to edit items, import computer stock or approve pending rows.
              </div>
            ) : null}

            {!detail && detailLoading ? (
              <div className="card p-10 text-center text-sm text-slate-500">Loading stock count...</div>
            ) : detail && summary ? (
              <>
                <div className="mb-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
                  {[
                    ['Items', summary.totalItems, 'text-slate-900'],
                    ['Counted', summary.counted, 'text-indigo-700'],
                    ['Pending', summary.pending, 'text-amber-700'],
                    ['Approved', summary.approved, 'text-emerald-700'],
                    ['Matched', summary.matched, 'text-emerald-700'],
                    ['Excess', summary.excess, 'text-sky-700'],
                    ['Shortage', summary.shortage, 'text-red-700'],
                    ['Net Diff', summary.netDifference > 0 ? `+${summary.netDifference}` : summary.netDifference, summary.netDifference < 0 ? 'text-red-700' : 'text-slate-900'],
                  ].map(([label, value, cls]) => (
                    <div key={String(label)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 shadow-sm">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
                      <p className={`mt-0.5 text-lg font-extrabold ${cls}`}>{value}</p>
                    </div>
                  ))}
                </div>

                {/* Scan bar */}
                <div className="card mb-4 space-y-2 p-4">
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="min-w-[220px] flex-1">
                      <label className="label" htmlFor="scan-code-input">
                        Scan barcode / item code / batch no
                      </label>
                      <input
                        id="scan-code-input"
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
                        disabled={isClosed || scanBusy}
                      />
                    </div>
                    <button
                      type="button"
                      className="btn-primary h-10"
                      onClick={() => void runScan(scanCode)}
                      disabled={!scanCode.trim() || scanBusy || isClosed}
                      data-testid="scan-submit"
                    >
                      {scanBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanLine className="h-4 w-4" />} Scan
                    </button>
                    <button
                      type="button"
                      className="btn-secondary h-10"
                      onClick={() => void openCamera()}
                      disabled={scanBusy || isClosed}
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
                      Scanning matches barcode, item code or batch in this count. If the code is not in the count yet, it
                      is looked up in Product Master and added automatically.
                    </p>
                  )}
                </div>

                {/* Search & filters */}
                <div className="card mb-4 flex flex-wrap items-end gap-3 p-4">
                  <div className="min-w-[220px] flex-1">
                    <label className="label" htmlFor="stock-detail-q">
                      Search items (name, group, company, category, item code, barcode, rack, MRP, batch)
                    </label>
                    <input
                      id="stock-detail-q"
                      className="input h-9 !py-1.5 text-sm"
                      placeholder="e.g. LED / Agarol / AG-1021 / 8901234567890 / 450 / R-04"
                      value={dq}
                      onChange={(e) => {
                        setDq(e.target.value);
                        setDPage(1);
                      }}
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="stock-detail-status">
                      Status
                    </label>
                    <select
                      id="stock-detail-status"
                      className="input h-9 !py-1.5 text-sm"
                      value={dStatus}
                      onChange={(e) => {
                        setDStatus(e.target.value);
                        setDPage(1);
                      }}
                    >
                      <option value="ALL">All</option>
                      <option value="COUNTED">Counted</option>
                      <option value="PENDING">Pending approval</option>
                      <option value="APPROVED">Approved</option>
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor="stock-detail-sort">
                      Sort
                    </label>
                    <select
                      id="stock-detail-sort"
                      className="input h-9 !py-1.5 text-sm"
                      value={dSort}
                      onChange={(e) => {
                        setDSort(e.target.value);
                        setDPage(1);
                      }}
                    >
                      <option value="name">Item Name</option>
                      <option value="difference">Difference</option>
                      <option value="rack">Rack No</option>
                      <option value="company">Company</option>
                    </select>
                  </div>
                  <button type="button" onClick={() => void loadDetail(activeId, { keepDrafts: true })} className="btn-secondary h-9" disabled={detailLoading}>
                    <RefreshCw className={`h-4 w-4 ${detailLoading ? 'animate-spin' : ''}`} /> Refresh
                  </button>
                </div>

                {selectedIds.size > 0 && !isClosed ? (
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm shadow-sm">
                    <span className="font-semibold text-slate-800">{selectedIds.size} selected</span>
                    <div className="flex items-center gap-2">
                      <button type="button" className="btn-ghost h-9 text-xs" onClick={() => setSelectedIds(new Set())}>
                        Clear selection
                      </button>
                      <button type="button" className="btn-primary h-9" onClick={() => openBulkApprove('selected')} data-stock-approve-selected>
                        <CheckCircle2 className="h-4 w-4" /> Approve Selected ({selectedIds.size})
                      </button>
                    </div>
                  </div>
                ) : null}

                {items.length === 0 ? (
                  <div className="card p-10 text-center">
                    <p className="text-sm font-medium text-slate-700">
                      {detail.total === 0
                        ? 'No items in this stock count yet. Import computer stock from Excel or scan a barcode / item code to add items from Product Master.'
                        : 'No items match this search or filter.'}
                    </p>
                  </div>
                ) : (
                  <div className="table-shell overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-xs">
                      <thead className="bg-slate-50">
                        <tr>
                          {!isClosed ? (
                            <th className="th w-8">
                              <input
                                type="checkbox"
                                aria-label="Select all items on this page"
                                checked={items.length > 0 && items.every((it) => selectedIds.has(it.id))}
                                onChange={() =>
                                  setSelectedIds((prev) => {
                                    if (items.every((it) => prev.has(it.id))) return new Set();
                                    return new Set(items.map((it) => it.id));
                                  })
                                }
                              />
                            </th>
                          ) : null}
                          <th className="th">Item</th>
                          <th className="th text-right">Computer</th>
                          <th className="th">Physical Stock</th>
                          <th className="th">Difference</th>
                          <th className="th">Batch No</th>
                          <th className="th">Expiry</th>
                          <th className="th">Updated By</th>
                          <th className="th">Approval</th>
                          <th className="th text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {items.map((it) => {
                          const draft = drafts[it.id] || draftFromItem(it);
                          const busy = rowBusy === it.id;
                          const livePhysical = draft.physicalStock.trim() === '' || !Number.isFinite(Number(draft.physicalStock))
                            ? null
                            : Number(draft.physicalStock);
                          const liveDiff = livePhysical === null ? null : Math.round((livePhysical - it.computerStock) * 100) / 100;
                          const approved = it.approvalStatus === 'APPROVED';
                          const rowSelected = selectedIds.has(it.id);
                          return (
                            <tr
                              key={it.id}
                              data-testid="stock-item-row"
                              data-stock-item-row={it.id}
                              data-item-id={it.id}
                              className={`align-top ${highlightId === it.id ? 'bg-amber-50 ring-2 ring-amber-300' : 'hover:bg-slate-50/60'}`}
                            >
                              {!isClosed ? (
                                <td className="td">
                                  <input
                                    type="checkbox"
                                    aria-label={`Select ${it.name}`}
                                    checked={rowSelected}
                                    onChange={() =>
                                      setSelectedIds((prev) => {
                                        const next = new Set(prev);
                                        if (next.has(it.id)) next.delete(it.id);
                                        else next.add(it.id);
                                        return next;
                                      })
                                    }
                                  />
                                </td>
                              ) : null}
                              <td className="td min-w-[190px]">
                                <p className="font-semibold text-slate-900">{it.name}</p>
                                <p className="text-[11px] text-slate-500">
                                  {[it.itemCode, it.barcode, it.company, it.groupName, it.category, it.rackNo, it.unit1, it.unit2]
                                    .filter(Boolean)
                                    .join(' · ') || '—'}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  {it.mrp !== null ? `MRP ${formatINR(it.mrp)}` : ''}
                                  {it.rate !== null ? ` · Rate ${formatINR(it.rate)}` : ''}
                                  {it.gstRate !== null ? ` · GST ${it.gstRate}%` : ''}
                                  {it.hsn ? ` · HSN ${it.hsn}` : ''}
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
                                  data-stock-physical-input={it.id}
                                  aria-label={`Physical stock for ${it.name}`}
                                  className="input !w-24 !px-2 !py-1.5 text-sm"
                                  value={draft.physicalStock}
                                  onChange={(e) => updateDraft(it.id, { physicalStock: e.target.value })}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      if (!approved && !isClosed) void approveItem(it);
                                      else if (!isClosed) void saveAndReload(it);
                                    }
                                  }}
                                  disabled={busy || isClosed}
                                />
                              </td>
                              <td className="td">{diffBadge(liveDiff)}</td>
                              <td className="td">
                                <input
                                  className="input !w-28 !px-2 !py-1.5 text-xs"
                                  placeholder="Batch no"
                                  aria-label={`Batch number for ${it.name}`}
                                  value={draft.batchNo}
                                  onChange={(e) => updateDraft(it.id, { batchNo: e.target.value })}
                                  disabled={busy || isClosed}
                                />
                              </td>
                              <td className="td">
                                <input
                                  type="date"
                                  className="input !w-36 !px-2 !py-1.5 text-xs"
                                  aria-label={`Expiry date for ${it.name}`}
                                  value={draft.expiryDate}
                                  onChange={(e) => updateDraft(it.id, { expiryDate: e.target.value })}
                                  disabled={busy || isClosed}
                                />
                              </td>
                              <td className="td text-[11px] text-slate-600">
                                {it.updatedByStaff?.name ? (
                                  <>
                                    <span className="font-semibold text-slate-800">{it.updatedByStaff.name}</span>
                                    <span className="block text-slate-400">Staff</span>
                                  </>
                                ) : it.physicalStock !== null ? (
                                  'Owner'
                                ) : (
                                  '—'
                                )}
                              </td>
                              <td className="td">
                                {approved ? (
                                  <>
                                    <span className="badge border-emerald-200 bg-emerald-50 text-emerald-700">Approved</span>
                                    <p className="mt-0.5 text-[10px] text-slate-500">
                                      {it.approvedByStaff?.name ? `by ${it.approvedByStaff.name}` : 'by Owner'}
                                      {it.approvedAt ? ` · ${formatDate(it.approvedAt)}` : ''}
                                    </p>
                                  </>
                                ) : (
                                  <span className="badge border-amber-200 bg-amber-50 text-amber-800">Pending</span>
                                )}
                              </td>
                              <td className="td">
                                <div className="flex flex-wrap items-center justify-end gap-1.5">
                                  {!isClosed ? (
                                    <>
                                      <button
                                        type="button"
                                        className="btn-secondary btn-sm h-8"
                                        onClick={() => void saveAndReload(it)}
                                        disabled={busy}
                                        data-stock-save={it.id}
                                      >
                                        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null} Save
                                      </button>
                                      <button
                                        type="button"
                                        className="btn-primary btn-sm h-8"
                                        onClick={() => void approveItem(it)}
                                        disabled={busy || draft.physicalStock.trim() === ''}
                                        data-stock-approve={it.id}
                                        title={
                                          approved
                                            ? 'Approve again with the current values'
                                            : 'Approve and apply Stock + selected fields to Product Master'
                                        }
                                      >
                                        <CheckCircle2 className="h-3.5 w-3.5" /> {approved ? 'Re-approve' : 'Approve'}
                                      </button>
                                    </>
                                  ) : (
                                    <span className="text-[11px] text-slate-400">Reopen to edit</span>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {detail.totalPages > 1 ? (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-500">
                      Showing page {detail.page} of {detail.totalPages} ({detail.total} items)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        className="btn-secondary btn-sm h-8"
                        disabled={dPage <= 1}
                        onClick={() => setDPage((p) => Math.max(1, p - 1))}
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        className="btn-secondary btn-sm h-8"
                        disabled={dPage >= detail.totalPages}
                        onClick={() => setDPage((p) => p + 1)}
                      >
                        Next
                      </button>
                    </div>
                  </div>
                ) : null}
              </>
            ) : null}
          </>
        )}
      </div>

      {/* Computer stock import */}
      {activeId ? (
        <StockImportModal
          open={importOpen}
          sessionId={activeId}
          onClose={() => setImportOpen(false)}
          onImported={(message) => {
            setNotice(message);
            setImportOpen(false);
            void loadDetail(activeId, { keepDrafts: false });
            void loadSessions();
          }}
        />
      ) : null}

      {/* Bulk approve confirm */}
      <Modal
        open={!!bulkApproveOpen}
        onClose={() => {
          if (!bulkBusy) setBulkApproveOpen(null);
        }}
        title={bulkApproveOpen === 'selected' ? 'Approve Selected Items' : 'Approve Counted Items'}
        subtitle="Approval writes the physical stock to Product Master and applies the ticked fields. Items without a physical count are skipped."
        icon={<CheckCircle2 className="h-4 w-4" />}
        size="lg"
        testId="stock-approve-modal"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button type="button" className="btn-secondary h-10" onClick={() => setBulkApproveOpen(null)} disabled={bulkBusy}>
              Cancel
            </button>
            <button type="button" className="btn-primary h-10" onClick={() => void runBulkApprove()} disabled={bulkBusy} data-stock-approve-confirm>
              {bulkBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Approve {bulkApproveOpen === 'selected' ? `${selectedIds.size} item(s)` : 'all counted items'}
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          {bulkError ? (
            <div className="alert-error" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{bulkError}</span>
            </div>
          ) : null}
          <p className="text-sm text-slate-600">
            Stock quantity is always updated. Select the extra fields to write to Product Master along with the stock:
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {FIELD_OPTIONS.map((f) => (
              <label key={f.key} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={approveFields.includes(f.key)}
                  onChange={(e) =>
                    setApproveFields((prev) => (e.target.checked ? [...prev, f.key] : prev.filter((x) => x !== f.key)))
                  }
                />
                {f.label}
              </label>
            ))}
          </div>
          <p className="text-xs text-slate-500">
            Stock count: {session?.title || 'Stock Count'} · {formatDate(session?.countDate)}
          </p>
        </div>
      </Modal>

      {/* Comparison modal */}
      <Modal
        open={comparisonOpen}
        onClose={() => setComparisonOpen(false)}
        title="Stock Comparison Report"
        subtitle={
          comparison
            ? `${comparison.session.title || 'Stock Count'} · ${formatDate(comparison.session.countDate)}`
            : 'Computer stock vs physical stock'
        }
        icon={<Eye className="h-4 w-4" />}
        size="2xl"
        testId="stock-comparison-modal"
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button type="button" className="btn-secondary h-10" onClick={() => setComparisonOpen(false)}>
              Close
            </button>
            <button type="button" className="btn-primary h-10" onClick={printComparison} disabled={!comparison} data-stock-print-comparison>
              <Printer className="h-4 w-4" /> Print Report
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
                  ['Matched', comparison.summary.matched],
                  ['Excess', comparison.summary.excess],
                  ['Shortage', comparison.summary.shortage],
                  ['Net Difference', comparison.summary.netDifference],
                  ['Approved', comparison.summary.approved],
                  ['Pending', comparison.summary.pending],
                  ['Total Value Impact', formatINR(comparison.summary.totalValueImpact ?? 0)],
                  ['Approved Value Impact', formatINR(comparison.summary.approvedValueImpact ?? 0)],
                ].map(([label, value], i) => (
                  <div key={String(label)} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
                    <p className={`mt-0.5 text-sm font-extrabold ${i === 8 && (comparison.summary.totalValueImpact ?? 0) < 0 ? 'text-red-700' : 'text-slate-900'}`}>
                      {value}
                    </p>
                  </div>
                ))}
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} />
                Show only items with a difference ({visibleComparisonItems.length} of {comparison.items.length})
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
                      <th className="th">Approval &amp; Staff</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {visibleComparisonItems.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="td py-6 text-center text-slate-500">
                          {onlyDiff ? 'No differences found. All counted items match the computer stock.' : 'No items in this stock count.'}
                        </td>
                      </tr>
                    ) : (
                      visibleComparisonItems.map((it) => (
                        <tr key={it.id} className="align-top">
                          <td className="td">
                            <p className="font-semibold text-slate-900">{it.name}</p>
                            <p className="text-[11px] text-slate-500">
                              {[it.itemCode, it.barcode, it.company, it.rackNo].filter(Boolean).join(' · ')}
                            </p>
                          </td>
                          <td className="td">
                            {it.batchNo || '—'}
                            {it.expiryDate ? ` / ${formatDate(it.expiryDate)}` : ''}
                          </td>
                          <td className="td text-right">{it.computerStock}</td>
                          <td className="td text-right">{it.physicalStock ?? '—'}</td>
                          <td className="td text-right font-bold">
                            {it.difference === null ? '—' : it.difference > 0 ? `+${it.difference}` : it.difference}
                          </td>
                          <td className="td text-right">
                            {it.valueImpact !== null && it.valueImpact !== undefined ? formatINR(it.valueImpact) : '—'}
                          </td>
                          <td className="td">
                            {it.approvalStatus === 'APPROVED' ? (
                              <span className="badge border-emerald-200 bg-emerald-50 text-emerald-700">Approved</span>
                            ) : (
                              <span className="badge border-amber-200 bg-amber-50 text-amber-800">Pending</span>
                            )}
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              Updated: {it.updatedByStaff?.name || (it.physicalStock !== null ? 'Owner' : '—')}
                              {it.approvedByStaff?.name ? ` · Approved: ${it.approvedByStaff.name}` : ''}
                            </p>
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

      {/* Camera scan modal */}
      {cameraOpen ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/80 p-3" role="dialog" aria-modal="true" aria-label="Scan barcode with camera">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <p className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
                <Camera className="h-4 w-4 text-indigo-600" /> Scan Item Barcode
              </p>
              <button type="button" onClick={stopCameraAndClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close camera">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-3 p-4">
              <div className="relative overflow-hidden rounded-xl bg-slate-900">
                <video ref={videoRef} className="h-64 w-full object-cover" muted playsInline />
                <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-amber-400/90 shadow" />
              </div>
              {cameraError ? (
                <p className="text-xs text-red-700" role="alert">
                  {cameraError}
                </p>
              ) : (
                <p className="text-xs text-slate-500">
                  Hold the item barcode steady inside the frame. The first barcode detected is matched to this stock count
                  and the item row opens for physical stock entry.
                </p>
              )}
              <div className="flex justify-end">
                <button type="button" onClick={stopCameraAndClose} className="btn-secondary h-9">
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );

  async function openComparisonFor(id: string) {
    setComparisonOpen(true);
    setComparison(null);
    setComparisonError('');
    setComparisonLoading(true);
    try {
      const res = await api.get<{ session: StockSession; summary: StockSummary; items: StockItemRow[]; total: number }>(
        `/api/stock-counts/${id}/comparison`
      );
      setComparison(res);
    } catch (e: any) {
      setComparisonError(e?.message || 'Could not load the comparison report.');
    } finally {
      setComparisonLoading(false);
    }
  }
}

function esc(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
