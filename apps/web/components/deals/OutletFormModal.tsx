'use client';

import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Crosshair,
  Loader2,
  MapPin,
  Store,
} from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { api } from '@/lib/api';
import { geoErrorMessage, type OutletRow } from '@/lib/deals';

interface StaffOption {
  id: string;
  name: string;
  isActive: boolean;
}

interface OutletFormState {
  name: string;
  outletCode: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  area: string;
  route: string;
  city: string;
  state: string;
  pincode: string;
  category: string;
  gstin: string;
  latitude: string;
  longitude: string;
  creditLimit: string;
  notes: string;
  salesmanId: string;
  isActive: boolean;
}

const EMPTY_FORM: OutletFormState = {
  name: '',
  outletCode: '',
  contactPerson: '',
  phone: '',
  email: '',
  address: '',
  area: '',
  route: '',
  city: '',
  state: '',
  pincode: '',
  category: '',
  gstin: '',
  latitude: '',
  longitude: '',
  creditLimit: '',
  notes: '',
  salesmanId: '',
  isActive: true,
};

function formFromOutlet(outlet: OutletRow): OutletFormState {
  return {
    name: outlet.name || '',
    outletCode: outlet.outletCode || '',
    contactPerson: outlet.contactPerson || '',
    phone: outlet.phone || '',
    email: outlet.email || '',
    address: outlet.address || '',
    area: outlet.area || '',
    route: outlet.route || '',
    city: outlet.city || '',
    state: outlet.state || '',
    pincode: outlet.pincode || '',
    category: outlet.category || '',
    gstin: outlet.gstin || '',
    latitude: typeof outlet.latitude === 'number' ? String(outlet.latitude) : '',
    longitude: typeof outlet.longitude === 'number' ? String(outlet.longitude) : '',
    creditLimit:
      outlet.creditLimit !== null && outlet.creditLimit !== undefined ? String(outlet.creditLimit) : '',
    notes: outlet.notes || '',
    salesmanId: outlet.salesmanId || '',
    isActive: outlet.isActive !== false,
  };
}

/**
 * Manual Outlet feed: add a new outlet or edit an existing one.
 * Includes "Use current location" (browser geolocation) to fill latitude/longitude.
 */
