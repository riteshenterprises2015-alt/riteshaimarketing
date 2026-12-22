'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Shield,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Share2,
  MessageCircle,
  Bot,
  User as UserIcon,
  Phone,
  ExternalLink,
} from 'lucide-react';
import { api } from '@/lib/api';

const OWNER_WHATSAPP = process.env.NEXT_PUBLIC_OWNER_WHATSAPP || '+919604919747';

interface Me {
  id: string;
  email: string;
  fullName: string;
  role: string;
  phone?: string | null;
  isActive: boolean;
}

interface WhatsAppStatus {
  provider: string;
  configured: boolean;
  mock: boolean;
  message: string;
}

interface AiStatus {
  provider: string;
  model?: string;
  mock: boolean;
  configured: boolean;
  message?: string;
}

interface SocialAccount {
  id: string;
  platform: string;
  accountName: string;
  isActive: boolean;
}

export default function SettingsPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [wa, setWa] = useState<WhatsAppStatus | null>(null);
  const [ai, setAi] = useState<AiStatus | null>(null);
  const [social, setSocial] = useState<{ accounts: SocialAccount[]; configured: Record<string, boolean> } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [meRes, waRes, aiRes, socialRes] = await Promise.all([
        api.get<{ user: Me }>('/api/auth/me').catch(() => ({ user: null as any })),
        api.get<WhatsAppStatus>('/api/whatsapp/status').catch(() => null),
        api.get<AiStatus>('/api/ai/status').catch(() => null),
        api.get<{ accounts: SocialAccount[]; configured: Record<string, boolean> }>('/api/social/accounts').catch(() => null),
      ]);
      setMe(meRes?.user || null);
      setWa(waRes);
      setAi(aiRes);
      setSocial(socialRes);
    } catch (err: any) {
      setError(err.message || 'Failed to load settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const activeSocial = (social?.accounts || []).filter((a) => a.isActive);
  const socialConfigMap = social?.configured && typeof social.configured === 'object' ? social.configured : {};
  const anySocialConfigured = Object.values(socialConfigMap).some(Boolean);
  const configuredSocialPlatforms = Object.entries(socialConfigMap)
    .filter(([, ok]) => ok)
    .map(([p]) => p);

  const Badge = ({ ok, okText, warnText }: { ok: boolean; okText: string; warnText: string }) => (
    <span className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
      ok ? 'bg-green-50 text-green-700 border-green-200' : 'bg-amber-50 text-amber-800 border-amber-200'
    }`}>
      {ok ? okText : warnText}
    </span>
  );

  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-start justify-between gap-4 mb-6 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <Shield className="w-6 h-6 text-slate-700" /> Settings &amp; Integrations
            </h1>
            <p className="text-slate-600 mt-1">
              Your profile, approval channel and the real connection status of every integration.
            </p>
          </div>
          <button
            onClick={load}
            className="px-3 py-2 text-sm font-medium border border-slate-300 rounded-md bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
          >
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-slate-500 text-sm">Loading settings...</div>
        ) : (
          <div className="space-y-6">
            {/* Profile */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2 mb-4">
                <UserIcon className="w-4 h-4 text-slate-500" /> Your Profile
              </h2>
              {!me ? (
                <p className="text-sm text-slate-500">Could not load your profile from the backend.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                  <div>
                    <p className="text-[11px] font-semibold uppercase text-slate-500">Full name</p>
                    <p className="text-slate-900 mt-0.5">{me.fullName}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase text-slate-500">Email</p>
                    <p className="text-slate-900 mt-0.5 break-all">{me.email}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase text-slate-500">Role</p>
                    <p className="text-slate-900 mt-0.5">{String(me.role).toUpperCase()}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase text-slate-500">Phone</p>
                    <p className="text-slate-900 mt-0.5">{me.phone || '—'}</p>
                  </div>
                </div>
              )}
              <p className="text-xs text-slate-500 mt-4">
                Social accounts you connect and publish from belong only to your user. Leads visibility depends on your role: owners/admins see all leads, marketers see leads assigned to them.
              </p>
            </div>

            {/* Owner WhatsApp approval */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2 mb-2">
                <MessageCircle className="w-4 h-4 text-green-600" /> Owner WhatsApp Approval Channel
              </h2>
              <p className="text-sm text-slate-600 mb-3">
                Content approval requests and lead response suggestions are sent to the owner on WhatsApp. Nothing is published or sent to leads without owner approval.
              </p>
              <div className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-green-50 border border-green-200 text-green-900 text-sm font-mono">
                <Phone className="w-4 h-4" /> {OWNER_WHATSAPP}
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="text-sm text-slate-600">Live WhatsApp delivery:</span>
                {wa ? <Badge ok={wa.configured} okText="Connected" warnText={wa.mock ? 'MOCK mode — not delivered' : 'Not configured'} /> : <Badge ok={false} okText="" warnText="Unknown" />}
              </div>
              {wa && (
                <p className="text-xs text-slate-500 mt-2">
                  Provider: <span className="font-medium">{wa.provider}</span> · {wa.message}
                </p>
              )}
              <div className="mt-3">
                <Link href="/approvals" className="text-sm font-medium text-blue-600 hover:underline">
                  Go to Approvals queue →
                </Link>
              </div>
            </div>

            {/* Social accounts */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
                <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <Share2 className="w-4 h-4 text-blue-600" /> Your Social Accounts
                </h2>
                {social && (
                  <Badge
                    ok={anySocialConfigured}
                    okText={`OAuth configured (${configuredSocialPlatforms.join(', ')})`}
                    warnText="OAuth keys not configured"
                  />
                )}
              </div>
              {activeSocial.length === 0 ? (
                <p className="text-sm text-slate-600">
                  No social accounts connected for your user yet.
                  {social && !anySocialConfigured && ' The server does not have social OAuth app keys configured, so connect will stay unavailable until those are set.'}
                </p>
              ) : (
                <ul className="space-y-2">
                  {activeSocial.map((a) => (
                    <li key={a.id} className="flex items-center gap-2 text-sm text-slate-800">
                      <CheckCircle2 className="w-4 h-4 text-green-600" />
                      <span className="capitalize font-medium">{a.platform}</span>
                      <span className="text-slate-500">· {a.accountName}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-4">
                <Link href="/social" className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:underline">
                  Manage social connections <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            {/* AI status */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <div className="flex items-start justify-between gap-3 flex-wrap mb-2">
                <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <Bot className="w-4 h-4 text-slate-600" /> AI Content Generator
                </h2>
                {ai ? <Badge ok={!ai.mock && ai.configured} okText="Live AI" warnText={ai.mock ? 'MOCK AI mode' : 'Not configured'} /> : <Badge ok={false} okText="" warnText="Unknown" />}
              </div>
              {ai ? (
                <p className="text-sm text-slate-600">
                  Provider: <span className="font-medium">{ai.provider}</span>
                  {ai.model ? <> · Model: <span className="font-medium">{ai.model}</span></> : null}
                  {ai.message ? <> · {ai.message}</> : null}
                </p>
              ) : (
                <p className="text-sm text-slate-600">AI status endpoint did not respond.</p>
              )}
              <p className="text-xs text-slate-500 mt-2">
                MOCK mode generates simulated suggestions for development. AI output must still be approved by the owner before publishing.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
