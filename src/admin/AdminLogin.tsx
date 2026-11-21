import React, { useState } from 'react';
import { ArrowRight, LockKeyhole } from 'lucide-react';
import { adminRequest } from './api';

export function AdminLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await adminRequest('auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      window.location.assign('/admin/dashboard');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#08080a] text-slate-100 flex items-center justify-center px-5 py-12">
      <div className="w-full max-w-md">
        <a href="/" className="mb-9 inline-flex items-center gap-3 text-white">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-linear-to-tr from-cyan-500 to-purple-600 p-px">
            <span className="flex h-full w-full items-center justify-center rounded-[11px] bg-[#0d0d12] font-display text-sm font-black text-cyan-400">GA</span>
          </span>
          <span className="font-display text-lg font-bold">Gull Abbas</span>
        </a>
        <section className="rounded-3xl border border-white/10 bg-white/[0.035] p-7 shadow-2xl sm:p-9">
          <div className="mb-7 flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-400/20 bg-cyan-400/10 text-cyan-300">
            <LockKeyhole size={21} />
          </div>
          <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.2em] text-cyan-300">Private workspace</p>
          <h1 className="font-display text-3xl font-bold text-white">Admin sign in</h1>
          <p className="mt-2 text-sm text-slate-400">Sign in to manage your portfolio content.</p>
          <form onSubmit={submit} className="mt-8 space-y-5">
            <label className="block space-y-2 text-xs font-mono uppercase tracking-wider text-slate-400">
              Email address
              <input
                autoComplete="username"
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-sm normal-case tracking-normal text-white outline-none transition focus:border-cyan-400/70"
              />
            </label>
            <label className="block space-y-2 text-xs font-mono uppercase tracking-wider text-slate-400">
              Password
              <input
                autoComplete="current-password"
                type="password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-sm normal-case tracking-normal text-white outline-none transition focus:border-cyan-400/70"
              />
            </label>
            {error && <p role="alert" className="rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300">{error}</p>}
            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-linear-to-r from-cyan-500 to-indigo-600 px-4 py-3.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Signing in…' : 'Sign in'}
              {!submitting && <ArrowRight size={16} />}
            </button>
          </form>
          <a href="/" className="mt-6 inline-block text-xs text-slate-500 transition hover:text-cyan-300">← Return to portfolio</a>
        </section>
      </div>
    </main>
  );
}