export default function OutletFormModal({
  open,
  mode,
  outlet,
  staff,
  onClose,
  onSaved,
}: {
  open: boolean;
  mode: 'create' | 'edit';
  outlet?: OutletRow | null;
  staff: StaffOption[];
  onClose: () => void;
  onSaved: (outlet: OutletRow, message: string, mode: 'create' | 'edit') => void;
}) {
  const [form, setForm] = useState<OutletFormState>({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const [locationNote, setLocationNote] = useState('');

  const isEdit = mode === 'edit' && !!outlet;

  useEffect(() => {
    if (!open) return;
    setError('');
    setLocationNote('');
    setSaving(false);
    setLocating(false);
    if (mode === 'edit' && outlet) setForm(formFromOutlet(outlet));
    else setForm({ ...EMPTY_FORM });
  }, [open, mode, outlet]);

  const set = (patch: Partial<OutletFormState>) => setForm((prev) => ({ ...prev, ...patch }));

  const useCurrentLocation = () => {
    setError('');
    setLocationNote('');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('Location is not supported in this browser. Please enter latitude and longitude manually.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        set({ latitude: String(lat), longitude: String(lng) });
        setLocationNote(
          `Current location captured (accuracy about ${Math.round(Number(pos.coords.accuracy) || 0)} m).`
        );
        setLocating(false);
      },
      (err) => {
        setError(geoErrorMessage(err));
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 }
    );
  };

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError('');
    if (!form.name.trim()) {
      setError('Outlet name is required.');
      return;
    }
    const latText = form.latitude.trim();
    const lngText = form.longitude.trim();
    if ((latText && !lngText) || (!latText && lngText)) {
      setError('Enter both latitude and longitude, or leave both blank.');
      return;
    }
    if (latText) {
      const lat = Number(latText);
      const lng = Number(lngText);
      if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
        setError('Latitude must be a number between -90 and 90.');
        return;
      }
      if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
        setError('Longitude must be a number between -180 and 180.');
        return;
      }
    }

    const payload: Record<string, any> = {
      name: form.name.trim(),
      outletCode: form.outletCode.trim(),
      contactPerson: form.contactPerson.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      address: form.address.trim(),
      area: form.area.trim(),
      route: form.route.trim(),
      city: form.city.trim(),
      state: form.state.trim(),
      pincode: form.pincode.trim(),
      category: form.category.trim(),
      gstin: form.gstin.trim(),
      latitude: latText || null,
      longitude: lngText || null,
      creditLimit: form.creditLimit.trim(),
      notes: form.notes.trim(),
      salesmanId: form.salesmanId || null,
      isActive: form.isActive,
    };

    setSaving(true);
    try {
      if (isEdit && outlet) {
        const res = await api.patch<{ message: string; outlet: OutletRow }>(
          `/api/outlets/${outlet.id}`,
          payload
        );
        onSaved(res.outlet, res.message || 'Outlet updated.', 'edit');
      } else {
        const res = await api.post<{ message: string; outlet: OutletRow }>('/api/outlets', payload);
        onSaved(res.outlet, res.message || 'Outlet added.', 'create');
      }
    } catch (err: any) {
      setError(err?.message || 'Could not save this outlet. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const inputCls = 'input !py-2';
  const activeStaff = staff.filter((s) => s.isActive || s.id === form.salesmanId);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit Outlet' : 'Add Outlet'}
      subtitle={
        isEdit
          ? `Update the details for ${outlet?.name || 'this outlet'}.`
          : 'Enter the outlet details manually. Leave the outlet code blank to generate one automatically.'
      }
      icon={<Store className="h-4 w-4" />}
      size="lg"
      testId="outlet-form-modal"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-secondary h-10" disabled={saving}>
            Cancel
          </button>
          <button type="submit" form="outlet-form" className="btn-primary h-10" disabled={saving} data-outlet-submit>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Add Outlet'}
          </button>
        </div>
      }
    >
      <form id="outlet-form" onSubmit={submit} className="space-y-4" noValidate>
        {error ? (
          <div className="alert-error" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label" htmlFor="outlet-name">
              Outlet Name <span className="text-red-500">*</span>
            </label>
            <input
              id="outlet-name"
              className={inputCls}
              placeholder="e.g. Shree Balaji Traders"
              value={form.name}
              onChange={(e) => set({ name: e.target.value })}
              maxLength={160}
              autoFocus
            />
          </div>
          <div>
            <label className="label" htmlFor="outlet-code">
              Outlet Code
            </label>
            <input
              id="outlet-code"
              className={inputCls}
              placeholder="Auto-generated if left blank"
              value={form.outletCode}
              onChange={(e) => set({ outletCode: e.target.value })}
              maxLength={60}
            />
          </div>
          <div>
            <label className="label" htmlFor="outlet-category">
              Category
            </label>
            <input
              id="outlet-category"
              className={inputCls}
              placeholder="e.g. Retailer, Wholesaler, Distributor"
              value={form.category}
              onChange={(e) => set({ category: e.target.value })}
              maxLength={80}
            />
          </div>
          <div>
            <label className="label" htmlFor="outlet-contact">
              Contact Person
            </label>
            <input
              id="outlet-contact"
              className={inputCls}
              placeholder="Owner / manager name"
              value={form.contactPerson}
              onChange={(e) => set({ contactPerson: e.target.value })}
              maxLength={120}
            />
          </div>
          <div>
            <label className="label" htmlFor="outlet-phone">
              Phone
            </label>
            <input
              id="outlet-phone"
              className={inputCls}
              placeholder="e.g. 9876543210"
              value={form.phone}
              onChange={(e) => set({ phone: e.target.value })}
              maxLength={30}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="outlet-email">
              Email
            </label>
            <input
              id="outlet-email"
              type="email"
              className={inputCls}
              placeholder="outlet@example.com"
              value={form.email}
              onChange={(e) => set({ email: e.target.value })}
              maxLength={160}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="outlet-address">
              Address
            </label>
            <input
              id="outlet-address"
              className={inputCls}
              placeholder="Shop number, street, landmark"
              value={form.address}
              onChange={(e) => set({ address: e.target.value })}
              maxLength={500}
            />
          </div>
          <div>
            <label className="label" htmlFor="outlet-area">
              Area
            </label>
            <input
              id="outlet-area"
              className={inputCls}
              placeholder="e.g. Vijay Nagar"
              value={form.area}
              onChange={(e) => set({ area: e.target.value })}
              maxLength={120}
            />
          </div>
          <div>
            <label className="label" htmlFor="outlet-route">
              Route
            </label>
            <input
              id="outlet-route"
              className={inputCls}
              placeholder="e.g. Route 1"
              value={form.route}
              onChange={(e) => set({ route: e.target.value })}
              maxLength={120}
            />
          </div>
          <div>
            <label className="label" htmlFor="outlet-city">
              City
            </label>
            <input
              id="outlet-city"
              className={inputCls}
              placeholder="e.g. Indore"
              value={form.city}
              onChange={(e) => set({ city: e.target.value })}
              maxLength={120}
            />
          </div>
          <div>
            <label className="label" htmlFor="outlet-state">
              State
            </label>
            <input
              id="outlet-state"
              className={inputCls}
              placeholder="e.g. Madhya Pradesh"
              value={form.state}
              onChange={(e) => set({ state: e.target.value })}
              maxLength={120}
            />
          </div>
          <div>
            <label className="label" htmlFor="outlet-pincode">
              Pincode
            </label>
            <input
              id="outlet-pincode"
              className={inputCls}
              placeholder="e.g. 452010"
              value={form.pincode}
              onChange={(e) => set({ pincode: e.target.value })}
              maxLength={20}
            />
          </div>
          <div>
            <label className="label" htmlFor="outlet-gstin">
              GSTIN
            </label>
            <input
              id="outlet-gstin"
              className={inputCls}
              placeholder="15-character GSTIN"
              value={form.gstin}
              onChange={(e) => set({ gstin: e.target.value })}
              maxLength={30}
            />
          </div>
          <div>
            <label className="label" htmlFor="outlet-salesman">
              Salesman
            </label>
            <select
              id="outlet-salesman"
              className={inputCls}
              value={form.salesmanId}
              onChange={(e) => set({ salesmanId: e.target.value })}
            >
              <option value="">Unassigned</option>
              {activeStaff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.isActive ? '' : ' (inactive)'}
                </option>
              ))}
            </select>
            {staff.length === 0 ? (
              <p className="mt-1 text-[11px] text-slate-500">
                Tip: add salesmen in Staff Master to assign them to outlets.
              </p>
            ) : null}
          </div>
          <div>
            <label className="label" htmlFor="outlet-credit-limit">
              Credit Limit (₹)
            </label>
            <input
              id="outlet-credit-limit"
              className={inputCls}
              inputMode="decimal"
              placeholder="e.g. 50000"
              value={form.creditLimit}
              onChange={(e) => set({ creditLimit: e.target.value })}
            />
          </div>
          <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
                  <MapPin className="h-4 w-4 text-brand-600" /> Geo Location
                </p>
                <p className="text-[11px] text-slate-500">
                  Used for the “Near me” distance filter in Outlet Master. Optional.
                </p>
              </div>
              <button
                type="button"
                onClick={useCurrentLocation}
                disabled={locating}
                className="btn-secondary btn-sm h-8"
                data-outlet-use-location
              >
                {locating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Crosshair className="h-3.5 w-3.5" />
                )}
                {locating ? 'Locating...' : 'Use current location'}
              </button>
            </div>
            {locationNote ? (
              <p className="mt-2 text-[11px] font-medium text-emerald-700" role="status">
                {locationNote}
              </p>
            ) : null}
            <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="outlet-lat">
                  Latitude
                </label>
                <input
                  id="outlet-lat"
                  className={inputCls}
                  inputMode="decimal"
                  placeholder="e.g. 22.7533"
                  value={form.latitude}
                  onChange={(e) => set({ latitude: e.target.value })}
                />
              </div>
              <div>
                <label className="label" htmlFor="outlet-lng">
                  Longitude
                </label>
                <input
                  id="outlet-lng"
                  className={inputCls}
                  inputMode="decimal"
                  placeholder="e.g. 75.8937"
                  value={form.longitude}
                  onChange={(e) => set({ longitude: e.target.value })}
                />
              </div>
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="outlet-notes">
              Notes
            </label>
            <textarea
              id="outlet-notes"
              className={`${inputCls} min-h-[70px]`}
              placeholder="Delivery preferences, credit terms, anything the field team should know"
              value={form.notes}
              onChange={(e) => set({ notes: e.target.value })}
              rows={2}
              maxLength={2000}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                checked={form.isActive}
                onChange={(e) => set({ isActive: e.target.checked })}
              />
              Active outlet (appears in active filters and new deal pickers)
            </label>
          </div>
        </div>
      </form>
    </Modal>
  );
}
