import React, { useState } from 'react';
import {
  Activity,
  Brain,
  Lock,
  Mail,
  ShieldAlert,
  Sparkles,
  User,
  UserCheck,
  Users,
} from 'lucide-react';
import { apiRequest, saveAuthSession } from '../api';

const DEMO_ACCOUNTS = [
  {
    role: 'Patient Demo',
    email: 'patient@neuroguard.demo',
    password: 'DemoPatient@123',
    badge: 'cyan',
    desc: 'Explore EEG uploads, stress monitor, symptom diary & SOS alerts.',
  },
  {
    role: 'Caregiver Demo',
    email: 'caregiver@neuroguard.demo',
    password: 'DemoCaregiver@123',
    badge: 'purple',
    desc: 'Review authorized patient trends, alerts & caregiver messaging.',
  },
  {
    role: 'Admin Demo',
    email: 'admin@neuroguard.demo',
    password: 'DemoAdmin@123',
    badge: 'blue',
    desc: 'Inspect ML validation metrics, user roles & system logs.',
  },
];

export default function AuthPage({ onAuthenticated }) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState('patient');
  const [age, setAge] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Please provide both email and password.');
      return;
    }
    if (mode === 'register' && fullName.trim().length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (mode === 'register' && password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/auth/login' : '/auth/register';
      const payload =
        mode === 'login'
          ? { email: email.trim(), password }
          : {
              email: email.trim(),
              full_name: fullName.trim(),
              password,
              role,
              age: age ? Number(age) : null,
            };
      const data = await apiRequest(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      saveAuthSession(data.access_token, data.user);
      onAuthenticated(data.user);
    } catch (err) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoLogin(demo) {
    setError('');
    setLoading(true);
    try {
      const data = await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: demo.email, password: demo.password }),
      });
      saveAuthSession(data.access_token, data.user);
      onAuthenticated(data.user);
    } catch (err) {
      setError(err.message || 'Demo login failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#040711] relative overflow-hidden flex items-center justify-center p-4 md:p-8">
      {/* Ambient glows */}
      <div className="pointer-events-none absolute -top-32 -left-32 h-96 w-96 rounded-full bg-cyan-500/15 blur-[120px]" />
      <div className="pointer-events-none absolute -bottom-32 -right-32 h-96 w-96 rounded-full bg-purple-600/20 blur-[120px]" />

      <div className="relative z-10 w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Hero / Research Context */}
        <div className="lg:col-span-7 glass-panel rounded-3xl p-7 md:p-10 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-cyan-500/10 border border-cyan-400/25 px-3.5 py-1.5 text-xs font-medium text-cyan-300 mb-6">
              <Sparkles className="w-3.5 h-3.5" />
              AI Neurological Monitoring • Research & Educational Prototype
            </div>

            <div className="flex items-center gap-3.5 mb-4">
              <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-cyan-500 to-purple-600 flex items-center justify-center shadow-glowCyan">
                <Brain className="w-7 h-7 text-white" />
              </div>
              <div>
                <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight text-white">
                  NeuroGuard <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-purple-400">360</span>
                </h1>
                <p className="text-sm text-slate-400">
                  Early Pattern Exploration for Neurological Stress & Seizure-Related Signals
                </p>
              </div>
            </div>

            <p className="text-slate-300 text-sm md:text-base leading-relaxed mt-5">
              Analyze multi-channel EEG CSV recordings with reproducible signal processing and machine learning,
              track physiological stress indicators, maintain a structured symptom diary, and coordinate
              with authorized caregivers.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 mt-7">
              <div className="rounded-2xl bg-[#070d1f]/90 border border-slate-800 p-4">
                <Activity className="w-5 h-5 text-cyan-400 mb-2" />
                <div className="text-sm font-semibold text-white">DSP + ML EEG Engine</div>
                <p className="text-xs text-slate-400 mt-1">
                  Butterworth bandpass, notch filtering, Welch PSD & Random Forest pattern analysis.
                </p>
              </div>
              <div className="rounded-2xl bg-[#070d1f]/90 border border-slate-800 p-4">
                <Users className="w-5 h-5 text-purple-400 mb-2" />
                <div className="text-sm font-semibold text-white">Caregiver Coordination</div>
                <p className="text-xs text-slate-400 mt-1">
                  Role-based patient sharing, alert acknowledgment, messaging & PDF reports.
                </p>
              </div>
              <div className="rounded-2xl bg-[#070d1f]/90 border border-slate-800 p-4">
                <UserCheck className="w-5 h-5 text-blue-400 mb-2" />
                <div className="text-sm font-semibold text-white">Personal Baseline</div>
                <p className="text-xs text-slate-400 mt-1">
                  Compares new EEG recordings against your historical baseline and explains drivers.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-7 rounded-2xl bg-amber-500/10 border border-amber-400/25 p-4 flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-100/90 leading-relaxed">
              <strong className="font-semibold text-amber-300">Non-Diagnostic Research Notice:</strong>{' '}
              NeuroGuard 360 is an educational and research prototype, NOT a medical diagnostic device.
              It cannot confirm, diagnose, or predict seizures. Synthetic signals and sample models are
              clearly labeled and are not clinically validated.
            </div>
          </div>
        </div>

        {/* Right Auth Card */}
        <div className="lg:col-span-5 glass-panel rounded-3xl p-7 md:p-8 flex flex-col justify-between">
          <div>
            <div className="flex rounded-xl bg-[#060a18] p-1 border border-slate-800 mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`flex-1 py-2 text-sm font-semibold rounded-lg transition ${
                  mode === 'login'
                    ? 'bg-gradient-to-r from-cyan-500/25 to-purple-500/25 text-white border border-cyan-400/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`flex-1 py-2 text-sm font-semibold rounded-lg transition ${
                  mode === 'register'
                    ? 'bg-gradient-to-r from-cyan-500/25 to-purple-500/25 text-white border border-cyan-400/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Create Account
              </button>
            </div>

            {error && (
              <div className="mb-4 rounded-xl bg-rose-500/15 border border-rose-500/40 px-3.5 py-2.5 text-xs text-rose-200">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">Full Name</label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                      <input
                        type="text"
                        className="ng-input pl-10"
                        placeholder="e.g., Maya Sharma"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">Account Role</label>
                      <select
                        className="ng-input"
                        value={role}
                        onChange={(e) => setRole(e.target.value)}
                      >
                        <option value="patient">Patient</option>
                        <option value="caregiver">Caregiver</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">Age (optional)</label>
                      <input
                        type="number"
                        min={1}
                        max={120}
                        className="ng-input"
                        placeholder="e.g., 28"
                        value={age}
                        onChange={(e) => setAge(e.target.value)}
                      />
                    </div>
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Email Address</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    type="email"
                    className="ng-input pl-10"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    type="password"
                    className="ng-input pl-10"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
              </div>

              <button type="submit" disabled={loading} className="ng-btn-primary w-full py-3">
                {loading ? 'Authenticating...' : mode === 'login' ? 'Sign In to NeuroGuard 360' : 'Register Account'}
              </button>
            </form>
          </div>

          {/* Demo Mode Section */}
          <div className="mt-6 pt-5 border-t border-slate-800/80">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                One-Click Demo Mode (Sample Data)
              </span>
              <span className="text-[11px] text-slate-400">Pre-seeded history</span>
            </div>
            <div className="space-y-2">
              {DEMO_ACCOUNTS.map((demo) => (
                <button
                  key={demo.email}
                  type="button"
                  disabled={loading}
                  onClick={() => handleDemoLogin(demo)}
                  className="w-full text-left rounded-xl bg-[#070d1f] hover:bg-[#0d1734] border border-slate-800 hover:border-cyan-400/40 px-3.5 py-2.5 transition flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-semibold text-white">{demo.role}</div>
                    <div className="text-[11px] text-slate-400">{demo.desc}</div>
                  </div>
                  <span className="text-[11px] font-mono text-cyan-300 shrink-0">Enter →</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
