'use client';

import { useEffect, useState } from 'react';
import {
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Phone,
  Save,
  Trash2,
  Lock,
  Send,
  Copy,
  Check,
} from 'lucide-react';
import { api } from '@/lib/api';
import { COMING_SOON } from '@/lib/feature-flags';
import { ComingSoonBadge } from '@/components/ComingSoonCard';
import { WhatsAppIntegration, OWNER_WHATSAPP } from './types';

export default function WhatsAppSetupCard({
  whatsapp,
  onUpdated,
}: {
  whatsapp: WhatsAppIntegration;
  onUpdated: (w: WhatsAppIntegration) => void;
}) {
  const [provider, setProvider] = useState<'twilio' | 'meta-whatsapp-business'>(
    whatsapp.provider === 'meta-whatsapp-business' ? 'meta-whatsapp-business' : 'twilio'
  );
  const [twilioAccountSid, setTwilioAccountSid] = useState(whatsapp.twilioAccountSid || '');
  const [twilioAuthToken, setTwilioAuthToken] = useState('');
  const [twilioFrom, setTwilioFrom] = useState(whatsapp.twilioFrom || '');
  const [metaPhoneNumberId, setMetaPhoneNumberId] = useState(whatsapp.metaPhoneNumberId || '');
  const [metaAccessToken, setMetaAccessToken] = useState('');
  const [metaAppSecret, setMetaAppSecret] = useState('');
  const [metaVerifyToken, setMetaVerifyToken] = useState('');
  const [metaBusinessAccountId, setMetaBusinessAccountId] = useState(whatsapp.metaBusinessAccountId || '');
  const [ownerNumber, setOwnerNumber] = useState(whatsapp.ownerWhatsAppNumber || '');
  const [busy, setBusy] = useState(false);
  const [modeBusy, setModeBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [testOk, setTestOk] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setProvider(whatsapp.provider === 'meta-whatsapp-business' ? 'meta-whatsapp-business' : 'twilio');
    setTwilioAccountSid(whatsapp.twilioAccountSid || '');
    setTwilioFrom(whatsapp.twilioFrom || '');
    setMetaPhoneNumberId(whatsapp.metaPhoneNumberId || '');
    setMetaBusinessAccountId(whatsapp.metaBusinessAccountId || '');
    setOwnerNumber(whatsapp.ownerWhatsAppNumber || '');
    setTwilioAuthToken('');
    setMetaAccessToken('');
    setMetaAppSecret('');
    setMetaVerifyToken('');
  }, [whatsapp]);

  const savedTwilioToken =
    whatsapp.source === 'database' && whatsapp.provider === 'twilio' && whatsapp.twilioAuthTokenSaved;
  const savedMetaToken =
    whatsapp.source === 'database' &&
    whatsapp.provider === 'meta-whatsapp-business' &&
    whatsapp.metaAccessTokenSaved;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setOk('');
    setTestOk('');
    const payload: Record<string, string> = {
      provider,
      ownerWhatsAppNumber: ownerNumber.trim(),
    };
    if (provider === 'twilio') {
      payload.twilioAccountSid = twilioAccountSid.trim();
      payload.twilioFrom = twilioFrom.trim();
      if (twilioAuthToken.trim()) payload.twilioAuthToken = twilioAuthToken.trim();
      if (!payload.twilioAccountSid) {
        setErr('Twilio Account SID daalein (AC...).');
        return;
      }
      if (!twilioAuthToken.trim() && !savedTwilioToken) {
        setErr('Twilio Auth Token daalein (Twilio Console → Account Info).');
        return;
      }
      if (!payload.twilioFrom) {
        setErr('Twilio From number daalein, e.g. whatsapp:+14155238886.');
        return;
      }
    } else {
      payload.metaPhoneNumberId = metaPhoneNumberId.trim();
      if (metaAccessToken.trim()) payload.metaAccessToken = metaAccessToken.trim();
      if (metaAppSecret.trim()) payload.metaAppSecret = metaAppSecret.trim();
      if (metaVerifyToken.trim()) payload.metaVerifyToken = metaVerifyToken.trim();
      if (metaBusinessAccountId.trim()) payload.metaBusinessAccountId = metaBusinessAccountId.trim();
      if (!payload.metaPhoneNumberId) {
        setErr('Meta Phone Number ID daalein (Meta App → WhatsApp → API Setup).');
        return;
      }
      if (!metaAccessToken.trim() && !savedMetaToken) {
        setErr('Meta WhatsApp Access Token daalein.');
        return;
      }
    }

    setBusy(true);
    try {
      const res = await api.put<{ message: string; whatsapp: WhatsAppIntegration }>(
        '/api/settings/integrations/whatsapp',
        payload
      );
      setOk(res.message || 'WhatsApp settings saved.');
      onUpdated(res.whatsapp);
    } catch (e: any) {
      setErr(e.message || 'Could not save WhatsApp settings');
    } finally {
      setBusy(false);
    }
  };

  const isManual = whatsapp.manual === true || whatsapp.approvalMode === 'manual';
  const autoSoon = COMING_SOON.whatsappAutoConnection;

  const handleModeChange = async (mode: 'auto' | 'manual') => {
    if (mode === (isManual ? 'manual' : 'auto')) return;
    setErr('');
    setOk('');
    setTestOk('');
    setModeBusy(true);
    try {
      const res = await api.put<{
        message: string;
        approvalMode: 'auto' | 'manual';
        manual: boolean;
        whatsapp: WhatsAppIntegration;
      }>('/api/settings/integrations/whatsapp/approval-mode', { approvalMode: mode });
      setOk(
        res.message ||
          (mode === 'manual'
            ? 'Manual WhatsApp mode saved. No automatic WhatsApp message will be sent.'
            : 'Automatic WhatsApp mode saved.')
      );
      onUpdated(res.whatsapp);
    } catch (e: any) {
      setErr(e.message || 'Could not update WhatsApp approval mode');
    } finally {
      setModeBusy(false);
    }
  };

  const handleTest = async () => {
    setErr('');
    setOk('');
    setTestOk('');
    setTesting(true);
    try {
      const res = await api.post<{ message: string; messageSid?: string | null }>(
        '/api/settings/integrations/whatsapp/test',
        { to: ownerNumber.trim() || undefined }
      );
      setTestOk(
        `${res.message || 'Test message sent.'}${res.messageSid ? ` (Message SID: ${res.messageSid})` : ''}`
      );
    } catch (e: any) {
      setErr(e.message || 'Test message failed');
    } finally {
      setTesting(false);
    }
  };

  const handleRemove = async () => {
    if (
      !window.confirm(
        'Saved WhatsApp credentials remove karein? Uske baad server env / MOCK mode use hoga (live delivery band ho jayegi jab tak credentials dobara save na karein).'
      )
    ) {
      return;
    }
    setErr('');
    setOk('');
    setTestOk('');
    setRemoving(true);
    try {
      const res = await api.delete<{ message: string; whatsapp: WhatsAppIntegration }>(
        '/api/settings/integrations/whatsapp'
      );
      setOk(res.message || 'Saved WhatsApp credentials removed.');
      onUpdated(res.whatsapp);
    } catch (e: any) {
      setErr(e.message || 'Could not remove WhatsApp credentials');
    } finally {
      setRemoving(false);
    }
  };

  const copyWebhook = () => {
    if (!whatsapp.webhookUrl) return;
    navigator.clipboard?.writeText(whatsapp.webhookUrl).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      },
      () => undefined
    );
  };

  const providerLabel =
    whatsapp.provider === 'meta-whatsapp-business' ? 'Meta WhatsApp Cloud API' : 'Twilio WhatsApp';
  const liveDisabled = busy || modeBusy || removing || testing || whatsapp.mock || !whatsapp.configured;
  const inactiveCls =
    'bg-white border-slate-200 text-slate-600 hover:border-blue-300 hover:text-slate-900';
  const activeCls = 'bg-blue-100 border-blue-300 text-blue-800';

  return (
    <div id="whatsapp-delivery-card" className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
      <div className="flex items-start justify-between gap-3 flex-wrap mb-2">
        <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2 flex-wrap">
          <Send className="w-4 h-4 text-green-600" /> WhatsApp Approval Delivery — Manual Mode
          {autoSoon && <ComingSoonBadge label="Auto connection Coming Soon" />}
        </h2>
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
            OWNER ONLY
          </span>
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
              isManual
                ? 'bg-blue-50 text-blue-800 border-blue-200'
                : whatsapp.mock
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : whatsapp.configured
                    ? 'bg-green-50 text-green-700 border-green-200'
                    : 'bg-amber-50 text-amber-900 border-amber-200'
            }`}
          >
            {isManual
              ? 'Manual mode'
              : whatsapp.mock
                ? 'MOCK — not delivered'
                : whatsapp.configured
                  ? 'Live connected'
                  : 'Not configured'}
          </span>
        </div>
      </div>
      <p className="text-sm text-slate-600 mb-4">
        {autoSoon
          ? 'Manual WhatsApp approval abhi active hai aur poori tarah kaam karta hai. Automatic WhatsApp connection (Twilio / Meta API) abhi Coming Soon hai — aapke saved credentials encrypted aur safe hain.'
          : 'Yahan save kiye credentials encrypted rehte hain, server env aur MOCK mode ko override karte hain, aur har approval message + inbound webhook verification me use hote hain — bina redeploy ke live.'}
      </p>

      <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="max-w-xl">
            <p className="text-sm font-semibold text-slate-900">Approval delivery mode</p>
            <p className="text-xs text-slate-600 mt-0.5">
              {autoSoon
                ? 'Manual mode active rakhein: app koi automatic message nahi bhejta; aap apne WhatsApp Business App se approval message bhejte hain aur website par Approve/Reject karte hain. Automatic (Twilio / Meta) connection Coming Soon hai.'
                : 'Automatic = Twilio/Meta API approval message bhejta hai. Manual = app koi automatic message nahi bhejta; aap apne WhatsApp Business App se message bhejte hain aur website par Approve/Reject karte hain.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              id="wa-mode-auto"
              type="button"
              aria-pressed={!isManual}
              disabled={autoSoon || modeBusy || busy || removing}
              title={autoSoon ? 'Automatic WhatsApp connection abhi Coming Soon hai' : undefined}
              onClick={() => handleModeChange('auto')}
              className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition disabled:opacity-50 inline-flex items-center gap-1.5 ${
                !isManual && !autoSoon ? activeCls : inactiveCls
              }`}
            >
              Automatic (Twilio / Meta)
              {autoSoon && <ComingSoonBadge />}
            </button>
            <button
              id="wa-mode-manual"
              type="button"
              aria-pressed={isManual}
              disabled={modeBusy || busy || removing}
              onClick={() => handleModeChange('manual')}
              className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition disabled:opacity-50 ${
                isManual ? activeCls : inactiveCls
              }`}
            >
              {modeBusy ? 'Saving mode...' : 'Manual (WhatsApp Business App)'}
            </button>
          </div>
        </div>
      </div>

      {isManual ? (
        <div className="p-3 rounded-md bg-blue-50 border border-blue-200 text-blue-900 text-sm flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            <span className="font-medium">Manual WhatsApp mode active hai</span> — app koi automatic WhatsApp API message
            nahi bhejta aur cron/schedule automatic approval request nahi banata. Content item ya Approvals page par{' '}
            <span className="font-medium">Open WhatsApp</span> / <span className="font-medium">Copy message</span> use
            karein, apne WhatsApp se message bhejein, phir website par Approve / Reject karein. Approved scheduled content
            apne due time par auto-publish hoga.
            {autoSoon
              ? ' Automatic (Twilio/Meta) connection Coming Soon hai — saved credentials safe hain.'
              : ' Neeche Twilio/Meta credentials sirf Automatic mode ke liye hain.'}
          </span>
        </div>
      ) : autoSoon ? (
        <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            Automatic WhatsApp connection abhi <span className="font-medium">Coming Soon</span> hai. Approval kaam karne
            ke liye upar <span className="font-medium">Manual (WhatsApp Business App)</span> mode on karein — phir
            content item se Open WhatsApp / Copy message karke apne WhatsApp se bhejein aur website par Approve / Reject
            karein. Aapke saved Twilio/Meta credentials encrypted aur safe hain.
          </span>
        </div>
      ) : whatsapp.mock ? (
        <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            Abhi <span className="font-medium">MOCK WhatsApp mode</span> active hai — approval messages simulate hote
            hain aur owner ke phone par deliver nahi hote. Neeche live Twilio ya Meta credentials save karte hi delivery
            live ho jayegi.
          </span>
        </div>
      ) : whatsapp.configured ? (
        <div className="p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            Live delivery active via <span className="font-medium">{providerLabel}</span>
            {whatsapp.source === 'database'
              ? ` (saved on Social → Setup & Keys${whatsapp.updatedAt ? ` on ${new Date(whatsapp.updatedAt).toLocaleString('en-IN')}` : ''})`
              : ' (from server env)'}
            . Approval requests jayengi{' '}
            <span className="font-medium">{whatsapp.ownerWhatsAppNumber || 'owner number'}</span> par. “Send test
            message” se delivery confirm karein.
          </span>
        </div>
      ) : (
        <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            {whatsapp.error ||
              'Live WhatsApp credentials save nahi hain. Twilio (Account SID, Auth Token, From) ya Meta Cloud API (Phone Number ID, Access Token) credentials save karein.'}
          </span>
        </div>
      )}

      {autoSoon ? (
        <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/60 p-4 text-sm text-amber-950">
          <p className="font-semibold">Automatic WhatsApp connection — Coming Soon</p>
          <p className="mt-1">
            Twilio / Meta Cloud API se automatic approval message bhejna abhi Coming Soon hai. Tab tak Manual mode use
            karein — koi feature band nahi hua hai. Aapke saved Twilio / Meta credentials, owner number (
            <span className="font-medium">{whatsapp.ownerWhatsAppNumber || OWNER_WHATSAPP}</span>) aur webhook URL safe
            hain; launch par wahi use honge.
          </p>
        </div>
      ) : (
      <>
      <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p className="text-xs font-semibold uppercase text-slate-500">
            Inbound webhook URL (APPROVE / REJECT / MODIFY replies)
          </p>
          <button
            type="button"
            onClick={copyWebhook}
            className="px-2.5 py-1 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
        <code className="block break-all bg-white border border-slate-200 rounded px-2 py-1 text-xs text-slate-800 mt-2 select-all">
          {whatsapp.webhookUrl || '—'}
        </code>
        <p className="text-xs text-slate-600 mt-2">
          Twilio: Console → Messaging → WhatsApp senders / Sandbox → “When a message comes in” me ye URL daalein. Meta:
          App → WhatsApp → Configuration → Callback URL me ye URL aur apna Verify Token daalein.
        </p>
      </div>

      <form onSubmit={handleSave} className="mt-5 space-y-4" noValidate>
        <div>
          <span className="block text-sm font-medium text-slate-700 mb-2">Provider</span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              id="wa-provider-twilio"
              aria-pressed={provider === 'twilio'}
              onClick={() => {
                setProvider('twilio');
                setErr('');
                setOk('');
                setTestOk('');
              }}
              className={`px-3 py-2 rounded-lg border text-sm font-medium transition ${provider === 'twilio' ? activeCls : inactiveCls}`}
            >
              Twilio WhatsApp
            </button>
            <button
              type="button"
              id="wa-provider-meta"
              aria-pressed={provider === 'meta-whatsapp-business'}
              onClick={() => {
                setProvider('meta-whatsapp-business');
                setErr('');
                setOk('');
                setTestOk('');
              }}
              className={`px-3 py-2 rounded-lg border text-sm font-medium transition ${provider === 'meta-whatsapp-business' ? activeCls : inactiveCls}`}
            >
              Meta WhatsApp Cloud API
            </button>
          </div>
        </div>

        {provider === 'twilio' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="wa-account-sid" className="block text-sm font-medium text-slate-700 mb-1.5">
                Twilio Account SID
              </label>
              <input
                id="wa-account-sid"
                type="text"
                autoComplete="off"
                placeholder="ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                value={twilioAccountSid}
                onChange={(e) => setTwilioAccountSid(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition font-mono text-sm"
              />
            </div>
            <div>
              <label htmlFor="wa-auth-token" className="block text-sm font-medium text-slate-700 mb-1.5">
                Twilio Auth Token
              </label>
              <input
                id="wa-auth-token"
                type="password"
                autoComplete="new-password"
                placeholder={
                  savedTwilioToken ? '•••••••• (saved — leave blank to keep)' : 'Twilio Auth Token (Account Info)'
                }
                value={twilioAuthToken}
                onChange={(e) => setTwilioAuthToken(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
              />
              {savedTwilioToken && (
                <p className="text-xs text-slate-500 mt-1">Token already saved (hidden). Sirf From number badalna ho to token blank chhod dein.</p>
              )}
            </div>
            <div className="md:col-span-2">
              <label htmlFor="wa-from" className="block text-sm font-medium text-slate-700 mb-1.5">
                Twilio From (WhatsApp sender)
              </label>
              <input
                id="wa-from"
                type="text"
                autoComplete="off"
                placeholder="whatsapp:+14155238886"
                value={twilioFrom}
                onChange={(e) => setTwilioFrom(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition font-mono text-sm"
              />
              <p className="text-xs text-slate-500 mt-1">
                Twilio Sandbox ka sender <code>whatsapp:+14155238886</code> hota hai; paid sender ke liye apna approved
                WhatsApp number. Owner ko pehle sandbox join karna hoga (Twilio ko <code>join &lt;code&gt;</code> bhejkar).
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="wa-phone-number-id" className="block text-sm font-medium text-slate-700 mb-1.5">
                Meta Phone Number ID
              </label>
              <input
                id="wa-phone-number-id"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder="e.g. 123456789012345"
                value={metaPhoneNumberId}
                onChange={(e) => setMetaPhoneNumberId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition font-mono text-sm"
              />
              <p className="text-xs text-slate-500 mt-1">Meta App → WhatsApp → API Setup se copy karein (phone number khud nahi, numeric ID).</p>
            </div>
            <div>
              <label htmlFor="wa-access-token" className="block text-sm font-medium text-slate-700 mb-1.5">
                Meta Access Token
              </label>
              <input
                id="wa-access-token"
                type="password"
                autoComplete="new-password"
                placeholder={
                  savedMetaToken ? '•••••••• (saved — leave blank to keep)' : 'Permanent System User token (recommended)'
                }
                value={metaAccessToken}
                onChange={(e) => setMetaAccessToken(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
              />
              <p className="text-xs text-slate-500 mt-1">
                Temporary token 24 hours me expire hota hai — permanent System User token use karein. Note: WhatsApp 24-hour
                customer-service window ke bahar free-form message ke liye approved template chahiye hota hai.
              </p>
            </div>
            <div>
              <label htmlFor="wa-app-secret" className="block text-sm font-medium text-slate-700 mb-1.5">
                Meta App Secret <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <input
                id="wa-app-secret"
                type="password"
                autoComplete="new-password"
                placeholder={
                  whatsapp.metaAppSecretSaved
                    ? '•••••••• (saved or from Meta App Setup — leave blank to keep)'
                    : 'App Secret for X-Hub-Signature-256 verification'
                }
                value={metaAppSecret}
                onChange={(e) => setMetaAppSecret(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
              />
              <p className="text-xs text-slate-500 mt-1">Blank chhodne par upar wale Meta App Setup ka saved App Secret use hoga.</p>
            </div>
            <div>
              <label htmlFor="wa-verify-token" className="block text-sm font-medium text-slate-700 mb-1.5">
                Webhook Verify Token <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <input
                id="wa-verify-token"
                type="password"
                autoComplete="new-password"
                placeholder={
                  whatsapp.metaVerifyTokenSaved
                    ? '•••••••• (saved or env — leave blank to keep)'
                    : 'Verify token for Meta webhook handshake'
                }
                value={metaVerifyToken}
                onChange={(e) => setMetaVerifyToken(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
              />
              <p className="text-xs text-slate-500 mt-1">Meta webhook configuration me yahi Verify Token daalein. Blank par server ka WHATSAPP_WEBHOOK_VERIFY_TOKEN use hoga.</p>
            </div>
            <div className="md:col-span-2">
              <label htmlFor="wa-business-account-id" className="block text-sm font-medium text-slate-700 mb-1.5">
                WhatsApp Business Account ID <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <input
                id="wa-business-account-id"
                type="text"
                autoComplete="off"
                placeholder="e.g. 123456789012345"
                value={metaBusinessAccountId}
                onChange={(e) => setMetaBusinessAccountId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition font-mono text-sm"
              />
            </div>
          </div>
        )}

        <div>
          <label htmlFor="wa-owner-number" className="block text-sm font-medium text-slate-700 mb-1.5">
            Owner WhatsApp number (approval recipient)
          </label>
          <input
            id="wa-owner-number"
            type="text"
            autoComplete="off"
            placeholder="+919604919747"
            value={ownerNumber}
            onChange={(e) => setOwnerNumber(e.target.value)}
            className="w-full md:w-1/2 px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition font-mono text-sm"
          />
          <p className="text-xs text-slate-500 mt-1">
            Approval requests isi number par jayengi. Country code ke saath likhein (e.g. +919604919747). Blank chhodne par
            server ka <code>OWNER_WHATSAPP_NUMBER</code> use hoga.
          </p>
        </div>

        {err && (
          <div role="alert" className="p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{err}</span>
          </div>
        )}
        {ok && (
          <div role="status" className="p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{ok}</span>
          </div>
        )}
        {testOk && (
          <div role="status" className="p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{testOk}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            id="wa-save-btn"
            type="submit"
            disabled={busy || removing}
            className="px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {busy ? 'Saving...' : whatsapp.configured ? 'Update WhatsApp credentials' : 'Save & go live'}
          </button>
          <button
            id="wa-test-btn"
            type="button"
            onClick={handleTest}
            disabled={liveDisabled}
            title={
              whatsapp.mock
                ? 'Save live credentials first — MOCK mode me real message deliver nahi hota.'
                : !whatsapp.configured
                  ? 'Live credentials save karein, phir test bhejein.'
                  : 'Saved live config par test message bhejein.'
            }
            className="px-4 py-2 rounded-md bg-green-600 hover:bg-green-700 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            {testing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {testing ? 'Sending test...' : 'Send test message'}
          </button>
          {whatsapp.source === 'database' && (
            <button
              id="wa-remove-btn"
              type="button"
              onClick={handleRemove}
              disabled={busy || removing || testing}
              className="px-4 py-2 rounded-md bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {removing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              Remove saved credentials
            </button>
          )}
          <span className="text-xs text-slate-500 inline-flex items-center gap-1 ml-auto">
            <Lock className="w-3.5 h-3.5" /> Secrets encrypted at rest and never shown again.
          </span>
        </div>
        <p className="text-xs text-slate-500">
          Test message saved live config par bheja jata hai. Real delivery tabhi hogi jab Twilio/Meta credentials valid
          hon aur owner number opt-in / allowed ho — warna upar exact provider error dikhega.
        </p>
      </form>
      </>
      )}
    </div>
  );
}
