'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarX2,
  CheckCircle2,
  ClipboardList,
  Crosshair,
  FileSpreadsheet,
  IndianRupee,
  Loader2,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Star,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import Pagination from '@/components/ui/Pagination';
import Modal from '@/components/ui/Modal';
import OutletFormModal from '@/components/deals/OutletFormModal';
import OutletImportModal from '@/components/deals/OutletImportModal';
import OutletPanel, { type PanelTab } from '@/components/deals/OutletPanel';
import {
  formatINR,
  geoErrorMessage,
  type OutletImportResult,
  type OutletListResponse,
  type OutletRow,
} from '@/lib/deals';

const PAGE_SIZE = 20;
const RADIUS_OPTIONS = [1, 2, 5, 10, 25, 50, 100];

function hasCoordinates(o: OutletRow): boolean {
  return typeof o.latitude === 'number' && typeof o.longitude === 'number';
}

export default function OutletMasterPage() {
  const [data, setData] = useState<OutletListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Filters
  const [page, setPage] = useState(1);
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [area, setArea] = useState('');
  const [route, setRoute] = useState('');
  const [city, setCity] = useState('');
  const [salesmanId, setSalesmanId] = useState('');
  const [active, setActive] = useState('');

  // Location filter
  const [geo, setGeo] = useState<{ lat: number; lng: number } | null>(null);
  const [radiusKm, setRadiusKm] = useState(10);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState('');
  const [showManualGeo, setShowManualGeo] = useState(false);
  const [manualLat, setManualLat] = useState('');
  const [manualLng, setManualLng] = useState('');

  const [reloadTick, setReloadTick] = useState(0);

  // Modals / panel
  const [formState, setFormState] = useState<{ mode: 'create' | 'edit'; outlet?: OutletRow } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [panel, setPanel] = useState<{ id: string; tab: PanelTab } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OutletRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const requestSeq = useRef(0);
  const hasDataRef = useRef(false);
  hasDataRef.current = data !== null;

  const geoLat = geo ? geo.lat : null;
  const geoLng = geo ? geo.lng : null;

  const load = useCallback(async () => {
    const seq = ++requestSeq.current;
    if (hasDataRef.current) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', String(PAGE_SIZE));
      if (q.trim()) params.set('q', q.trim());
      if (area) params.set('area', area);
      if (route) params.set('route', route);
      if (city) params.set('city', city);
      if (salesmanId) params.set('salesmanId', salesmanId);
      if (active) params.set('active', active);
      if (geoLat !== null && geoLng !== null) {
        params.set('lat', String(geoLat));
        params.set('lng', String(geoLng));
        params.set('radiusKm', String(radiusKm));
      }
      const res = await api.get<OutletListResponse>(`/api/outlets?${params.toString()}`);
      if (seq !== requestSeq.current) return;
      if ((res.outlets || []).length === 0 && res.total > 0 && page > 1) {
        setPage(Math.max(1, res.totalPages || 1));
        return;
      }
      setData(res);
    } catch (err: any) {
      if (seq !== requestSeq.current) return;
      setError(err?.message || 'Could not load outlets. Please try again.');
    } finally {
      if (seq === requestSeq.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [page, q, area, route, city, salesmanId, active, geoLat, geoLng, radiusKm]);

  useEffect(() => {
    void load();
  }, [load, reloadTick]);

  const reload = useCallback(() => setReloadTick((n) => n + 1), []);
  const closePanel = useCallback(() => setPanel(null), []);

  const meta = data?.meta;
  const outlets = useMemo(() => data?.outlets || [], [data]);
  const selectedOutlet = panel ? outlets.find((o) => o.id === panel.id) || null : null;

  const hasFilters =
    !!q.trim() || !!area || !!route || !!city || !!salesmanId || !!active || !!geo;

  const clearFilters = () => {
    setQInput('');
    setQ('');
    setArea('');
    setRoute('');
    setCity('');
    setSalesmanId('');
    setActive('');
    setGeo(null);
    setGeoError('');
    setShowManualGeo(false);
    setPage(1);
  };

  const useMyLocation = () => {
    setGeoError('');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('Location is not supported in this browser. Enter latitude and longitude manually instead.');
      setShowManualGeo(true);
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setManualLat(String(lat));
        setManualLng(String(lng));
        setGeo({ lat, lng });
        setPage(1);
        setLocating(false);
      },
      (err) => {
        setGeoError(geoErrorMessage(err));
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 }
    );
  };

  const applyManualGeo = (e: React.FormEvent) => {
    e.preventDefault();
    setGeoError('');
    const lat = Number(manualLat.trim());
    const lng = Number(manualLng.trim());
    if (manualLat.trim() === '' || manualLng.trim() === '' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      setGeoError('Enter a valid latitude and longitude to filter outlets near a location.');
      return;
    }
    if (lat < -90 || lat > 90) {
      setGeoError('Latitude must be a number between -90 and 90.');
      return;
    }
    if (lng < -180 || lng > 180) {
      setGeoError('Longitude must be a number between -180 and 180.');
      return;
    }
    setGeo({ lat, lng });
    setPage(1);
  };

  const handleImported = (result: OutletImportResult) => {
    setNotice(
      result.created > 0
        ? `Imported ${result.created} of ${result.totalRows} outlet${result.totalRows === 1 ? '' : 's'} from ${result.fileName}.`
        : `No outlets were imported from ${result.fileName}. Review the errors shown in the import window.`
    );
    // Show the newly imported outlets right away.
    setQInput('');
    setQ('');
    setArea('');
    setRoute('');
    setCity('');
    setSalesmanId('');
    setActive('');
    setGeo(null);
    setGeoError('');
    setPage(1);
    reload();
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      const res = await api.delete<{ message: string }>(`/api/outlets/${deleteTarget.id}`);
      const wasLastOnPage = outlets.length === 1;
      setNotice(res.message || 'Outlet deleted.');
      if (panel?.id === deleteTarget.id) setPanel(null);
      setDeleteTarget(null);
      if (wasLastOnPage && page > 1) setPage(page - 1);
      reload();
    } catch (err: any) {
      setDeleteError(err?.message || 'Could not delete this outlet. Please try again.');
    } finally {
      setDeleting(false);
    }
  };

  const handleSaved = (outlet: OutletRow, message: string, mode: 'create' | 'edit') => {
    setFormState(null);
    setNotice(message || (mode === 'create' ? 'Outlet added.' : 'Outlet updated.'));
    if (mode === 'create') {
      // Clear filters so the new outlet is visible.
      setQInput('');
      setQ('');
      setArea('');
      setRoute('');
      setCity('');
      setSalesmanId('');
      setActive('');
      setGeo(null);
      setGeoError('');
      setPage(1);
    }
    reload();
  };

  const openPanel = (outletId: string, tab: PanelTab = 'ORDER') => setPanel({ id: outletId, tab });

  const areas = meta?.areas || [];
  const routes = meta?.routes || [];
  const cities = meta?.cities || [];
  const staff = meta?.staff || [];

  return (
    <div className="app-page">
      <div className="container-app">
        {/* Header */}
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="eyebrow">Master · Outlet</span>
            <h1 className="page-title mt-1">Outlet Master</h1>
            <p className="page-subtitle max-w-3xl">
              All your retail outlets in one place. Import from Excel with field mapping, add manually, filter by
              area, route, salesman or your current location, and click an outlet name to update its orders,
              complaints, expiry, highlight points and outstanding.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => reload()}
              disabled={loading || refreshing}
              className="btn-secondary h-10"
              aria-label="Refresh outlets"
            >
              <RefreshCw className={`h-4 w-4 ${loading || refreshing ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="btn-secondary h-10"
              data-outlet-import-open
            >
              <FileSpreadsheet className="h-4 w-4" /> Import Excel
            </button>
            <button
              type="button"
              onClick={() => setFormState({ mode: 'create' })}
              className="btn-primary h-10"
              data-outlet-add
            >
              <Plus className="h-4 w-4" /> Add Outlet
            </button>
          </div>
        </div>

        {/* Notices */}
        {notice ? (
          <div className="alert-success mb-4" role="status" data-outlet-notice>
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1">{notice}</span>
            <button
              type="button"
              onClick={() => setNotice('')}
              className="text-xs font-semibold underline"
              aria-label="Dismiss message"
            >
              Dismiss
            </button>
          </div>
        ) : null}
        {error ? (
          <div className="alert-error mb-4" role="alert" data-outlet-error>
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1">{error}</span>
            <button
              type="button"
              onClick={() => {
                setError('');
                reload();
              }}
              className="text-xs font-semibold underline"
            >
              Retry
            </button>
          </div>
        ) : null}

        {/* Summary strip */}
        <div className="mb-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <div className="card px-3.5 py-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Total Outlets</p>
            <p className="mt-0.5 text-2xl font-extrabold text-slate-900" data-outlet-total>
              {data ? meta?.totalOutlets ?? 0 : '—'}
            </p>
          </div>
          <div className="card px-3.5 py-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">With Geo Location</p>
            <p className="mt-0.5 text-2xl font-extrabold text-slate-900" data-outlet-with-location>
              {data ? meta?.withLocation ?? 0 : '—'}
            </p>
          </div>
          <div className="card px-3.5 py-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
              {geo ? `Within ${radiusKm} km` : 'Matching Filters'}
            </p>
            <p className="mt-0.5 text-2xl font-extrabold text-brand-700" data-outlet-showing>
              {data ? data.total : '—'}
            </p>
          </div>
          <div className="card flex items-center gap-2.5 px-3.5 py-3">
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                geo
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-600'
                  : 'border-slate-200 bg-slate-50 text-slate-400'
              }`}
            >
              <MapPin className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Location Filter</p>
              <p className="truncate text-xs font-semibold text-slate-800" data-outlet-geo-state>
                {geo ? `${geo.lat.toFixed(4)}, ${geo.lng.toFixed(4)} · ${radiusKm} km` : 'Off'}
              </p>
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="card mb-4 p-3.5" data-outlet-filters>
          <form
            className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12"
            onSubmit={(e) => {
              e.preventDefault();
              setQ(qInput.trim());
              setPage(1);
            }}
          >
            <div className="flex gap-2 lg:col-span-4">
              <div className="relative min-w-0 flex-1">
                <label className="sr-only" htmlFor="outlet-search">
                  Search outlets
                </label>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="outlet-search"
                  className="input !py-2 !pl-9"
                  placeholder="Search name, code, phone, area, route..."
                  value={qInput}
                  onChange={(e) => setQInput(e.target.value)}
                  maxLength={120}
                />
              </div>
              <button type="submit" className="btn-secondary h-10 shrink-0 px-3 text-xs" data-outlet-search-submit>
                <Search className="h-3.5 w-3.5" /> Search
              </button>
            </div>
            <div className="lg:col-span-2">
              <label className="sr-only" htmlFor="outlet-filter-area">
                Filter by area
              </label>
              <select
                id="outlet-filter-area"
                className="input !py-2"
                value={area}
                onChange={(e) => {
                  setArea(e.target.value);
                  setPage(1);
                }}
                data-outlet-filter-area
              >
                <option value="">All areas</option>
                {areas.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
            <div className="lg:col-span-2">
              <label className="sr-only" htmlFor="outlet-filter-route">
                Filter by route
              </label>
              <select
                id="outlet-filter-route"
                className="input !py-2"
                value={route}
                onChange={(e) => {
                  setRoute(e.target.value);
                  setPage(1);
                }}
                data-outlet-filter-route
              >
                <option value="">All routes</option>
                {routes.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div className="lg:col-span-2">
              <label className="sr-only" htmlFor="outlet-filter-salesman">
                Filter by salesman
              </label>
              <select
                id="outlet-filter-salesman"
                className="input !py-2"
                value={salesmanId}
                onChange={(e) => {
                  setSalesmanId(e.target.value);
                  setPage(1);
                }}
                data-outlet-filter-salesman
              >
                <option value="">All salesmen</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.isActive ? '' : ' (inactive)'}
                  </option>
                ))}
              </select>
            </div>
            <div className="lg:col-span-2">
              <label className="sr-only" htmlFor="outlet-filter-city">
                Filter by city
              </label>
              <select
                id="outlet-filter-city"
                className="input !py-2"
                value={city}
                onChange={(e) => {
                  setCity(e.target.value);
                  setPage(1);
                }}
                data-outlet-filter-city
              >
                <option value="">All cities</option>
                {cities.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </form>

          {/* Second row: status + location + clear */}
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <select
              className="input !w-auto !py-2 text-xs"
              value={active}
              onChange={(e) => {
                setActive(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by outlet status"
              data-outlet-filter-status
            >
              <option value="">All statuses</option>
              <option value="active">Active only</option>
              <option value="inactive">Inactive only</option>
            </select>

            <span className="mx-1 hidden h-6 w-px bg-slate-200 sm:block" aria-hidden="true" />

            <button
              type="button"
              onClick={useMyLocation}
              disabled={locating}
              className={geo ? 'btn-dark btn-sm h-10 px-3.5 text-xs' : 'btn-secondary h-10 px-3.5 text-xs'}
              data-outlet-use-my-location
            >
              {locating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Crosshair className="h-3.5 w-3.5" />
              )}
              {locating ? 'Finding your location...' : geo ? 'Refresh My Location' : 'Use My Current Location'}
            </button>

            {geo ? (
              <>
                <label className="sr-only" htmlFor="outlet-geo-radius">
                  Distance radius
                </label>
                <select
                  id="outlet-geo-radius"
                  className="input !w-auto !py-2 text-xs"
                  value={radiusKm}
                  onChange={(e) => {
                    setRadiusKm(Number(e.target.value) || 10);
                    setPage(1);
                  }}
                  data-outlet-geo-radius
                >
                  {RADIUS_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      Within {r} km
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setGeo(null);
                    setGeoError('');
                    setPage(1);
                  }}
                  className="btn-ghost h-10 px-2.5 text-xs"
                  data-outlet-clear-geo
                >
                  <X className="h-3.5 w-3.5" /> Clear Location
                </button>
              </>
            ) : null}

            <button
              type="button"
              onClick={() => setShowManualGeo((v) => !v)}
              className="btn-ghost h-10 px-2.5 text-xs text-slate-600"
              aria-expanded={showManualGeo}
              data-outlet-manual-geo-toggle
            >
              <MapPin className="h-3.5 w-3.5" /> {showManualGeo ? 'Hide Coordinates' : 'Enter Coordinates'}
            </button>

            {hasFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className="btn-ghost ml-auto h-10 px-2.5 text-xs text-slate-600"
                data-outlet-clear-filters
              >
                <X className="h-3.5 w-3.5" /> Clear All Filters
              </button>
            ) : null}
          </div>

          {showManualGeo ? (
            <form
              onSubmit={applyManualGeo}
              className="mt-2.5 flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3"
              data-outlet-manual-geo-form
            >
              <div className="w-36">
                <label className="mb-1 block text-[11px] font-semibold text-slate-600" htmlFor="outlet-geo-lat">
                  Latitude
                </label>
                <input
                  id="outlet-geo-lat"
                  className="input !py-2 text-xs"
                  inputMode="decimal"
                  placeholder="e.g. 22.7533"
                  value={manualLat}
                  onChange={(e) => setManualLat(e.target.value)}
                />
              </div>
              <div className="w-36">
                <label className="mb-1 block text-[11px] font-semibold text-slate-600" htmlFor="outlet-geo-lng">
                  Longitude
                </label>
                <input
                  id="outlet-geo-lng"
                  className="input !py-2 text-xs"
                  inputMode="decimal"
                  placeholder="e.g. 75.8937"
                  value={manualLng}
                  onChange={(e) => setManualLng(e.target.value)}
                />
              </div>
              <div className="w-36">
                <label className="mb-1 block text-[11px] font-semibold text-slate-600" htmlFor="outlet-geo-radius-manual">
                  Radius
                </label>
                <select
                  id="outlet-geo-radius-manual"
                  className="input !py-2 text-xs"
                  value={radiusKm}
                  onChange={(e) => setRadiusKm(Number(e.target.value) || 10)}
                >
                  {RADIUS_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      Within {r} km
                    </option>
                  ))}
                </select>
              </div>
              <button type="submit" className="btn-primary h-9 px-3.5 text-xs" data-outlet-manual-geo-apply>
                <MapPin className="h-3.5 w-3.5" /> Apply Location Filter
              </button>
              <p className="w-full text-[11px] text-slate-500">
                Outlets with saved latitude and longitude within the radius are shown, nearest first.
              </p>
            </form>
          ) : null}

          {geoError ? (
            <div className="alert-warning mt-2.5" role="alert" data-outlet-geo-error>
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="flex-1 text-xs">{geoError}</span>
              <button type="button" onClick={() => setGeoError('')} className="text-xs font-semibold underline">
                Dismiss
              </button>
            </div>
          ) : null}
        </div>

        {/* List */}
        {loading && !data ? (
          <div className="card flex items-center justify-center gap-2 p-10 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading outlets...
          </div>
        ) : outlets.length === 0 ? (
          <div className="card p-10 text-center" data-outlet-empty>
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-brand-100 bg-brand-50 text-brand-600">
              <Store className="h-5 w-5" />
            </div>
            <h3 className="text-base font-bold text-slate-900">
              {hasFilters ? 'No outlets match these filters' : 'No outlets yet'}
            </h3>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
              {hasFilters
                ? geo
                  ? `No outlets with a saved location were found within ${radiusKm} km. Try a larger radius, refresh your location, or clear the filters.`
                  : 'Try changing the area, route, salesman or search text, or clear the filters.'
                : 'Import your outlet list from Excel with field mapping, or add your first outlet manually.'}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {hasFilters ? (
                <button type="button" onClick={clearFilters} className="btn-secondary h-10" data-outlet-empty-clear>
                  <X className="h-4 w-4" /> Clear Filters
                </button>
              ) : null}
              <button type="button" onClick={() => setImportOpen(true)} className="btn-secondary h-10">
                <FileSpreadsheet className="h-4 w-4" /> Import Excel
              </button>
              <button type="button" onClick={() => setFormState({ mode: 'create' })} className="btn-primary h-10">
                <Plus className="h-4 w-4" /> Add Outlet
              </button>
            </div>
          </div>
        ) : (
          <div className={`table-shell transition ${refreshing ? 'opacity-70' : ''}`} data-outlet-table>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="th">Outlet</th>
                    <th className="th">Area / Route / City</th>
                    <th className="th">Salesman</th>
                    <th className="th">Contact</th>
                    <th className="th">Location</th>
                    <th className="th">Deals</th>
                    <th className="th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {outlets.map((o) => {
                    const s = o.summary;
                    const isInactive = o.isActive === false;
                    return (
                      <tr
                        key={o.id}
                        className={`align-top hover:bg-slate-50/70 ${isInactive ? 'bg-slate-50/50' : ''}`}
                        data-outlet-row={o.id}
                      >
                        <td className="td max-w-[240px]">
                          <button
                            type="button"
                            onClick={() => openPanel(o.id, 'ORDER')}
                            className="text-left font-semibold text-brand-700 underline-offset-2 hover:underline"
                            title="Open Order, Complaint, Expiry, Highlight Point and Outstanding options"
                            data-outlet-open={o.id}
                          >
                            {o.name}
                          </button>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                              {o.outletCode}
                            </span>
                            {o.source === 'IMPORT' ? (
                              <span className="badge border-sky-200 bg-sky-50 text-sky-700">Imported</span>
                            ) : null}
                            {isInactive ? (
                              <span className="badge border-slate-200 bg-slate-100 text-slate-500">Inactive</span>
                            ) : null}
                            {o.category ? (
                              <span className="text-[10px] font-medium text-slate-500">{o.category}</span>
                            ) : null}
                          </div>
                        </td>
                        <td className="td">
                          <p className="text-xs font-semibold text-slate-800">{o.area || <span className="font-normal text-slate-400">No area</span>}</p>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {[o.route, o.city].filter(Boolean).join(' · ') || 'No route / city'}
                          </p>
                        </td>
                        <td className="td">
                          {o.salesman ? (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700">
                              {o.salesman.name}
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">Unassigned</span>
                          )}
                        </td>
                        <td className="td">
                          {o.contactPerson ? (
                            <p className="text-xs font-medium text-slate-700">{o.contactPerson}</p>
                          ) : null}
                          {o.phone ? (
                            <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-slate-600">
                              <Phone className="h-3 w-3 text-slate-400" /> {o.phone}
                            </p>
                          ) : !o.contactPerson ? (
                            <span className="text-xs text-slate-400">—</span>
                          ) : null}
                        </td>
                        <td className="td">
                          {typeof o.distanceKm === 'number' ? (
                            <span className="badge border-emerald-200 bg-emerald-50 text-emerald-700" data-outlet-distance={o.id}>
                              {o.distanceKm} km away
                            </span>
                          ) : null}
                          {hasCoordinates(o) ? (
                            <p className="mt-1 inline-flex items-start gap-1 font-mono text-[10px] text-slate-500">
                              <MapPin className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />
                              {Number(o.latitude).toFixed(4)}, {Number(o.longitude).toFixed(4)}
                            </p>
                          ) : !geo ? (
                            <span className="text-xs text-slate-400">No location</span>
                          ) : null}
                        </td>
                        <td className="td min-w-[230px]">
                          <div className="flex flex-wrap gap-1">
                            <button
                              type="button"
                              onClick={() => openPanel(o.id, 'ORDER')}
                              className="badge border-slate-200 bg-slate-50 text-slate-700 hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800"
                              title="Open orders"
                            >
                              <ShoppingBag className="h-3 w-3" /> Orders {s?.orders ?? 0}
                            </button>
                            {(s?.openComplaints ?? 0) > 0 ? (
                              <button
                                type="button"
                                onClick={() => openPanel(o.id, 'COMPLAINT')}
                                className="badge border-red-200 bg-red-50 text-red-700 hover:border-red-300"
                                title="Open complaints"
                              >
                                <AlertCircle className="h-3 w-3" /> Complaints {s?.openComplaints}
                              </button>
                            ) : null}
                            {(s?.openTasks ?? 0) > 0 ? (
                              <span
                                className="badge border-sky-200 bg-sky-50 text-sky-700"
                                title="Open tasks"
                              >
                                <ClipboardList className="h-3 w-3" /> Tasks {s?.openTasks}
                              </span>
                            ) : null}
                            {(s?.openExpiry ?? 0) > 0 ? (
                              <button
                                type="button"
                                onClick={() => openPanel(o.id, 'EXPIRY')}
                                className="badge border-amber-200 bg-amber-50 text-amber-800 hover:border-amber-300"
                                title="Open expiry entries"
                              >
                                <CalendarX2 className="h-3 w-3" /> Expiry {s?.openExpiry}
                              </button>
                            ) : null}
                            {(s?.outstandingAmount ?? 0) > 0 ? (
                              <button
                                type="button"
                                onClick={() => openPanel(o.id, 'OUTSTANDING')}
                                className="badge border-amber-200 bg-amber-50 text-amber-900 hover:border-amber-300"
                                title="Open outstanding"
                              >
                                <IndianRupee className="h-3 w-3" /> Due {formatINR(s?.outstandingAmount)}
                              </button>
                            ) : null}
                          </div>
                          {s && s.highlightPoints > 0 ? (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1">
                              {s.highlights.slice(0, 2).map((h) => (
                                <button
                                  key={h.id}
                                  type="button"
                                  onClick={() => openPanel(o.id, 'HIGHLIGHT')}
                                  className="inline-flex max-w-[190px] items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-900 hover:border-amber-300"
                                  title={h.text}
                                >
                                  <Star className="h-2.5 w-2.5 shrink-0 fill-amber-400 text-amber-500" />
                                  <span className="truncate">{h.text}</span>
                                </button>
                              ))}
                              {s.highlightPoints > 2 ? (
                                <button
                                  type="button"
                                  onClick={() => openPanel(o.id, 'HIGHLIGHT')}
                                  className="text-[10px] font-semibold text-amber-700 hover:underline"
                                >
                                  +{s.highlightPoints - 2} more
                                </button>
                              ) : null}
                            </div>
                          ) : null}
                        </td>
                        <td className="td">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setFormState({ mode: 'edit', outlet: o })}
                              className="btn-secondary btn-sm h-8"
                              aria-label={`Edit ${o.name}`}
                              data-outlet-edit={o.id}
                            >
                              <Pencil className="h-3.5 w-3.5" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteError('');
                                setDeleteTarget(o);
                              }}
                              className="btn-ghost btn-sm h-8 px-2.5 text-slate-500 hover:text-red-700"
                              aria-label={`Delete ${o.name}`}
                              data-outlet-delete={o.id}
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
            <div className="border-t border-slate-200 px-4 py-3">
              <Pagination
                page={data?.page || 1}
                totalPages={data?.totalPages || 1}
                total={data?.total || 0}
                limit={data?.limit || PAGE_SIZE}
                itemLabel="outlets"
                onPageChange={(next) => setPage(next)}
                disabled={refreshing}
              />
            </div>
          </div>
        )}

        {/* Manual add / edit */}
        {formState ? (
          <OutletFormModal
            open={!!formState}
            mode={formState.mode}
            outlet={formState.outlet}
            staff={staff}
            onClose={() => setFormState(null)}
            onSaved={handleSaved}
          />
        ) : null}

        {/* Excel import */}
        <OutletImportModal
          open={importOpen}
          onClose={() => setImportOpen(false)}
          onImported={handleImported}
        />

        {/* Outlet deals panel */}
        {panel && selectedOutlet ? (
          <OutletPanel
            outlet={selectedOutlet}
            initialTab={panel.tab}
            onClose={closePanel}
            onChanged={reload}
          />
        ) : null}

        {/* Delete confirm */}
        <Modal
          open={!!deleteTarget}
          onClose={() => {
            if (deleting) return;
            setDeleteTarget(null);
            setDeleteError('');
          }}
          title="Delete Outlet?"
          subtitle={deleteTarget ? `${deleteTarget.name} (${deleteTarget.outletCode})` : undefined}
          icon={<Trash2 className="h-4 w-4" />}
          size="sm"
          testId="outlet-delete-modal"
          footer={
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                className="btn-secondary h-10"
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteError('');
                }}
                disabled={deleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-danger h-10"
                onClick={() => void confirmDelete()}
                disabled={deleting}
                data-outlet-delete-confirm
              >
                {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                {deleting ? 'Deleting...' : 'Delete Outlet'}
              </button>
            </div>
          }
        >
          {deleteError ? (
            <div className="alert-error mb-3" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{deleteError}</span>
            </div>
          ) : null}
          <p className="text-sm leading-relaxed text-slate-600">
            This removes the outlet and its linked deals (orders, complaints, tasks, expiry, highlight points and
            outstanding). Orders already placed for this outlet stay in Orders. This action cannot be undone.
          </p>
        </Modal>
      </div>
    </div>
  );
}
