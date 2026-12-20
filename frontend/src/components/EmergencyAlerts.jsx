import React, { useEffect, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  MessageSquare,
  PhoneCall,
  Plus,
  Send,
  ShieldAlert,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { apiRequest } from '../api';

export default function EmergencyAlerts({ user }) {
  const [contacts, setContacts] = useState([]);
  const [links, setLinks] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [messages, setMessages] = useState([]);

  const [sosNote, setSosNote] = useState('');
  const [contactForm, setContactForm] = useState({ name: '', relationship: '', phone: '', email: '', priority: '1' });
  const [caregiverEmail, setCaregiverEmail] = useState('');
  const [caregiverRel, setCaregiverRel] = useState('Primary Caregiver');
  const [msgText, setMsgText] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  async function loadAll() {
    setLoading(true);
    setError('');
    try {
      const [cRes, lRes, aRes, mRes] = await Promise.all([
        apiRequest('/contacts'),
        apiRequest('/caregivers/links'),
        apiRequest('/alerts'),
        apiRequest('/messages'),
      ]);
      setContacts(cRes.contacts || []);
      setLinks(lRes.links || []);
      setAlerts(aRes.alerts || []);
      setMessages(mRes.messages || []);
    } catch (err) {
      setError(err.message || 'Failed to load alert center.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleTriggerSOS() {
    setError('');
    setFeedback('');
    try {
      const res = await apiRequest('/alerts/emergency', {
        method: 'POST',
        body: JSON.stringify({
          message: sosNote.trim() || 'Patient initiated an emergency assistance request via NeuroGuard 360.',
        }),
      });
      setSosNote('');
      setFeedback(res.alert.delivery_note);
      await loadAll();
    } catch (err) {
      setError(err.message || 'Failed to log emergency alert.');
    }
  }

  async function handleUpdateAlert(id, status) {
    try {
      await apiRequest(`/alerts/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadAll();
    } catch (err) {
      setError(err.message || 'Failed to update alert status.');
    }
  }

  async function handleAddContact(e) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/contacts', {
        method: 'POST',
        body: JSON.stringify({
          ...contactForm,
          priority: Number(contactForm.priority),
        }),
      });
      setContactForm({ name: '', relationship: '', phone: '', email: '', priority: '1' });
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not add emergency contact.');
    }
  }

  async function handleDeleteContact(id) {
    try {
      await apiRequest(`/contacts/${id}`, { method: 'DELETE' });
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not delete contact.');
    }
  }

  async function handleLinkCaregiver(e) {
    e.preventDefault();
    setError('');
    setFeedback('');
    try {
      await apiRequest('/caregivers/link', {
        method: 'POST',
        body: JSON.stringify({ caregiver_email: caregiverEmail, relationship: caregiverRel }),
      });
      setCaregiverEmail('');
      setFeedback('Caregiver authorized to view your monitoring status.');
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not link caregiver.');
    }
  }

  async function handleUnlinkCaregiver(linkId) {
    try {
      await apiRequest(`/caregivers/links/${linkId}`, { method: 'DELETE' });
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not remove caregiver link.');
    }
  }

  async function handleSendMessage(e) {
    e.preventDefault();
    if (!msgText.trim()) return;
    try {
      await apiRequest('/messages', {
        method: 'POST',
        body: JSON.stringify({ message: msgText }),
      });
      setMsgText('');
      await loadAll();
    } catch (err) {
      setError(err.message || 'Failed to send message.');
    }
  }

  return (
    <div className="space-y-6">
      {/* Emergency SOS Banner */}
      <div className="glass-panel rounded-3xl p-6 border border-rose-500/35 bg-gradient-to-br from-rose-950/35 via-[#0b1124] to-[#070b18]">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-300">
              <BellRing className="w-4 h-4 animate-pulse" />
              Emergency & Caregiver Alert System
            </div>
            <h2 className="text-xl font-bold text-white">Request Immediate Caregiver Assistance</h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Initiating an emergency alert logs a critical priority entry directly to your authorized Caregiver and Admin dashboards.
              <strong className="text-amber-300"> Note:</strong> External SMS, email, or WhatsApp dispatch is not configured in this local prototype—in a real medical emergency, always call local emergency services (e.g., 911 / 112).
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 shrink-0 lg:w-[430px]">
            <input
              type="text"
              className="ng-input"
              placeholder="Optional note (e.g., feeling dizzy)"
              value={sosNote}
              onChange={(e) => setSosNote(e.target.value)}
            />
            <button
              type="button"
              onClick={handleTriggerSOS}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-rose-600/30 hover:brightness-110 shrink-0"
            >
              <ShieldAlert className="w-4 h-4" />
              Trigger SOS Alert
            </button>
          </div>
        </div>
      </div>

      {error && <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-2.5 text-xs text-rose-200">{error}</div>}
      {feedback && <div className="rounded-xl bg-cyan-500/15 border border-cyan-400/35 px-4 py-2.5 text-xs text-cyan-200">{feedback}</div>}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Emergency Contacts & Caregiver Sharing */}
        <div className="xl:col-span-5 space-y-5">
          <div className="glass-panel rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <PhoneCall className="w-4 h-4 text-cyan-400" />
              Emergency Contacts
            </h3>
            <form onSubmit={handleAddContact} className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  className="ng-input text-xs"
                  placeholder="Contact Name*"
                  value={contactForm.name}
                  onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                  required
                />
                <input
                  type="text"
                  className="ng-input text-xs"
                  placeholder="Relationship*"
                  value={contactForm.relationship}
                  onChange={(e) => setContactForm({ ...contactForm, relationship: e.target.value })}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  className="ng-input text-xs"
                  placeholder="Phone Number*"
                  value={contactForm.phone}
                  onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
                  required
                />
                <input
                  type="email"
                  className="ng-input text-xs"
                  placeholder="Email (optional)"
                  value={contactForm.email}
                  onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
                />
              </div>
              <button type="submit" className="ng-btn-secondary w-full text-xs">
                <Plus className="w-3.5 h-3.5" /> Add Emergency Contact
              </button>
            </form>

            <div className="space-y-2 max-h-48 overflow-y-auto">
              {contacts.map((c) => (
                <div key={c.id} className="rounded-xl bg-[#070d1f] border border-slate-800 p-3 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-white">{c.name} <span className="text-slate-400 font-normal">({c.relationship})</span></div>
                    <div className="text-slate-400 mt-0.5">{c.phone} {c.email ? `• ${c.email}` : ''}</div>
                  </div>
                  <button type="button" onClick={() => handleDeleteContact(c.id)} className="text-slate-400 hover:text-rose-400">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {user.role === 'patient' && (
            <div className="glass-panel rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-purple-400" />
                Authorize Caregiver Status Sharing
              </h3>
              <form onSubmit={handleLinkCaregiver} className="space-y-2.5">
                <input
                  type="email"
                  className="ng-input text-xs"
                  placeholder="Caregiver email (e.g. caregiver@neuroguard.demo)"
                  value={caregiverEmail}
                  onChange={(e) => setCaregiverEmail(e.target.value)}
                  required
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    className="ng-input text-xs"
                    placeholder="Relationship"
                    value={caregiverRel}
                    onChange={(e) => setCaregiverRel(e.target.value)}
                  />
                  <button type="submit" className="ng-btn-primary text-xs shrink-0">Authorize</button>
                </div>
              </form>
              <div className="space-y-2">
                {links.map((lk) => (
                  <div key={lk.id} className="rounded-xl bg-[#070d1f] border border-slate-800 px-3 py-2 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-semibold text-white">{lk.caregiver_name}</div>
                      <div className="text-slate-400">{lk.caregiver_email} • {lk.relationship}</div>
                    </div>
                    <button type="button" onClick={() => handleUnlinkCaregiver(lk.id)} className="text-rose-300 hover:text-rose-200 text-[11px]">
                      Revoke
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Alert History + Caregiver Communication */}
        <div className="xl:col-span-7 space-y-5">
          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">Alert History</h3>
            {loading ? (
              <div className="text-xs text-slate-400">Loading alerts...</div>
            ) : alerts.length === 0 ? (
              <div className="text-xs text-slate-400 py-4">No alerts logged yet.</div>
            ) : (
              <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                {alerts.map((a) => (
                  <div key={a.id} className="rounded-xl bg-[#070d1f] border border-slate-800 p-3.5 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            a.severity === 'critical'
                              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                              : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                          }`}
                        >
                          {a.severity}
                        </span>
                        <span className="text-xs font-semibold text-white">{a.title}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono text-slate-400">{String(a.created_at).slice(0, 16).replace('T', ' ')}</span>
                        {a.status !== 'resolved' ? (
                          <button
                            type="button"
                            onClick={() => handleUpdateAlert(a.id, 'resolved')}
                            className="text-[11px] text-emerald-300 hover:text-emerald-200 inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Resolve
                          </button>
                        ) : (
                          <span className="text-[11px] text-emerald-400">Resolved</span>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-slate-300">{a.message}</p>
                    <p className="text-[11px] text-slate-500">{a.delivery_note}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Patient-Caregiver Communication */}
          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-cyan-400" />
              Patient–Caregiver Communication
            </h3>
            <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
              {messages.length === 0 ? (
                <div className="text-xs text-slate-400 py-4 text-center">No messages yet. Start a conversation with your authorized caregiver.</div>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-xl p-3 text-xs border ${
                      m.sender_id === user.id
                        ? 'bg-cyan-500/10 border-cyan-500/25 ml-8'
                        : 'bg-[#070d1f] border-slate-800 mr-8'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                      <span className="font-semibold text-slate-200">{m.sender_name} ({m.sender_role})</span>
                      <span>{String(m.created_at).slice(0, 16).replace('T', ' ')}</span>
                    </div>
                    <p className="text-slate-200">{m.message}</p>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={handleSendMessage} className="flex gap-2">
              <input
                type="text"
                className="ng-input text-xs"
                placeholder="Write a message to your caregiver or care team..."
                value={msgText}
                onChange={(e) => setMsgText(e.target.value)}
              />
              <button type="submit" className="ng-btn-primary text-xs shrink-0">
                <Send className="w-3.5 h-3.5" /> Send
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
